import type { Metadata, Viewport } from "next";
import "katex/dist/katex.min.css";
import "./globals.css";
import "react-image-crop/dist/ReactCrop.css";
import { NavBar } from "@/components/NavBar";

export const metadata: Metadata = {
  title: "錯題本",
  description: "拍照框選考卷錯題，自動辨識分類，隨時複習",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // 像 App 一樣固定縮放，避免不小心雙指放大後畫面右邊被切掉、底部選單少一格
  maximumScale: 1,
  userScalable: false,
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-Hant-TW" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-white text-slate-900">
        <main className="flex-1 w-full max-w-xl mx-auto px-5 pt-4 pb-28">{children}</main>
        <NavBar />
      </body>
    </html>
  );
}
