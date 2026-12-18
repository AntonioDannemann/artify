import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";
import { SightCard } from "@/components/sight-bits";
import { countries, searchSights, type SearchParams } from "@/lib/queries";

export const metadata: Metadata = { title: "Browse landmarks and artworks" };

const GROUPS: Record<string, { label: string; kind: "landmark" | "artwork" }> = {
  religious: { label: "Churches, temples and mosques", kind: "landmark" },
  castle: { label: "Castles and palaces", kind: "landmark" },
  tower: { label: "Towers and skyscrapers", kind: "landmark" },
  bridge: { label: "Bridges", kind: "landmark" },
  museum: { label: "Museums and theatres", kind: "landmark" },
  ancient: { label: "Ancient sites and ruins", kind: "landmark" },
  monument: { label: "Monuments and memorials", kind: "landmark" },
  nature: { label: "Natural wonders and parks", kind: "landmark" },
  square: { label: "Squares and old towns", kind: "landmark" },
  building: { label: "Other buildings", kind: "landmark" },
  painting: { label: "Paintings", kind: "artwork" },
  sculpture: { label: "Sculptures and statues", kind: "artwork" },
  artwork: { label: "Other artworks", kind: "artwork" },
};

async function countryOptions() {
  "use cache";
  cacheLife("days");
  return countries();
}

export default function ExplorePage({ searchParams }: PageProps<"/explore">) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="font-serif text-display">Browse</h1>
      <Suspense fallback={<div className="mt-6 h-96 animate-pulse rounded-xl bg-line/50" />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function one(v: string | string[] | undefined) {
  return Array.isArray(v) ? v[0] : v;
}

async function Results({ searchParams }: { searchParams: PageProps<"/explore">["searchParams"] }) {
  const sp = await searchParams;
  const params: SearchParams = {
    q: one(sp.q)?.slice(0, 100),
    kind: one(sp.kind) === "landmark" || one(sp.kind) === "artwork" ? (one(sp.kind) as "landmark" | "artwork") : undefined,
    group: one(sp.group) && GROUPS[one(sp.group)!] ? one(sp.group) : undefined,
    country: one(sp.country)?.slice(0, 2).toUpperCase() || undefined,
    unesco: one(sp.unesco) === "1",
    page: Number(one(sp.page)) || 1,
  };
  const [{ rows, total, page, pages }, countryList] = await Promise.all([searchSights(params), countryOptions()]);

  const href = (change: Partial<Record<keyof SearchParams, string | undefined>>) => {
    const next = new URLSearchParams();
    const merged = { q: params.q, kind: params.kind, group: params.group, country: params.country, unesco: params.unesco ? "1" : undefined, ...change };
    for (const [k, v] of Object.entries(merged)) if (v) next.set(k, String(v));
    const s = next.toString();
    return s ? `/explore?${s}` : "/explore";
  };

  const chip = (label: string, isActive: boolean, to: string) => (
    <Link
      key={label}
      href={to}
      aria-current={isActive ? "true" : undefined}
      className="shrink-0 rounded-full bg-paper px-3.5 py-1.5 text-sm font-medium ring-1 ring-line hover:ring-ink/40 aria-[current=true]:bg-ink aria-[current=true]:text-paper aria-[current=true]:ring-ink"
    >
      {label}
    </Link>
  );

  return (
    <>
      <form action="/explore" className="mt-5 flex flex-col gap-3 sm:flex-row" role="search">
        <label htmlFor="q" className="sr-only">
          Search
        </label>
        <input
          id="q"
          name="q"
          type="search"
          defaultValue={params.q}
          placeholder="Search by name, city, country, artist or museum"
          className="h-12 flex-1 rounded-full bg-paper px-5 text-base ring-1 ring-line placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-ink"
        />
        {params.kind && <input type="hidden" name="kind" value={params.kind} />}
        {params.group && <input type="hidden" name="group" value={params.group} />}
        {params.unesco && <input type="hidden" name="unesco" value="1" />}
        <label htmlFor="country" className="sr-only">
          Country
        </label>
        <select
          id="country"
          name="country"
          defaultValue={params.country ?? ""}
          className="h-12 rounded-full bg-paper px-4 ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-ink sm:w-56"
        >
          <option value="">All countries</option>
          {countryList.map((c) => (
            <option key={c.code} value={c.code ?? ""}>
              {c.name} ({c.count})
            </option>
          ))}
        </select>
        <button className="h-12 rounded-full bg-ink px-6 font-semibold text-paper hover:bg-[#1d2d52]">Search</button>
      </form>

      <div className="shelf -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {chip("Everything", !params.kind && !params.group && !params.unesco, href({ kind: undefined, group: undefined, unesco: undefined, page: undefined }))}
        {chip("Landmarks", params.kind === "landmark" && !params.group, href({ kind: "landmark", group: undefined, page: undefined }))}
        {chip("Artworks", params.kind === "artwork" && !params.group, href({ kind: "artwork", group: undefined, page: undefined }))}
        {chip("UNESCO World Heritage", Boolean(params.unesco), href({ unesco: params.unesco ? undefined : "1", page: undefined }))}
      </div>
      <div className="shelf -mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {Object.entries(GROUPS)
          .filter(([, g]) => !params.kind || g.kind === params.kind)
          .map(([id, g]) => chip(g.label, params.group === id, href({ group: params.group === id ? undefined : id, kind: g.kind, page: undefined })))}
      </div>

      <p className="mt-6 text-sm text-muted" aria-live="polite">
        {total.toLocaleString("en")} {total === 1 ? "result" : "results"}
        {params.q ? ` for “${params.q}”` : ""}
      </p>

      {rows.length === 0 ? (
        <div className="mt-6 rounded-xl bg-paper p-8 text-center ring-1 ring-line">
          <p className="font-semibold">Nothing matches those filters.</p>
          <p className="mt-1 text-soft">Check the spelling, or clear a filter. If you&apos;re standing in front of it, scan it: Artify adds new places as people find them.</p>
          <Link href="/explore" className="mt-4 inline-block font-semibold underline">
            Clear all filters
          </Link>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {rows.map((s) => (
            <SightCard key={s.id} sight={s} />
          ))}
        </div>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="mt-8 flex items-center justify-center gap-3">
          {page > 1 && (
            <Link href={href({ page: String(page - 1) })} className="rounded-full bg-paper px-4 py-2 font-semibold ring-1 ring-line">
              Previous
            </Link>
          )}
          <span className="text-sm text-muted">
            Page {page} of {pages}
          </span>
          {page < pages && (
            <Link href={href({ page: String(page + 1) })} className="rounded-full bg-paper px-4 py-2 font-semibold ring-1 ring-line">
              Next
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
