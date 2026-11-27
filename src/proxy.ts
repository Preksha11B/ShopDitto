import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = ["/", "/dashboard", "/login", "/signup", "/forgot-password", "/reset-password"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // All API routes manage authentication or fallback to demo user internally
  if (pathname.startsWith("/api/")) return NextResponse.next();

  const hasSessionCookie = request.cookies.has("shopditto_session");
  const isPublicPage = PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));

  if (isPublicPage || hasSessionCookie) {
    return NextResponse.next();
  }

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("next", pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};