// Actual Supabase SSR/Auth SDK against a local synthetic auth service.
// Verifies that an MFA upgrade survives the next request's cookie round trip.
import assert from 'node:assert/strict';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServerClient } from '@supabase/ssr';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const uid = '00000000-0000-4000-8000-000000000101';
const factorId = '00000000-0000-4000-8000-000000000102';
const challengeId = '00000000-0000-4000-8000-000000000103';
const signingKey = 'synthetic-only-not-a-real-project-signing-key';
const user = { id: uid, aud: 'authenticated', role: 'authenticated', email: 'staff@example.test', email_confirmed_at: '2026-01-01T00:00:00Z', created_at: '2026-01-01T00:00:00Z', app_metadata: {}, user_metadata: {}, identities: [], factors: [{ id: factorId, factor_type: 'totp', status: 'verified', friendly_name: 'Synthetic authenticator', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }] };
let base, challengeCalls = 0, verifyCalls = 0;
function token(aal) {
  const encode = object => Buffer.from(JSON.stringify(object)).toString('base64url');
  const body = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: uid, aud: 'authenticated', role: 'authenticated', iss: base + '/auth/v1', aal, exp: Math.floor(Date.now() / 1000) + 3600, iat: Math.floor(Date.now() / 1000) })}`;
  return body + '.' + createHmac('sha256', signingKey).update(body).digest('base64url');
}
function valid(jwt) {
  try {
    const [header, body, signature] = jwt.split('.'); const expected = createHmac('sha256', signingKey).update(header + '.' + body).digest(); const supplied = Buffer.from(signature, 'base64url');
    return expected.length === supplied.length && timingSafeEqual(expected, supplied) && JSON.parse(Buffer.from(body, 'base64url')).sub === uid;
  } catch { return false; }
}
const server = createServer(async (req, res) => {
  const send = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
  const jwt = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (!valid(jwt)) return send(401, { message: 'Synthetic unauthorized', code: 'bad_jwt' });
  if (req.method === 'GET' && req.url === '/auth/v1/user') return send(200, user);
  let body = ''; for await (const chunk of req) body += chunk;
  if (req.method === 'POST' && req.url === `/auth/v1/factors/${factorId}/challenge`) { challengeCalls++; return send(200, { id: challengeId, expires_at: Math.floor(Date.now() / 1000) + 300 }); }
  if (req.method === 'POST' && req.url === `/auth/v1/factors/${factorId}/verify`) {
    verifyCalls++; const input = JSON.parse(body);
    if (input.challenge_id !== challengeId || input.code !== '123456') return send(400, { message: 'Synthetic wrong code', code: 'mfa_verification_failed' });
    return send(200, { access_token: token('aal2'), token_type: 'bearer', refresh_token: 'synthetic-refresh-aal2', expires_in: 3600, user });
  }
  return send(400, { message: 'Unexpected synthetic auth request' });
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
base = `http://127.0.0.1:${server.address().port}`;
const jar = new Map();
const freshClient = () => createServerClient(base, 'synthetic-anon-key', { cookieOptions: { name: 'test-mfa-session' }, cookies: {
  getAll: () => [...jar].map(([name, value]) => ({ name, value })),
  setAll: values => values.forEach(({ name, value, options }) => options.maxAge === 0 ? jar.delete(name) : jar.set(name, value)),
} });
let client = freshClient();
const env = { PORTAL_ENABLED: 'true', STAFF_MFA_REQUIRED: 'true', SITE_URL: 'https://www.numeracount.com' };
const admin = { from: table => { assert.equal(table, 'profiles'); return { select: () => ({ eq: () => ({ single: async () => ({ data: { role: 'staff' }, error: null }) }) }) }; } };
const loaded = new Map();
function load(path) {
  if (loaded.has(path)) return loaded.get(path);
  const compiled = ts.transpileModule(readFileSync(new URL('../' + path, import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const module = { exports: {} };
  const localRequire = name => ['@/lib/supabase', './supabase'].includes(name) ? { userClient: async () => client, adminClient: () => admin } : name === '@/lib/auth' ? load('lib/auth.ts') : name === '@/lib/auth-requests' ? load('lib/auth-requests.ts') : require(name);
  new Function('require', 'module', 'exports', 'process', compiled)(localRequire, module, module.exports, { env }); loaded.set(path, module.exports); return module.exports;
}
try {
  const session = await client.auth.setSession({ access_token: token('aal1'), refresh_token: 'synthetic-refresh-aal1' }); assert.ifError(session.error); assert.ok(jar.size > 0);
  const auth = load('lib/auth.ts'); const route = load('app/api/auth/mfa/route.ts');
  assert.equal(await auth.getActor(), null, 'Real SDK AAL1 staff must be blocked');
  const request = code => new Request(env.SITE_URL + '/api/auth/mfa', { method: 'POST', headers: { Origin: env.SITE_URL, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'verify', factorId, code }) });
  let response = await route.POST(request('000000')); assert.equal(response.status, 400); assert.equal(await auth.getActor(), null);
  const oldCookies = JSON.stringify([...jar]);
  response = await route.POST(request('123456')); assert.equal(response.status, 200); assert.deepEqual(await response.json(), { ok: true });
  assert.notEqual(JSON.stringify([...jar]), oldCookies, 'Verification must write upgraded cookies');
  client = freshClient();
  const actor = await auth.getActor(); assert.ok(actor?.mfaVerified && !actor.requiresMfa, 'New SSR request must authorize the verified AAL2 cookie session');
  assert.equal(challengeCalls, 2); assert.equal(verifyCalls, 2);
  console.log('Passed actual Supabase SDK challenge/verify and SSR cookie round-trip against a synthetic local auth service. AAL1 denied; wrong code denied; verified AAL2 accepted on the next request. No live Supabase project contacted.');
} finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
