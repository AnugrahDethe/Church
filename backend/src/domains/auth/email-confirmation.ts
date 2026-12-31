import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { supabaseClient } from '../../config/supabase';
import { globalLimiter } from '../../middleware/rate-limit';

export const emailConfirmation = Router();

emailConfirmation.post('/', globalLimiter, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const token = req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return res.sendStatus(401);
  try {
    const { data, error } = await supabaseClient.auth.getUser(token);
    if (error) return res.sendStatus(error.status && error.status < 500 ? 401 : 503);
    if (!data.user?.email_confirmed_at) return res.sendStatus(403);
    return res.sendStatus(204);
  } catch {
    return res.sendStatus(503);
  }
});

emailConfirmation.get('/', (_req, res) => {
  const nonce = randomBytes(18).toString('base64');
  res.set({
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; style-src 'nonce-" + nonce +
      "'; script-src 'nonce-" + nonce + "'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
  });
  res.type('html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>MyChurchly | Email verification</title>
<style nonce="${nonce}">
*{box-sizing:border-box}body{margin:0;min-height:100svh;padding:20px;display:grid;place-items:center;background:#f5f6fc;color:#17213c;font:16px/1.55 system-ui}
main{width:min(100%,420px);background:white;border:1px solid #d8deed;padding:32px 24px;border-radius:24px;text-align:center}
b{color:#5841c6}h1{font-size:25px;line-height:1.2}p,small{color:#465575}
i{display:grid;place-items:center;background:#edeaff;border-radius:50%;width:68px;height:68px;margin:24px auto;font:700 34px system-ui;color:#5841c6}
.ok{background:#ddf7ed;color:#067259}a,button{display:block;width:100%;font:600 16px system-ui;padding:15px;border:0;border-radius:12px;text-decoration:none;margin:18px 0;background:#5841c6;color:white}
button{background:#edeaff;color:#4933ae;cursor:pointer}[hidden]{display:none}
</style></head><body><main><b>MyChurchly</b><i aria-hidden="true">@</i>
<div role="status"><h1>Checking your email…</h1><p>Please wait a moment.</p></div>
<button hidden>Try again</button><a href="faithly:///login">Back to MyChurchly</a>
<small>If the app doesn’t open, return to MyChurchly or Expo Go and sign in.</small></main>
<script nonce="${nonce}">
const fragment = new URLSearchParams(location.hash.slice(1));
const query = new URLSearchParams(location.search);
history.replaceState(null, '', location.pathname);
const token = fragment.get('access_token');
const retry = document.querySelector('button');
function show(title, message, success) {
  document.querySelector('h1').textContent = title;
  document.querySelector('p').textContent = message;
  const icon = document.querySelector('i');
  icon.textContent = success ? '✓' : '!';
  icon.className = success ? 'ok' : '';
}
async function check() {
  retry.hidden = true;
  if (!token || fragment.has('error') || query.has('error') || fragment.get('type') !== 'signup') {
    show('Check your verification link', 'It may have expired or already been used. Try signing in or request a new email in MyChurchly.');
    return;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const result = await fetch(location.pathname, {
      method:'POST', headers:{Authorization:'Bearer ' + token}, signal:controller.signal, redirect:'error'
    });
    if (result.status === 204) show('Email verified successfully', 'Your email is confirmed. Return to MyChurchly to sign in.', true);
    else if ([401,403].includes(result.status)) show('Couldn’t confirm this link', 'Try signing in or request a new verification email.');
    else throw new Error();
  } catch {
    show('Couldn’t reach MyChurchly', 'Check your connection and try again.');
    retry.hidden = false;
  } finally { clearTimeout(timer); }
}
retry.onclick = check;
check();
</script></body></html>`);
});
