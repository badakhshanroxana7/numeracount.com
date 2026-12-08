import { NextResponse } from "next/server";
import { getIdentity } from "@/lib/auth";
import { sameOrigin } from "@/lib/auth-requests";
import { userClient } from "@/lib/supabase";

function reply(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
}

export async function GET() {
  const identity = await getIdentity();
  if (!identity) return reply({ error: "Sign in again to manage your authenticator." }, 401);
  if (identity.role !== "staff") return reply({ error: "Staff access required." }, 403);
  const supabase = await userClient();
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error || !data) return reply({ error: "Authenticator settings are unavailable. Please try again." }, 503);
  return reply({
    verified: identity.mfaVerified && data.all.some(factor => factor.status === "verified"),
    mandatory: identity.mfaMandatory,
    enrolled: data.all.some(factor => factor.status === "verified"),
    factors: data.all.filter(factor => factor.factor_type === "totp").map(factor => ({
      id: factor.id, name: factor.friendly_name || "Authenticator app", status: factor.status,
    })),
  });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply({ error: "Forbidden" }, 403);
  const identity = await getIdentity();
  if (!identity) return reply({ error: "Your session expired. Sign in again." }, 401);
  if (identity.role !== "staff") return reply({ error: "Staff access required." }, 403);
  const input = await request.json().catch(() => null);
  if (!input || !["enroll", "verify", "cancel", "remove"].includes(input.action)) return reply({ error: "Choose a valid authenticator action." }, 400);
  const supabase = await userClient();
  const { data: listed, error: listError } = await supabase.auth.mfa.listFactors();
  if (listError || !listed) return reply({ error: "Unable to check your authenticators. Please try again." }, 503);
  const hasVerified = listed.all.some(factor => factor.status === "verified");
  if (input.action === "enroll") {
    if (hasVerified && !identity.mfaVerified) return reply({ error: "Verify an existing authenticator before adding another." }, 403);
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", issuer: "Numeracount", friendlyName: `Authenticator ${crypto.randomUUID().slice(0, 8)}` });
    if (error || !data) return reply({ error: error?.status === 429 ? "Please wait before trying setup again." : "Setup could not start. Remove an unfinished setup or try again.", }, error?.status === 429 ? 429 : 400);
    // Only this signed-in user's response contains the setup material. Never log it.
    return reply({ factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret });
  }
  if (typeof input.factorId !== "string") return reply({ error: "Choose an authenticator." }, 400);
  const factor = listed.all.find(item => item.id === input.factorId && item.factor_type === "totp");
  if (!factor) return reply({ error: "That authenticator is not available for your account." }, 403);
  if (input.action === "verify") {
    if (hasVerified && !identity.mfaVerified && factor.status !== "verified") return reply({ error: "Use an already verified authenticator to finish signing in." }, 403);
    if (typeof input.code !== "string" || !/^\d{6}$/.test(input.code)) return reply({ error: "Enter the six-digit code from your authenticator app." }, 400);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: input.code });
    if (error) return reply({ error: error.status === 429 ? "Too many attempts. Wait before trying again." : "The code was not accepted. Use a new code and check your device’s time settings." }, error.status === 429 ? 429 : 400);
    // The SSR client writes the upgraded session into cookies; return no tokens.
    return reply({ ok: true });
  }
  if (hasVerified && !identity.mfaVerified) return reply({ error: "Verify an existing authenticator before changing devices." }, 403);
  if (input.action === "cancel" && factor.status !== "unverified") return reply({ error: "Only unfinished setup can be canceled." }, 400);
  if (input.action === "remove") {
    if (!identity.mfaVerified || factor.status !== "verified") return reply({ error: "Verify MFA before removing an authenticator." }, 403);
    if (listed.all.filter(item => item.status === "verified").length < 2) return reply({ error: "Add and verify a backup authenticator before removing this one." }, 400);
  }
  const { error } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
  if (error) return reply({ error: "The authenticator could not be removed. Please try again." }, 400);
  return reply({ ok: true });
}
