import type { Metadata, Viewport } from "next";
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
  themeColor: "#2563eb",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-Hant-TW" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900">
        <main className="flex-1 w-full max-w-2xl mx-auto px-4 pt-4 pb-24">{children}</main>
        <NavBar />
      </body>
    </html>
  );
}
