import { NextResponse, type NextRequest } from "next/server";

const mobileUserAgentPattern = /Android|iPhone|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i;

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname !== "/" && pathname !== "/upload") return NextResponse.next();

  const userAgent = request.headers.get("user-agent") ?? "";
  if (!mobileUserAgentPattern.test(userAgent)) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = "/m";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/", "/upload"]
};
