import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, readSessionToken, authEnabled, isPublicPath } from "@/lib/auth";

// Gate every page and API route behind a valid session when auth is enabled.
//
// Doing this in middleware rather than per-route means a newly added route is
// protected by default. Forgetting to add a guard is the common way an
// authenticated app grows an unauthenticated hole.
//
// The webhook and cron routes are exempt because they authenticate differently:
// an HMAC signature and a shared secret respectively — a browser session would
// be meaningless for a machine caller.
export async function middleware(req: NextRequest) {
  if (!authEnabled()) return NextResponse.next();

  const { pathname } = req.nextUrl;
  if (isPublicPath(pathname)) return NextResponse.next();

  const session = await readSessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (session) return NextResponse.next();

  // An API caller gets a status code; a browser gets sent to the login page.
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const login = req.nextUrl.clone();
  login.pathname = "/login";
  login.searchParams.set("next", pathname);
  return NextResponse.redirect(login);
}

export const config = {
  // Skip Next internals and static assets — they carry no data worth gating and
  // matching them would add a middleware hop to every asset request.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.svg).*)"],
};
