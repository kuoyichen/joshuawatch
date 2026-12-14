"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const icon = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  add: "M12 5v14M5 12h14",
  review: "M4 12a8 8 0 0 1 14-5.3M20 4v4h-4M20 12a8 8 0 0 1-14 5.3M4 20v-4h4",
  book: "M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4zM5 16a4 4 0 0 1 4-4h10",
};

const items = [
  { href: "/", label: "首頁", d: icon.home },
  { href: "/review", label: "複習", d: icon.review },
  { href: "/add", label: "新增", d: icon.add },
  { href: "/questions", label: "錯題本", d: icon.book },
];

export function NavBar() {
  const pathname = usePathname();
  return (
    <nav className="fixed bottom-0 inset-x-0 bg-white/90 backdrop-blur border-t border-slate-100 pb-[env(safe-area-inset-bottom)]">
      <ul className="max-w-xl mx-auto grid grid-cols-4">
        {items.map((it) => {
          const active = it.href === "/" ? pathname === "/" : pathname.startsWith(it.href);
          return (
            <li key={it.href}>
              <Link
                href={it.href}
                className={`flex flex-col items-center gap-1 py-2.5 text-[11px] ${active ? "text-slate-900" : "text-slate-400"}`}
              >
                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={active ? 2 : 1.6} strokeLinecap="round" strokeLinejoin="round">
                  <path d={it.d} />
                </svg>
                {it.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
