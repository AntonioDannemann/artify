import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ScanButton } from "@/components/scan-button";
import { makerLine, place, SightCard } from "@/components/sight-bits";
import { userFavourites, userScans } from "@/lib/queries";
import { currentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Your collection" };

export default function CollectionPage({ searchParams }: PageProps<"/collection">) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="font-serif text-display">Your collection</h1>
      <Suspense fallback={<div className="mt-6 h-96 animate-pulse rounded-xl bg-line/50" />}>
        <Collection searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Collection({ searchParams }: { searchParams: PageProps<"/collection">["searchParams"] }) {
  const sp = await searchParams;
  const tab = sp.tab === "saved" ? "saved" : "found";
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : undefined;
  const user = await currentUser();
  const [found, saved] = user ? await Promise.all([userScans(user.id, tab === "found" ? q : undefined), userFavourites(user.id)]) : [[], []];

  return (
    <>
      {user?.isGuest && found.length > 0 && (
        <p className="mt-4 rounded-lg bg-brass-soft px-4 py-3 text-sm">
          You&apos;re collecting as a guest on this device.{" "}
          <Link href="/signup?next=/collection" className="font-semibold underline">
            Create an account
          </Link>{" "}
          to keep your finds safe.
        </p>
      )}

      <div className="mt-6 flex items-center gap-2 border-b border-line" role="tablist">
        {(
          [
            ["found", `Found (${found.length})`],
            ["saved", `Saved (${saved.length})`],
          ] as const
        ).map(([id, label]) => (
          <Link
            key={id}
            href={id === "found" ? "/collection" : "/collection?tab=saved"}
            role="tab"
            aria-selected={tab === id}
            className="-mb-px border-b-2 border-transparent px-4 py-2.5 font-semibold text-muted aria-selected:border-ink aria-selected:text-ink"
          >
            {label}
          </Link>
        ))}
      </div>

      {tab === "found" && (
        <>
          {(found.length > 0 || q) && (
            <form className="mt-5" role="search">
              <label htmlFor="cq" className="sr-only">
                Search your finds
              </label>
              <input
                id="cq"
                name="q"
                type="search"
                defaultValue={q}
                placeholder="Search your finds"
                className="h-11 w-full max-w-md rounded-full bg-paper px-5 ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-ink"
              />
            </form>
          )}
          {found.length === 0 ? (
            <Empty
              title={q ? `Nothing in your collection matches “${q}”.` : "Your collection is empty."}
              text={q ? "Try another search." : "Scan your first landmark or artwork and it will appear here, with your own photo."}
            />
          ) : (
            <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {found.map((f) => (
                <li key={f.scanId}>
                  <Link href={`/scans/${f.scanId}`} className="flex gap-4 rounded-lg bg-paper p-3 ring-1 ring-line hover:ring-ink/30">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/photos/${f.scanId}`} alt="" loading="lazy" className="h-24 w-24 shrink-0 rounded-md object-cover" />
                    <div className="min-w-0">
                      <p className="font-semibold leading-snug">{f.sight.name}</p>
                      <p className="line-clamp-1 text-label text-soft">{makerLine(f.sight)}</p>
                      <p className="line-clamp-1 text-label text-muted">{place(f.sight)}</p>
                      <p className="mt-1 text-label text-muted">
                        {f.scannedAt.toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" })}
                      </p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {tab === "saved" &&
        (saved.length === 0 ? (
          <Empty title="Nothing saved yet." text="Tap Save on any landmark or artwork to build a list of places to visit." browse />
        ) : (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {saved.map((s) => (
              <SightCard key={s.id} sight={s} />
            ))}
          </div>
        ))}
    </>
  );
}

function Empty({ title, text, browse = false }: { title: string; text: string; browse?: boolean }) {
  return (
    <div className="mt-6 flex flex-col items-start gap-4 rounded-xl bg-paper p-8 ring-1 ring-line">
      <div>
        <p className="text-lg font-semibold">{title}</p>
        <p className="mt-1 text-soft">{text}</p>
      </div>
      {browse ? (
        <Link href="/explore" className="rounded-full bg-ink px-5 py-2.5 font-semibold text-paper">
          Browse sights
        </Link>
      ) : (
        <ScanButton variant="hero" />
      )}
    </div>
  );
}
