import express, { ErrorRequestHandler } from 'express';
import request from 'supertest';
import { financeReset } from '../src/domains/accounts/finance-reset';
import { supabaseAdmin } from '../src/config/supabase';

jest.mock('../src/domains/accounts/finance-receipts', () => ({
  receiptPlan: async () => ({ count: 0 }), removeReceipts: jest.fn(),
}));
jest.mock('../src/config/supabase', () => ({
  supabaseAdmin: { from: jest.fn() },
  supabaseClient: { auth: { getUser: async () => ({ data: { user: { id: 'owner' } } }) } },
}));

type Row = { id: string; organization_id: string; amount?: number; total_amount?: number };
let rows: Record<string, Row[]>;
let failDebit = false;
const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.organizationId = 'church';
  req.user = { id: req.get('user') || 'owner' } as any;
  next();
});
app.use(financeReset);
app.use(((err, _req, res, _next) => res.sendStatus(err.statusCode || 500)) as ErrorRequestHandler);
const submit = (token: string, age = 0) => {
  const claims = { amr: [{ method: 'password', timestamp: Date.now() / 1000 - age }] };
  const jwt = 'test.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.test';
  return request(app).post('/').set('Authorization', 'Bearer ' + jwt).send({ token, confirmation: 'DELETE_WITH_RECEIPTS' });
};

beforeEach(() => {
  failDebit = false;
  rows = {
    offering_collections: [{ id: '1', organization_id: 'church', total_amount: 20 },
      { id: '2', organization_id: 'other', total_amount: 100 }],
    debit_expenses: [{ id: '3', organization_id: 'church', amount: 12 }],
  };
  (supabaseAdmin.from as jest.Mock).mockImplementation((table: string) => {
    const filters: Record<string,string> = {};
    let last = '';
    const matches = (r: Row) => r.organization_id === filters.organization_id && r.id > last;
    const query: any = {
      select: () => query, order: () => query, limit: () => query, delete: () => query,
      eq: (key: string, value: string) => { filters[key] = value; return query; },
      gt: (_key: string, value: string) => { last = value; return query; },
      maybeSingle: () => ({ data: filters.owner_id === 'owner' && filters.id === 'church' ? {} : null }),
      insert: () => ({ error: null }),
      then: (resolve: Function) => resolve({ data: rows[table].filter(matches).slice(0,1) }),
      in: (_key:string, ids:string[]) => {
        if (failDebit && table === 'debit_expenses') return { error: 'offline' };
        const size = rows[table].length;
        rows[table] = rows[table].filter(r => !(matches(r) && ids.includes(r.id)));
        return { count: size - rows[table].length };
      },
    };
    return query;
  });
});

it('requires ownership, explicit confirmation, fresh authentication and an unchanged preview', async () => {
  await request(app).get('/').set('user','member').expect(403);
  const {body} = await request(app).get('/').expect(200);
  await request(app).post('/').send({token:body.token}).expect(400);
  await submit(body.token, 600).expect(403);
  rows.debit_expenses[0].amount = 33;
  await submit(body.token).expect(409);
  expect(rows.offering_collections).toHaveLength(2);
  expect(rows.debit_expenses).toHaveLength(1);
});

it('clears only previewed church rows and rejects replay', async () => {
  rows.offering_collections.push({id:'4',organization_id:'church',total_amount:1.23});
  const {body} = await request(app).get('/').expect(200);
  expect(body).toMatchObject({ credits:2, debits:1, inflow:'21.23', outflow:'12.00' });
  await submit(body.token).expect(200);
  expect(rows.offering_collections.map(r=>r.organization_id)).toEqual(['other']);
  expect(rows.debit_expenses).toHaveLength(0);
  await submit(body.token).expect(409);
});

it('reports an interrupted deletion and shows remaining rows on retry', async () => {
  failDebit = true;
  const {body} = await request(app).get('/');
  await submit(body.token).expect(500, { message:'CHECK_REMAINING' });
  expect((await request(app).get('/')).body).toMatchObject({credits:0, debits:1});
});
