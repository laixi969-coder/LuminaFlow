import { NextRequest, NextResponse } from "next/server";

export function middleware(req: NextRequest) {
  const response = NextResponse.next();
  if (!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(req.cookies.get("lf_visitor")?.value || "")) {
    response.cookies.set("lf_visitor", crypto.randomUUID(), {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 31536000,
      secure: (process.env.LUMINAFLOW_ORIGIN || req.url).startsWith("https://"),
    });
    response.headers.set("Cache-Control", "private, no-store");
  }
  return response;
}
export const config = { matcher: ["/((?!api/|admin/|_next/|.*\\..*).*)"] };
