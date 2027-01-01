import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clearListSync, listRequest } from '../lib/list-sync.ts';

const url = 'https://example.invalid/api/v1/members';
const get = () => listRequest(url, 'user', 'church');
const reply = (version, data, delta = false) => new Response(JSON.stringify({data}), {
  headers: { 'x-list-version': version, 'x-list-delta': delta ? '1' : '0' },
});

test('reuse, reorder, edit, add, delete and session isolation', async () => {
  const a = {id: 'a'}, b = {id:'b'}, c = {id:'c'};
  await get().finish(reply('one', [a,b,c]));
  assert.equal(get().version, 'one');
  const same = await get().finish(new Response(null, {status:204, headers:{'x-list-version':'one'}}));
  assert.deepEqual((await same.json()).data, [a,b,c]);
  const edited = { ...a, name:'edited' };
  const next = await get().finish(reply('two', [2,edited,{id:'d'}], true));
  assert.deepEqual((await next.json()).data, [c,edited,{id:'d'}]);
  assert.equal(listRequest(url,'other','church').version,'initial');
  assert.equal(listRequest(url,'user','other').version,'initial');
  assert.equal(listRequest(url,'user','church','POST'), undefined);
  assert.equal(listRequest(url + '/private','user','church'), undefined);
  const pending = get();
  clearListSync();
  await assert.rejects(pending.finish(reply('three',[0],true)));
  assert.equal(get().version,'initial');
});

test('no stale response after revoked permissions or an invalid delta', async () => {
  await get().finish(reply('one',[{id:'a'}]));
  await assert.rejects(get().finish(reply('two',[2],true)));
  assert.equal((await get().finish(new Response(null,{status:403}))).status,403);
  assert.equal(get().version,'initial');
});
