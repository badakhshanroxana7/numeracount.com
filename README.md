# Numeracount client portal

The public website is live. Keep `PORTAL_ENABLED=false` (or unset) until all launch checks pass. Pages, authentication callbacks, and portal APIs fail closed while disabled.

Client documents use the private Supabase bucket **Client-Documents**. Box is a separate staff archive; client file operations never use Box. Existing Box OAuth code remains staff-only and optional, and existing Box files are not copied or modified by this change.

## Setup

1. Configure the values in `.env.example` in the server environment. Supabase URL and anon key are public configuration; the service-role key stays server-only. Box variables are optional and needed only for the retained staff Box connection routes.
2. For a new database run `supabase/schema.sql`. For new and existing databases run `supabase/migrations/20261111_client_documents.sql` in Supabase SQL Editor. It preserves Box folder references, links client rows to matching Auth account IDs, sets a private 10 MB bucket, and enforces own-folder SELECT/INSERT with no UPDATE/DELETE for clients. It reports client rows still missing an Auth account.
3. Configure Supabase Auth Site URL as `https://www.numeracount.com`, allow its `/auth/callback`, and configure production email delivery. Promote only trusted staff using the commented SQL in schema.sql. New accounts default to client.
4. Staff create client spaces; the server invites or resolves the Auth account and stores its unique account ID. Authorization uses that ID, not a browser-supplied email or folder. Staff can access all client spaces; clients see only their own.

## File behavior

Storage paths are `<auth-user-id>/<random-uuid>_<sanitized-filename>`. Clients use their own authenticated session for listing, downloads, and signed upload authorization, so Supabase RLS also applies. Staff service-role access happens only after server-side staff and client-space authorization. Upload bytes go straight to Supabase through a short-lived signed upload capability; they do not hit Vercel's function body limit. The bucket enforces a 10 MB maximum. Unique names and `upsert:false` prevent replacement. Downloads force attachment and disable caching. The app exposes no delete, rename, move, or overwrite endpoint.

## Verification

```bash
npm ci
npm run typecheck
npm run build
```

Run the Storage integration check with Supabase URL, anon key and service role in the environment:

```bash
node scripts/test-storage.mjs
```

It creates two temporary confirmed Auth users and synthetic documents, verifies own-file access, cross-client and anonymous denials, signed upload, overwrite/move/delete denial, and bucket privacy/size limits. It removes only its own synthetic fixtures using the service role. It never sends email. Run only in the intended Supabase project.

Before opening the portal, also test staff creation/invitation, email-link login, client A/B space isolation and forged download/upload URLs through the app, staff upload/download, no delete access, and closed-portal behavior. Browser testing and live Supabase tests are required before launch. Passing a build is not a launch approval. Keep production closed throughout staging tests.

## Local development

```bash
cp .env.example .env.local
npm run dev
```

The homepage works without service credentials. Enable the portal only in a controlled local/preview environment for tests. Do not enable production until the complete flow passes.


## Password sign-in and recovery

Clients use their registered email address as their username. The login page defaults to password sign-in and also offers **Set up or reset password** and the existing email-link alternative. Existing clients request setup once; new invitations lead to password setup. Supabase stores and hashes passwords; staff never choose or see a client's password.

Setup/recovery email redirects use the existing allowlisted `/auth/callback`. Recovery and invitations establish one-time sessions in the receiving browser; the password page consumes the URL fragment, removes it from browser history, validates the user, and permits updating only that user's password. Requests are checked against the configured SITE_URL origin. Recovery responses do not reveal whether an email is registered. Ordinary password sign-in creates no accounts. File ownership and no-delete policies remain unchanged.

New passwords use 12–72 characters and support password managers, pasting and a show-password control. Existing magic-link clients can also sign in using that alternative and visit `/auth/password` to set their own password. Supabase's configured password policy and rate limits also apply.

## Staff MFA rollout

The staff-only `/auth/mfa` page supports explicit TOTP enrollment, verification,
backup authenticators, cancellation of unfinished enrollment, and removal of a
verified device only after another factor is verified. Setup material is returned
only to the authenticated staff user with no-store/no-referrer headers. The
website does not generate recovery codes or offer email/password-reset bypasses.

`getIdentity()` verifies the user with Supabase, reads the role from the server-only
profiles table, and verifies JWT claims before accepting AAL2. Portal pages route
staff needing MFA to `/auth/mfa`. All existing staff API and document guards use
`getActor()`, which denies staff access until required MFA is complete. Client
ownership checks are preserved. MFA mutations use the user's Supabase client,
never the service-role client, and validate each factor against that user's list.
An AAL1 session with an existing verified factor cannot enroll/verify a replacement
pending factor, cancel devices, or remove devices to bypass its existing factor.

Start with `STAFF_MFA_REQUIRED=false` (or unset). Unenrolled staff retain portal
access during rollout. Staff with an enrolled factor must complete MFA on later
sign-ins, including after password recovery. This is enrollment-based enforcement,
not mandatory MFA for every staff account. Supabase's own account/device management
and recovery settings remain separate from the website.

Before setting `STAFF_MFA_REQUIRED=true`, have every staff user:

1. Sign in and open Security & MFA from the portal (or `/auth/mfa`).
2. Enroll a primary authenticator and verify a current six-digit code.
3. Add and verify a backup authenticator accessible if the primary device is lost.
4. Sign in in a separate browser session and verify the backup code works.
5. Verify the server denies staff client-creation, document, and Box operations at
   AAL1, and allows the expected operations only after AAL2.
6. Establish an administrator-controlled recovery procedure with independent
   identity verification. Never ask a user to email setup keys or one-time codes.

Only then enable mandatory staff MFA and redeploy. No database migration is needed
for these application guards. This does not verify live Storage RLS or change
Supabase project-wide authentication settings. Avoid claiming those were tested
unless a controlled integration test was actually run against the intended project.

Local isolated checks (no email, real accounts, or production records):

```bash
node scripts/test-mfa.mjs
node scripts/test-mfa-session.mjs
node scripts/test-request-guards.mjs
npm run typecheck
npm run build
```
