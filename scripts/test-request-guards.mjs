// Exercises real route handlers with an isolated auth provider; sends no email.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const origin = 'https://www.numeracount.com';
const calls = { otp: [], signout: 0, actor: 0, admin: 0, logs: [] };
let otpError = null;
let actor = null;
const client = { auth: {
  signInWithOtp: async input => { calls.otp.push(input); return { error: otpError }; },
  signOut: async () => { calls.signout++; return { error: null }; },
} };
const mocks = {
  '@/lib/supabase': { userClient: async () => client, adminClient: () => { calls.admin++; throw new Error('Unexpected admin operation'); } },
  '@/lib/auth': { getActor: async () => { calls.actor++; return actor; } },
};
function load(path) {
  const compiled = ts.transpileModule(readFileSync(new URL('../' + path, import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const module = { exports: {} };
  const localRequire = name => name === '@/lib/auth-requests' ? load('lib/auth-requests.ts') : mocks[name] || require(name);
  new Function('require', 'module', 'exports', 'process', 'console', compiled)(localRequire, module, module.exports, { env: { SITE_URL: origin } }, { error: (...args) => calls.logs.push(args) });
  return module.exports;
}
const routes = Object.fromEntries(['auth/send-link', 'auth/signout', 'clients'].map(path => [path, load(`app/api/${path}/route.ts`).POST]));
function request(path, body, requestOrigin = origin) {
  return new Request(`${origin}/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(requestOrigin === null ? {} : { Origin: requestOrigin }) }, body: typeof body === 'string' ? body : JSON.stringify(body) });
}
for (const [path, handler] of Object.entries(routes)) {
  for (const foreign of ['https://unrelated.example', null]) assert.equal((await handler(request(path, {}, foreign))).status, 403, `${path} must reject untrusted or missing Origin`);
}
assert.equal(calls.otp.length + calls.signout + calls.actor + calls.admin, 0, 'Rejected origins must never reach account/provider operations');
for (const body of ['{', {}, { email: 'invalid' }]) assert.equal((await routes['auth/send-link'](request('auth/send-link', body))).status, 400);
assert.equal(calls.otp.length, 0, 'Invalid input must not send email');
const email = 'client@example.test';
otpError = null;
const existing = await routes['auth/send-link'](request('auth/send-link', { email: '  Client@Example.Test  ' }));
assert.equal(existing.status, 202);
assert.match(existing.headers.get('cache-control'), /no-store/);
assert.deepEqual(calls.otp.at(-1), { email, options: { shouldCreateUser: false, emailRedirectTo: `${origin}/auth/callback` } });
otpError = { status: 400, code: 'otp_disabled' };
const unknown = await routes['auth/send-link'](request('auth/send-link', { email: 'unknown@example.test' }));
assert.equal(unknown.status, existing.status, 'Account existence must not change the success status');
assert.deepEqual(await unknown.json(), await existing.json(), 'Account existence must not change the response body');
assert.ok(!JSON.stringify(calls.logs).includes('@example.test'), 'Provider logs must not contain submitted email addresses');
otpError = { status: 429, code: 'over_email_send_rate_limit' };
assert.equal((await routes['auth/send-link'](request('auth/send-link', { email }))).status, 429);
const signedOut = await routes['auth/signout'](request('auth/signout', {}));
assert.equal(calls.signout, 1); assert.equal(signedOut.status, 303); assert.equal(signedOut.headers.get('location'), origin + '/');
const proxiedSignout = await routes['auth/signout'](new Request('https://internal-host.example/api/auth/signout', { method: 'POST', headers: { Origin: origin } }));
assert.equal(proxiedSignout.headers.get('location'), origin + '/', 'Sign-out redirects must use the configured public origin, not a proxy/internal host');
actor = null;
assert.equal((await routes.clients(request('clients', {}))).status, 403, 'An unauthenticated visitor cannot create a client');
actor = { role: 'client' };
assert.equal((await routes.clients(request('clients', {}))).status, 403, 'A client cannot create another client space');
actor = { role: 'staff' };
assert.equal((await routes.clients(request('clients', '{'))).status, 400, 'Malformed authorized input must return a validation error');
assert.equal(calls.admin, 0, 'Invalid/unauthorized requests must never reach invitations or the admin database');
console.log('Passed request-origin, validation, account-enumeration, rate-limit response, sign-out, and client-creation guard checks. No email sent or database changed.');
