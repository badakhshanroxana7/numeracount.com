import { NextResponse } from "next/server";
import { authJSON, sameOrigin } from "@/lib/auth-requests";
import { userClient } from "@/lib/supabase";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return authJSON({ error: "Forbidden" }, 403);
  const supabase = await userClient();
  await supabase.auth.signOut();
  const origin = new URL(process.env.SITE_URL || request.url).origin;
  return NextResponse.redirect(new URL("/", origin), 303);
}
