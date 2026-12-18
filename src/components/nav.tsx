"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lens, ScanButton } from "./scan-button";

const LINKS = [
  { href: "/", label: "Near me", icon: "M9 4l-6 2v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14" },
  { href: "/explore", label: "Browse", icon: "M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-3.5-3.5" },
  { href: "/collection", label: "Collection", icon: "M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5" },
  { href: "/badges", label: "Badges", icon: "M12 15a6 6 0 100-12 6 6 0 000 12zM8.5 14l-1.5 7 5-3 5 3-1.5-7" },
];

function active(pathname: string | null, href: string) {
  if (pathname === null) return false;
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

/*
 * The nav highlights the current page, which needs the URL. The URL is only known at request
 * time, so layout.tsx renders the plain version (pathname null) as a Suspense fallback and the
 * highlighted version streams in.
 */
export function CurrentHeader({ account }: { account: React.ReactNode }) {
  return <Header account={account} pathname={usePathname()} />;
}

export function CurrentTabBar() {
  return <TabBar pathname={usePathname()} />;
}

export function Header({ account, pathname }: { account: React.ReactNode; pathname: string | null }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/92 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-serif text-[1.6rem] leading-none">
          <Lens size={28} />
          Artify
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active(pathname, l.href) ? "page" : undefined}
              className="rounded-full px-3 py-1.5 text-sm font-medium text-soft hover:bg-plan hover:text-ink aria-[current=page]:bg-ink aria-[current=page]:text-plaster"
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <div className="hidden md:block">
            <ScanButton variant="lens" />
          </div>
          {account}
        </div>
      </div>
    </header>
  );
}

export function TabBar({ pathname }: { pathname: string | null }) {
  const tab = (l: (typeof LINKS)[number]) => (
    <Link
      key={l.href}
      href={l.href}
      aria-current={active(pathname, l.href) ? "page" : undefined}
      className="flex flex-1 flex-col items-center gap-0.5 py-2 text-[0.6875rem] font-medium text-muted aria-[current=page]:text-ink"
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
        <path d={l.icon} />
      </svg>
      {l.label}
    </Link>
  );
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      <div className="mx-auto flex max-w-md items-end">
        {LINKS.slice(0, 2).map(tab)}
        <div className="flex flex-1 justify-center">
          <ScanButton variant="tab" />
        </div>
        {LINKS.slice(2).map(tab)}
      </div>
    </nav>
  );
}
