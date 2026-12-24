import { NextRequest, NextResponse } from "next/server";

// GitHub Pages 備用版的網頁會跨網域呼叫這裡的 API，只開放這個來源
const PAGES_ORIGIN = "https://kuoyichen.github.io";

export function proxy(req: NextRequest) {
  const fromPages =
    req.headers.get("origin") === PAGES_ORIGIN && req.nextUrl.pathname.startsWith("/api/");
  if (!fromPages) return authorize(req);

  // 瀏覽器在 PATCH／DELETE／JSON 請求前會先送 OPTIONS 詢問，這時不會帶密碼
  const res = req.method === "OPTIONS" ? new NextResponse(null, { status: 204 }) : authorize(req);
  res.headers.set("Access-Control-Allow-Origin", PAGES_ORIGIN);
  res.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE");
  res.headers.set("Access-Control-Allow-Headers", "Content-Type");
  res.headers.set("Access-Control-Max-Age", "86400");
  res.headers.append("Vary", "Origin");
  return res;
}

// 若設定了 APP_PASSWORD，整個網站需要輸入密碼（HTTP Basic Auth，帳號任意）。
function authorize(req: NextRequest) {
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
