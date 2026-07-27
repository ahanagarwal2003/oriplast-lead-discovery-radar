import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, createSessionToken, isRole } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";
import { withPermission } from "@/lib/routeGuard";

// POST { email, password } → sets a signed session cookie.
async function postHandler(req: Request) {
  try {
    const body = await req.json();
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    }

    const user = await prisma.appUser.findUnique({ where: { email } });

    // One generic message and the same work either way: distinguishing "no such
    // user" from "wrong password" tells an attacker which emails are valid.
    const ok = user?.active ? verifyPassword(password, user.passwordHash, user.passwordSalt) : false;
    if (!user || !ok || !isRole(user.role)) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const token = await createSessionToken({ userId: user.id, email: user.email, role: user.role });
    if (!token) {
      return NextResponse.json({ error: "SESSION_SECRET is not configured on the server." }, { status: 500 });
    }

    await prisma.appUser.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    const res = NextResponse.json({ ok: true, role: user.role, name: user.name });
    res.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_TTL_SECONDS,
    });
    return res;
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Login failed" }, { status: 500 });
  }
}

export const POST = withPermission("auth/login", "POST", postHandler);
