import { NextRequest, NextResponse } from "next/server";

// 若設定了 APP_PASSWORD，整個網站需要輸入密碼（HTTP Basic Auth，帳號任意）。
export function proxy(req: NextRequest) {
  const password = process.env.APP_PASSWORD;
  if (!password) return NextResponse.next();

  const auth = req.headers.get("authorization");
  if (auth?.startsWith("Basic ")) {
    const decoded = atob(auth.slice(6));
    const given = decoded.slice(decoded.indexOf(":") + 1);
    if (given === password) return NextResponse.next();
  }
  return new NextResponse("需要密碼", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="錯題本", charset="UTF-8"' },
  });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|icon-.*|icon.svg|apple-icon.*|api/cron).*)"],
};
