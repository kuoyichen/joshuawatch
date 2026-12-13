"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/", label: "首頁", icon: "🏠" },
  { href: "/add", label: "拍照新增", icon: "📷" },
  { href: "/review", label: "複習", icon: "🔁" },
  { href: "/questions", label: "錯題本", icon: "📚" },
];

export function NavBar() {
  const pathname = usePathname();
  return (
    <nav className="fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 pb-[env(safe-area-inset-bottom)]">
      <ul className="max-w-2xl mx-auto grid grid-cols-4">
        {items.map((it) => {
          const active = it.href === "/" ? pathname === "/" : pathname.startsWith(it.href);
          return (
            <li key={it.href}>
              <Link
                href={it.href}
                className={`flex flex-col items-center py-2 text-xs ${active ? "text-blue-600 font-semibold" : "text-slate-500"}`}
              >
                <span className="text-xl leading-none mb-1">{it.icon}</span>
                {it.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
