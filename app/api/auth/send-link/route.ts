import { authJSON, normalizedEmail, sameOrigin } from "@/lib/auth-requests";
import { userClient } from "@/lib/supabase";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return authJSON({ error: "Forbidden" }, 403);
  const input = await request.json().catch(() => null);
  const email = normalizedEmail(input?.email);
  if (!email) return authJSON({ error: "Enter a valid email address." }, 400);
  const supabase = await userClient();
  const siteUrl = new URL(process.env.SITE_URL || request.url).origin;
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: `${siteUrl}/auth/callback` },
  });
  if (error?.status === 429) return authJSON({ error: "Please wait before requesting another sign-in email." }, 429);
  if (error) console.error("Email sign-in request failed", { code: error.code, status: error.status });
  // Do not reveal whether the supplied email belongs to an existing client.
  return authJSON({ ok: true }, 202);
}
