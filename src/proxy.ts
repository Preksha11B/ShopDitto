import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = ["/", "/login", "/signup", "/forgot-password", "/reset-password"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Static assets and internal paths
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon.ico") ||
    pathname.match(/\.(png|jpg|jpeg|svg|css|js|ico|webp)$/)
  ) {
    return NextResponse.next();
  }

  // All API routes manage authentication internally and return 401 JSON if unauthorized
  if (pathname.startsWith("/api/")) return NextResponse.next();

  const hasSessionCookie = request.cookies.has("shopditto_session");
  const isPublicPage = pathname === "/" || PUBLIC_PATHS.some(
    (path) => path !== "/" && (pathname === path || pathname.startsWith(`${path}/`))
  );

  // If visiting protected page without session cookie, redirect to login
  if (!isPublicPage && !hasSessionCookie) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // If already authenticated and visiting login or signup, redirect to dashboard
  if (hasSessionCookie && (pathname === "/login" || pathname === "/signup")) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};