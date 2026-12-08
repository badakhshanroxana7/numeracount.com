import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getIdentity } from "@/lib/auth";
import AuthShell from "@/app/components/auth-shell";
import MfaForm from "./mfa-form";

export const dynamic = "force-dynamic";
// Keep native same-origin form POSTs identifiable; no-referrer makes their Origin null.
export const metadata: Metadata = { title: "Staff MFA | Numeracount", referrer: "same-origin", robots: { index: false, follow: false } };

export default async function MfaPage() {
  const identity = await getIdentity();
  if (!identity) redirect("/login");
  if (identity.role !== "staff") return <AuthShell title="Staff access required" description="This account does not have staff access. Sign in with your staff account, or ask your account administrator to review access."><p className="auth-instructions mfa-account-email">Signed in as <strong>{identity.email}</strong>.</p><Link className="text-link" href="/portal">Return to your portal</Link><form action="/api/auth/signout" method="post"><button className="plain-button">Sign out</button></form></AuthShell>;
  return <AuthShell title="Staff security" description="Use an authenticator app to protect your staff account and access to client documents."><p className="auth-instructions mfa-account-email">Signed in as <strong>{identity.email}</strong>.</p><MfaForm/></AuthShell>;
}
