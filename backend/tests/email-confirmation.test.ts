import express from 'express';
import request from 'supertest';
import { runInNewContext } from 'node:vm';
import { emailConfirmation } from '../src/domains/auth/email-confirmation';

const mockGetUser = jest.fn();
jest.mock('../src/config/supabase', () => ({
  supabaseClient: { auth: { getUser: (token: string) => mockGetUser(token) } },
}));
jest.mock('../src/middleware/rate-limit', () => ({
  globalLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
const app = express().use('/auth/verified', emailConfirmation);

test('requires a verified user from Supabase', async () => {
  await request(app).post('/auth/verified').expect(401);
  mockGetUser.mockResolvedValueOnce({ data: { user: { email_confirmed_at: null } } })
    .mockResolvedValueOnce({ data: { user: { email_confirmed_at: '2026-12-31' } } });
  await request(app).post('/auth/verified').set('Authorization', 'Bearer pending').expect(403);
  await request(app).post('/auth/verified').set('Authorization', 'Bearer valid').expect(204);
});

test.each([
  ['#access_token=example&type=signup', 204, 'Email verified successfully'],
  ['#access_token=example&type=signup', 403, 'Couldn’t confirm this link'],
  ['#error=access_denied&error_code=otp_expired', 0, 'Check your verification link'],
  ['#access_token=example&type=recovery', 0, 'Check your verification link'],
  ['#access_token=example&type=signup', 503, 'Couldn’t reach MyChurchly'],
] as const)('confirmation page %s %s', async (hash, status, title) => {
  const response = await request(app).get('/auth/verified').expect(200);
  expect(response.text).toContain('href="faithly:///login"');
  const script = response.text.match(/<script nonce="[^"]+">([\s\S]+?)<\/script>/)![1];
  const heading = { textContent: '' };
  const fetch = jest.fn().mockResolvedValue({ status });
  const replaceState = jest.fn();
  await runInNewContext(script, {
    fetch, URLSearchParams, setTimeout, clearTimeout, AbortController,
    location: { hash, pathname: '/auth/verified', search: '' },
    history: { replaceState },
    document: { querySelector: (selector: string) => selector === 'h1' ? heading : {} },
  });
  expect(replaceState).toHaveBeenCalledWith(null, '', '/auth/verified');
  expect(fetch).toHaveBeenCalledTimes(status ? 1 : 0);
  expect(heading.textContent).toBe(title);
});
