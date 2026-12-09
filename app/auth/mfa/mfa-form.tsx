"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Factor = { id: string; name: string; status: "verified" | "unverified" };
type MfaState = { verified: boolean; enrolled: boolean; mandatory: boolean; factors: Factor[] };
type Enrollment = { factorId: string; qrCode: string; secret: string };

export default function MfaForm() {
  const router = useRouter();
  const [state, setState] = useState<MfaState | null>(null);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [factorId, setFactorId] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadState = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch("/api/auth/mfa", { cache: "no-store", signal });
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 401) { router.replace("/login"); router.refresh(); }
      throw new Error(data.error || "Your authenticator settings could not be loaded.");
    }
    setState(data);
    const verified = data.factors.filter((factor: Factor) => factor.status === "verified");
    setFactorId(previous => verified.some((factor: Factor) => factor.id === previous) ? previous : verified[0]?.id || "");
  }, [router]);
  useEffect(() => {
    const controller = new AbortController();
    void loadState(controller.signal).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Please try again.");
    });
    return () => controller.abort();
  }, [loadState]);

  async function action(body: Record<string, string>) {
    const response = await fetch("/api/auth/mfa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 401) { setEnrollment(null); setCode(""); router.replace("/login"); router.refresh(); }
      throw new Error(data.error || "Please try again.");
    }
    return data;
  }
  async function begin() {
    setBusy(true); setError(""); setNotice("");
    try {
      const data: Enrollment = await action({ action: "enroll" });
      setEnrollment(data); setCode("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Setup could not start."); }
    finally { setBusy(false); }
  }
  async function verify(event: React.FormEvent) {
    event.preventDefault(); setError(""); setNotice("");
    const normalizedCode = code.replace(/\s/g, "");
    if (!/^\d{6}$/.test(normalizedCode)) { setError("Enter the six-digit code from your authenticator app."); return; }
    setBusy(true);
    try {
      await action({ action: "verify", factorId: enrollment?.factorId || factorId, code: normalizedCode });
      const wasSetup = Boolean(enrollment);
      setEnrollment(null); setCode("");
      if (!wasSetup) { router.replace("/portal"); router.refresh(); return; }
      setNotice("Authenticator verified. Add a backup authenticator before relying on a single device.");
      await loadState(); router.refresh();
    } catch (cause) { setCode(""); setError(cause instanceof Error ? cause.message : "Verification failed. Try a new code."); }
    finally { setBusy(false); }
  }
  async function remove(id: string, pending: boolean) {
    if (!pending && !window.confirm("Remove this authenticator? Make sure your other verified authenticator is accessible first.")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await action({ action: pending ? "cancel" : "remove", factorId: id });
      if (enrollment?.factorId === id) { setEnrollment(null); setCode(""); }
      await loadState(); setNotice(pending ? "Unfinished setup removed." : "Authenticator removed.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The device could not be removed."); }
    finally { setBusy(false); }
  }
  const verifiedFactors = state?.factors.filter(factor => factor.status === "verified") || [];
  const pendingFactors = state?.factors.filter(factor => factor.status === "unverified") || [];
  const needsCode = state?.enrolled && !state.verified;
  const canManage = Boolean(state && (!state.enrolled || state.verified));
  const qrCode = enrollment?.qrCode;
  const qrSrc = qrCode?.startsWith("data:image/svg+xml") ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrCode.slice(qrCode.indexOf(",") + 1))}` : undefined;

  return <div className="mfa-form" aria-busy={busy}>
    {!state && !error && <p role="status">Checking your authenticator settings…</p>}
    {error && <p id="mfa-error" className="form-error" role="alert">{error}</p>}
    {notice && <p className="mfa-success" role="status">{notice}</p>}
    {!state && error && <button className="button button-primary" disabled={busy} onClick={() => { setError(""); void loadState().catch(cause => setError(cause instanceof Error ? cause.message : "Please try again.")); }}>Try again</button>}
    {state && <>
      {!state.enrolled && !enrollment && <>
        <h2>Set up an authenticator</h2>
        <p>Use an authenticator app on a device you control. Once you verify your first authenticator, later staff sign-ins will require a code.</p>
        <p>{state.mandatory ? "Set up and verify an authenticator before opening the staff portal." : "Setup is currently optional for staff who have not enrolled. Complete setup and test backup access before staff-wide enforcement is enabled."}</p>
        <button className="button button-primary" disabled={busy} onClick={begin}>{busy ? "Starting…" : "Set up authenticator"}</button>
      </>}
      {state.verified && !enrollment && <>
        <h2>MFA verified for this session</h2><p>Your current staff session has passed MFA. Keep a second verified authenticator available in case you lose your primary device.</p>
        <Link className="button button-primary" href="/portal" prefetch={false}>Open staff portal</Link>
      </>}
      {needsCode && !enrollment && <><h2>Verify your sign-in</h2><p>Enter a code from an already verified authenticator. A password or email sign-in link does not complete MFA.</p></>}
      {enrollment && <div className="mfa-enrollment">
        <h2>Scan and verify</h2><p>Scan this QR code using your authenticator app. Keep the QR code and setup key private; don’t send them to anyone.</p>
        {qrSrc && <img className="mfa-qr" src={qrSrc} width={216} height={216} alt="Authenticator setup QR code. A manual setup key is also available below."/>}
        <details className="mfa-manual-key"><summary>Can’t scan? Show manual setup key</summary><p>Choose a time-based code in your app and enter this key:</p><code>{enrollment.secret}</code></details>
      </div>}
      {(needsCode || enrollment) && <form className="auth-form" onSubmit={verify}>
        {!enrollment && <><label htmlFor="mfa-factor">Authenticator</label><select id="mfa-factor" value={factorId} onChange={event => setFactorId(event.target.value)} disabled={busy}>{verifiedFactors.map(factor => <option key={factor.id} value={factor.id}>{factor.name}</option>)}</select></>}
        <label htmlFor="mfa-code">Six-digit authenticator code</label><input id="mfa-code" name="code" inputMode="numeric" autoComplete="one-time-code" type="text" maxLength={6} required pattern="[0-9]{6}" value={code} onChange={event => setCode(event.target.value.replace(/\s/g, ""))} aria-invalid={Boolean(error)} aria-describedby={error ? "mfa-code-help mfa-error" : "mfa-code-help"} disabled={busy}/>
        <p id="mfa-code-help" className="auth-instructions">Use the current code shown in your authenticator app. If it expires, wait for the next one.</p>
        <button className="button button-primary auth-button" disabled={busy || (!enrollment && !factorId)}>{busy ? "Verifying…" : "Verify code"}</button>
        {enrollment && <button className="plain-button" type="button" disabled={busy} onClick={() => remove(enrollment.factorId, true)}>Cancel this setup</button>}
      </form>}
      {canManage && !enrollment && <div className="mfa-devices">
        {verifiedFactors.length > 0 && <><h2>Your authenticators</h2><ul>{verifiedFactors.map(factor => <li key={factor.id}><span>{factor.name}<small>Verified</small></span>{verifiedFactors.length > 1 && <button className="plain-button" disabled={busy} onClick={() => remove(factor.id, false)} aria-label={`Remove ${factor.name}`}>Remove</button>}</li>)}</ul><button className="plain-button" disabled={busy} onClick={begin}>{busy ? "Starting…" : "Add backup authenticator"}</button><p className="auth-instructions">The website won’t remove your last verified authenticator. Test your backup by signing in with it in a separate browser session before removing an old device.</p></>}
        {pendingFactors.length > 0 && <><h2>Unfinished setup</h2><p>A setup key can’t be shown again after you leave this page. Remove unfinished setup before creating a replacement.</p><ul>{pendingFactors.map(factor => <li key={factor.id}><span>{factor.name}<small>Not verified</small></span><button className="plain-button" disabled={busy} onClick={() => remove(factor.id, true)} aria-label={`Cancel ${factor.name}`}>Cancel setup</button></li>)}</ul></>}
      </div>}
      {!state.enrolled && !state.mandatory && !enrollment && <div className="auth-options"><Link className="text-link" href="/portal" prefetch={false}>Return to portal while setup is optional</Link></div>}
      <details className="mfa-recovery"><summary>Lost your authenticator?</summary><p>Use another verified authenticator if you have one. This page does not generate recovery codes, and password-reset emails do not bypass MFA.</p><p>If all authenticators are unavailable, contact your NumeraCount account administrator through your established support channel. Recovery requires identity verification and administrator assistance. Never send a setup key or one-time code by email.</p></details>
      <form action="/api/auth/signout" method="post"><button className="plain-button" disabled={busy}>Sign out</button></form>
    </>}
  </div>;
}
