import { adminClient, userClient } from "./supabase";

export async function getIdentity() {
  if (process.env.PORTAL_ENABLED !== "true") return null;
  const supabase = await userClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user?.email || !user.email_confirmed_at) return null;
  const admin = adminClient();
  const { data: profile, error: profileError } = await admin.from("profiles").select("role").eq("id", user.id).single();
  if (profileError || !profile) return null;
  const role = profile.role === "staff" ? "staff" as const : "client" as const;
  let mfaVerified = false;
  const mfaEnrolled = role === "staff" && Boolean(user.factors?.some(factor => factor.status === "verified"));
  if (role === "staff") {
    // Verify the JWT, not a browser-supplied AAL or cached user object.
    const { data, error: claimsError } = await supabase.auth.getClaims();
    if (claimsError || !data?.claims || data.claims.sub !== user.id) return null;
    mfaVerified = mfaEnrolled && data.claims.aal === "aal2";
  }
  const mfaMandatory = process.env.STAFF_MFA_REQUIRED === "true";
  const requiresMfa = role === "staff" && (mfaMandatory || mfaEnrolled) && (!mfaEnrolled || !mfaVerified);
  return { id: user.id, email: user.email.toLowerCase(), role, mfaEnrolled, mfaVerified, mfaMandatory, requiresMfa };
}

// All existing staff APIs and document authorization inherit this check.
export async function getActor() {
  const identity = await getIdentity();
  return identity && !identity.requiresMfa ? identity : null;
}

export async function accessibleClient(clientId: string) {
  const actor = await getActor();
  if (!actor) return null;
  const admin = adminClient();
  const { data: client } = await admin.from("clients").select("id,name,email,auth_user_id,created_at").eq("id", clientId).single();
  if (!client) return null;
  if (actor.role !== "staff" && client.auth_user_id !== actor.id) return null;
  return { actor, client };
}
