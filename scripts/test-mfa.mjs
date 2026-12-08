// Isolated tests of real authorization and MFA handlers. No live accounts,
// production secrets, email, or real authenticator material are used.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const origin = 'https://www.numeracount.com';
const uid = '00000000-0000-4000-8000-000000000001';
const one = '00000000-0000-4000-8000-000000000011';
const two = '00000000-0000-4000-8000-000000000012';
const env = { PORTAL_ENABLED: 'true', STAFF_MFA_REQUIRED: 'false', SITE_URL: origin };
let role, aal, factors, userError, claimsError, subject, profileError, verifyError, enrolledCount;
const calls = { user: 0, claims: 0, clientReads: 0, enroll: 0, verify: 0, unenroll: 0 };
const factor = (id, status = 'verified') => ({ id, status, factor_type: 'totp', friendly_name: `Test ${id.slice(-2)}` });
function reset() {
  role = 'staff'; aal = 'aal1'; factors = []; userError = null; claimsError = null; subject = uid; profileError = null; verifyError = null; enrolledCount = 0;
  env.PORTAL_ENABLED = 'true'; env.STAFF_MFA_REQUIRED = 'false';
  for (const key of Object.keys(calls)) calls[key] = 0;
}
const client = { auth: {
  getUser: async () => { calls.user++; return { data: { user: userError ? null : { id: uid, email: 'staff@example.test', email_confirmed_at: '2026-01-01', factors, user_metadata: { role: 'staff', aal: 'aal2' } } }, error: userError }; },
  getClaims: async () => { calls.claims++; return { data: { claims: { sub: subject, aal } }, error: claimsError }; },
  mfa: {
    listFactors: async () => ({ data: { all: factors, totp: factors.filter(f => f.status === 'verified') }, error: null }),
    enroll: async () => { calls.enroll++; const id = enrolledCount++ ? two : one; factors.push(factor(id, 'unverified')); return { data: { id, type: 'totp', totp: { qr_code: 'data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg"></svg>', secret: 'SYNTHETIC_TEST_KEY_ONLY' } }, error: null }; },
    challengeAndVerify: async ({ factorId, code }) => { calls.verify++; if (verifyError) return { data: null, error: verifyError }; if (code !== '123456') return { data: null, error: { status: 400 } }; factors.find(f => f.id === factorId).status = 'verified'; aal = 'aal2'; return { data: { access_token: 'never-return-this', refresh_token: 'never-return-this' }, error: null }; },
    unenroll: async ({ factorId }) => { calls.unenroll++; factors = factors.filter(f => f.id !== factorId); return { data: {}, error: null }; },
  },
} };
const admin = { from: table => ({ select: () => ({ eq: () => ({ single: async () => {
  if (table === 'profiles') return { data: { role }, error: profileError };
  if (table === 'clients') { calls.clientReads++; return { data: { id: 'space', auth_user_id: uid }, error: null }; }
  throw new Error('Unexpected table');
} }) }) }) };
const mocks = { './supabase': { userClient: async () => client, adminClient: () => admin }, '@/lib/supabase': { userClient: async () => client, adminClient: () => admin } };
const loaded = new Map();
function load(path) {
  if (loaded.has(path)) return loaded.get(path);
  const source = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const module = { exports: {} };
  const localRequire = name => name === '@/lib/auth' ? load('lib/auth.ts') : name === '@/lib/auth-requests' ? load('lib/auth-requests.ts') : mocks[name] || require(name);
  new Function('require', 'module', 'exports', 'process', compiled)(localRequire, module, module.exports, { env });
  loaded.set(path, module.exports); return module.exports;
}
const auth = load('lib/auth.ts'); const route = load('app/api/auth/mfa/route.ts');
const post = (body, requestOrigin = origin) => route.POST(new Request(origin + '/api/auth/mfa', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(requestOrigin === null ? {} : { Origin: requestOrigin }) }, body: typeof body === 'string' ? body : JSON.stringify(body) }));

reset();
assert.ok(await auth.getActor(), 'Unenrolled staff retain access during staged rollout');
env.STAFF_MFA_REQUIRED = 'true';
assert.equal(await auth.getActor(), null, 'Mandatory rollout denies unenrolled staff');
assert.equal((await auth.getIdentity()).requiresMfa, true, 'Enrollment identity remains available to complete setup');
assert.equal((await post({ action: 'enroll' })).status, 200, 'Mandatory rollout still permits first enrollment');
reset(); factors = [factor(one)];
assert.equal(await auth.getActor(), null, 'AAL1 cannot use staff privileges after enrollment');
assert.equal(await auth.accessibleClient('space'), null); assert.equal(calls.clientReads, 0, 'MFA denial must occur before client records are read');
aal = 'aal2'; assert.ok(await auth.getActor(), 'Verified AAL2 staff may use staff privileges');
claimsError = { message: 'Invalid signature' }; assert.equal(await auth.getIdentity(), null, 'Invalid JWT claims fail closed');
claimsError = null; subject = 'another-user'; assert.equal(await auth.getIdentity(), null, 'Claims must match the verified user');
reset(); role = 'client'; env.STAFF_MFA_REQUIRED = 'true';
assert.ok(await auth.getActor(), 'Mandatory staff policy must not lock out ordinary clients');
assert.equal((await route.GET()).status, 403); assert.equal((await post({ action: 'enroll' })).status, 403); assert.equal(calls.enroll, 0);
reset(); userError = { message: 'Expired' }; assert.equal((await route.GET()).status, 401); assert.equal((await post({ action: 'enroll' })).status, 401);
reset(); profileError = { message: 'Unavailable' }; assert.equal(await auth.getIdentity(), null);
reset();
for (const foreign of ['https://unrelated.example', null]) assert.equal((await post({ action: 'enroll' }, foreign)).status, 403);
assert.equal(calls.user, 0, 'Reject cross-site requests before provider operations');
assert.equal((await post('{')).status, 400);
let response = await route.GET(); assert.match(response.headers.get('cache-control'), /private.*no-store/); assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
assert.ok(!JSON.stringify(await response.json()).includes('secret'));
response = await post({ action: 'enroll' }); const enrolled = await response.json(); assert.equal(enrolled.factorId, one); assert.ok(enrolled.secret); assert.match(response.headers.get('cache-control'), /no-store/);
assert.equal((await post({ action: 'verify', factorId: 'someone-elses-factor', code: '123456' })).status, 403); assert.equal(calls.verify, 0);
assert.equal((await post({ action: 'verify', factorId: one, code: '12' })).status, 400); assert.equal(calls.verify, 0);
assert.equal((await post({ action: 'verify', factorId: one, code: '000000' })).status, 400);
assert.equal(await auth.getActor() !== null, true, 'Unverified pending enrollment alone does not activate enforcement during rollout');
response = await post({ action: 'verify', factorId: one, code: '123456' }); assert.deepEqual(await response.json(), { ok: true }, 'Verification must never return provider session tokens');
assert.ok(await auth.getActor());
aal = 'aal1'; assert.equal(await auth.getActor(), null, 'New password/email-link sessions require an existing verified factor');
assert.equal((await post({ action: 'enroll', verified: true })).status, 403, 'Browser-supplied verification cannot permit new enrollment');
factors.push(factor(two, 'unverified'));
const beforeVerify = calls.verify;
assert.equal((await post({ action: 'verify', factorId: two, code: '123456' })).status, 403, 'A pending replacement must not bypass an existing factor at AAL1'); assert.equal(calls.verify, beforeVerify);
assert.equal((await post({ action: 'cancel', factorId: two })).status, 403);
assert.equal((await post({ action: 'remove', factorId: one })).status, 403);
response = await post({ action: 'verify', factorId: one, code: '123456' }); assert.equal(response.status, 200);
assert.equal((await post({ action: 'remove', factorId: one })).status, 400, 'Do not remove the last verified factor'); assert.equal(calls.unenroll, 0);
assert.equal((await post({ action: 'cancel', factorId: one })).status, 400, 'Cancel cannot remove a verified factor');
assert.equal((await post({ action: 'verify', factorId: two, code: '123456' })).status, 200, 'AAL2 may verify a backup');
assert.equal((await post({ action: 'remove', factorId: one })).status, 200); assert.equal(factors.filter(f => f.status === 'verified').length, 1);
verifyError = { status: 429 }; assert.equal((await post({ action: 'verify', factorId: two, code: '123456' })).status, 429);
reset(); await post({ action: 'enroll' }); assert.equal((await post({ action: 'cancel', factorId: one })).status, 200); assert.equal(factors.length, 0);
reset(); env.PORTAL_ENABLED = 'false'; assert.equal(await auth.getActor(), null); assert.equal((await route.GET()).status, 401);
console.log('Passed MFA rollout, verified-claims authorization, staff/client separation, ownership, pending-factor bypass, session challenge, backup/removal, CSRF, rate-limit response, cache, and token-redaction checks. Synthetic provider only; no live accounts changed.');
