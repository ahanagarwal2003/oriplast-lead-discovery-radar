import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth";
import { withPermission } from "@/lib/routeGuard";

async function postHandler() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return res;
}

export const POST = withPermission("auth/logout", "POST", postHandler);
