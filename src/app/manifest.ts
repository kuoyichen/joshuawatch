import type { MetadataRoute } from "next";

// GitHub Pages 備用版放在 /joshuawatch 底下，圖示和起始網址要加上這段路徑
const base = process.env.PAGES_BASE_PATH ?? "";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "錯題本",
    short_name: "錯題本",
    description: "拍照框選考卷錯題，自動辨識分類，依 0／1／3／7 天提醒複習",
    start_url: `${base}/`,
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#2563eb",
    lang: "zh-Hant-TW",
    icons: [
      { src: `${base}/icon-192.png`, sizes: "192x192", type: "image/png" },
      { src: `${base}/icon-512.png`, sizes: "512x512", type: "image/png" },
      { src: `${base}/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
