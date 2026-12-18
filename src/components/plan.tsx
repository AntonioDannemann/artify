"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { bearing, compass, haversineKm } from "@/lib/text";
import { WALLS } from "@/lib/wall";
import { Arrow, Metres, type Stop } from "./next-stop";
import { makerLine, SightRow } from "./sight-bits";
import { PlanMap, type Filter, type MapSight, type Point } from "./world-map";

type Status = "idle" | "locating" | "done" | "denied";

/**
 * The home screen: the map is the floor plan, and the sheet over it says what's closest and how
 * far. Until we know where you are, the sheet shows the server-rendered introduction instead.
 */
export function Plan({ total, intro, discover }: { total: number; intro: React.ReactNode; discover: React.ReactNode }) {
  const [status, setStatus] = useState<Status>("idle");
  const [me, setMe] = useState<Point | null>(null);
  const [nearby, setNearby] = useState<Stop[]>([]);
  const [selected, setSelected] = useState<MapSight | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [focus, setFocus] = useState<{ bottom: number; left: number } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);

  const locate = useCallback(() => {
    if (!navigator.geolocation) return setStatus("denied");
    setStatus("locating");
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        const here = { lat: coords.latitude, lng: coords.longitude };
        const res = await fetch(`/api/nearby?lat=${here.lat}&lng=${here.lng}&radius=25`);
        const json = (await res.json()) as { sights: Stop[] };
        setMe(here);
        setNearby(json.sights);
        setStatus("done");
        // Fit you and the closest sight in the part of the map the sheet doesn't cover.
        const desktop = window.matchMedia("(min-width: 768px)").matches;
        setFocus({ bottom: desktop ? 0 : (sheet.current?.offsetHeight ?? 300), left: 0 });
      },
      () => setStatus("denied"),
      { timeout: 10_000, maximumAge: 5 * 60_000, enableHighAccuracy: true },
    );
  }, []);

  // If location is already allowed, don't make people ask for it again.
  useEffect(() => {
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((p) => p.state === "granted" && locate())
      .catch(() => {});
  }, [locate]);

  const closest = nearby[0] ?? null;
  const target = closest?.lat != null && closest.lng != null ? { lat: closest.lat, lng: closest.lng } : null;

  function pick(s: MapSight) {
    setSelected(s);
    sheet.current?.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="relative -mb-24 h-[calc(100dvh-3.5rem-4.6rem-env(safe-area-inset-bottom))] overflow-hidden md:-mb-12 md:grid md:h-[calc(100dvh-3.5rem)] md:grid-cols-[minmax(360px,420px)_1fr]">
      <h1 className="sr-only">Artify: sights near you</h1>

      <div className="absolute inset-0 md:relative md:order-2">
        <PlanMap filter={filter} me={me} target={target} focus={focus} onSelect={pick} />

        <div className="absolute inset-x-3 top-3 flex flex-col gap-2 md:left-4 md:right-auto md:w-96">
          <form action="/explore" role="search" className="relative">
            <label htmlFor="plan-search" className="sr-only">
              Search sights
            </label>
            <input
              id="plan-search"
              name="q"
              type="search"
              placeholder={`Search ${total.toLocaleString("en")} sights`}
              className="w-full rounded-xl bg-paper py-3 pl-10 pr-4 text-[0.9375rem] shadow-[0_6px_18px_rgb(27_36_48/0.14)] ring-1 ring-line outline-none placeholder:text-soft focus:ring-2 focus:ring-ink"
            />
            <svg className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-soft" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
          </form>
          <div className="flex gap-1 self-start rounded-full bg-paper p-1 shadow-[0_6px_18px_rgb(27_36_48/0.12)] ring-1 ring-line" role="group" aria-label="Show on the map">
            {(["all", "landmark", "artwork"] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={filter === k}
                onClick={() => setFilter(k)}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-label font-semibold text-soft aria-pressed:bg-ink aria-pressed:text-plaster"
              >
                {k === "landmark" && <span aria-hidden className="h-2 w-2 rounded-full bg-current" />}
                {k === "artwork" && <span aria-hidden className="h-2.5 w-2.5 rounded-[2px]" style={{ background: WALLS.romantic.colour }} />}
                {k === "all" ? "Everything" : k === "landmark" ? "Buildings" : "Art"}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div
        ref={sheet}
        className={`absolute inset-x-0 bottom-0 z-10 overflow-y-auto overscroll-contain rounded-t-[22px] bg-paper px-4 pb-6 shadow-[0_-10px_30px_rgb(27_36_48/0.14)] transition-[max-height] duration-300 md:relative md:order-1 md:max-h-none md:rounded-none md:px-6 md:shadow-[1px_0_0_var(--color-line)] ${
          expanded ? "max-h-[85%]" : "max-h-[46%]"
        }`}
      >
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          aria-label={expanded ? "Show more map" : "Show more list"}
          aria-expanded={expanded}
          className="sticky top-0 z-10 -mx-4 mb-1 flex w-[calc(100%+2rem)] justify-center bg-paper pb-2 pt-2.5 md:hidden"
        >
          <span className="h-1 w-10 rounded-full bg-line" />
        </button>

        {selected && <Selected sight={selected} me={me} onClose={() => setSelected(null)} />}

        {closest ? (
          <section aria-labelledby="closest" className="md:pt-6">
            <Link href={`/sights/${closest.slug}`} className="group grid grid-cols-[1fr_auto] items-end gap-4 border-b-2 border-ink pb-3">
              <span className="min-w-0">
                <span className="block text-label text-soft">Closest to you</span>
                <span id="closest" className="mt-0.5 block font-serif text-[2rem] leading-none group-hover:underline">
                  {closest.name}
                </span>
                <span className="mt-1 block truncate text-label text-soft">{makerLine(closest)}</span>
              </span>
              <Metres km={closest.distanceKm} size="lg" />
            </Link>
            {me && target && (
              <p className="mt-2 flex items-center gap-2 text-label text-soft">
                <Arrow degrees={bearing(me.lat, me.lng, target.lat, target.lng)} className="h-6 w-6 [&_svg]:h-3 [&_svg]:w-3" />
                Head {compass(bearing(me.lat, me.lng, target.lat, target.lng))}, along the dashed line on the map.
              </p>
            )}
            <ul className="mt-2" aria-label="Also near you">
              {nearby.slice(1, 9).map((s) => (
                <SightRow key={s.id} sight={s} distanceKm={s.distanceKm} />
              ))}
            </ul>
          </section>
        ) : (
          <>
            {intro}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={locate}
                disabled={status === "locating"}
                className="inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold ring-1 ring-ink/25 hover:ring-ink disabled:opacity-60"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
                  <circle cx="12" cy="12" r="3.5" />
                  <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
                </svg>
                {status === "locating" ? "Finding you…" : "Show what's near me"}
              </button>
              {status === "denied" && <p className="text-label text-soft">Location is off. Allow it for this site in your browser settings, then try again.</p>}
              {status === "done" && <p className="text-label text-soft">Nothing in the collection within 25 km. Search or browse the map instead.</p>}
            </div>
          </>
        )}

        {discover}
      </div>
    </div>
  );
}

function Selected({ sight, me, onClose }: { sight: MapSight; me: Point | null; onClose: () => void }) {
  const km = me ? haversineKm(me.lat, me.lng, sight.lat, sight.lng) : null;
  const colour = sight.w ? WALLS[sight.w].colour : "var(--color-ink)";
  return (
    <section aria-label="Selected on the map" className="mb-5 rounded-lg bg-plan p-3 md:mt-6">
      <div className="flex items-start gap-3">
        <span aria-hidden className={sight.kind === "artwork" ? "mt-1 h-4 w-4 shrink-0 rounded-[3px] ring-2 ring-white" : "mt-1 h-3.5 w-3.5 shrink-0 rounded-full ring-2 ring-white"} style={{ background: colour }} />
        <Link href={`/sights/${sight.slug}`} className="min-w-0 flex-1 font-serif text-2xl leading-none hover:underline">
          {sight.name}
        </Link>
        {km != null && <Metres km={km} />}
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 -mt-1 rounded-full p-1.5 text-soft hover:bg-paper">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <Link href={`/sights/${sight.slug}`} className="mt-3 inline-block text-sm font-semibold underline decoration-brass decoration-2 underline-offset-4">
        Open {sight.kind === "artwork" ? "the work" : "the place"}
      </Link>
    </section>
  );
}
