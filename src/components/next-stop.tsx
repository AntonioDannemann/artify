import Link from "next/link";
import { bearing, compass, distanceParts, walkMinutes } from "@/lib/text";
import { SightImage, type CardSight } from "./sight-bits";

export type Stop = CardSight & { id: number; distanceKm: number; lat: number | null; lng: number | null };

/** From where you stand, pick the next sight: another work in the same museum first, else the closest. */
export function pickNext(here: { museum?: string | null }, nearby: Stop[]): Stop | null {
  return (here.museum ? nearby.find((n) => n.museum === here.museum) : undefined) ?? nearby[0] ?? null;
}

export function Arrow({ degrees, className = "" }: { degrees: number | null; className?: string }) {
  return (
    <span aria-hidden className={`grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brass text-ink ${className}`}>
      {degrees == null ? (
        // Same building: a doorway rather than a direction.
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 21V4h14v17M3 21h18M14 12h.01" />
        </svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ transform: `rotate(${Math.round(degrees)}deg)` }}>
          <path d="M12 19V5M6 11l6-6 6 6" />
        </svg>
      )}
    </span>
  );
}

/** "350" with "metres, 5 min" under it: the distance is the biggest thing in the strip. */
export function Metres({ km, size = "md" }: { km: number; size?: "md" | "lg" }) {
  const { value, unit } = distanceParts(km);
  const minutes = walkMinutes(km);
  return (
    <span className="text-right">
      <span className={`numerals block leading-[0.85] ${size === "lg" ? "text-[3.2rem]" : "text-[1.7rem]"}`}>{value}</span>
      <span className="mt-1 block text-[0.6875rem] font-medium text-soft">
        {unit}
        {minutes != null && `, ${minutes} min`}
      </span>
    </span>
  );
}

/**
 * The strip at the bottom of every sight: where to go next, which way, and how far. The arrow is
 * a compass bearing (north is up), so the text names the direction too.
 */
export function NextStop({ here, next }: { here: { name: string; museum?: string | null; lat: number | null; lng: number | null }; next: Stop }) {
  const sameBuilding = (!!here.museum && here.museum === next.museum) || next.distanceKm < 0.03;
  const degrees = !sameBuilding && here.lat != null && here.lng != null && next.lat != null && next.lng != null ? bearing(here.lat, here.lng, next.lat, next.lng) : null;
  const lead = sameBuilding ? (here.museum ? "Next, in the same museum" : "Next, right here") : `Next, to the ${compass(degrees ?? 0)}`;
  return (
    <div className="pointer-events-none sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20 mt-10 px-3 md:bottom-5">
      <Link
        href={`/sights/${next.slug}`}
        className="pointer-events-auto mx-auto grid max-w-md grid-cols-[auto_1fr_auto] items-center gap-3 rounded-[18px] bg-plan py-2.5 pl-2.5 pr-4 text-ink shadow-[0_14px_30px_-10px_rgb(0_0_0/0.5)] ring-1 ring-black/5 transition hover:-translate-y-0.5"
      >
        <Arrow degrees={degrees} />
        <span className="min-w-0">
          <span className="block text-[0.6875rem] leading-tight text-soft">{lead}</span>
          <span className="block truncate font-semibold leading-tight">{next.name}</span>
          {next.creator && <span className="block truncate text-label text-soft">{next.creator}</span>}
        </span>
        {sameBuilding ? (
          <SightImage src={next.imageThumbUrl} alt="" kind={next.kind} className="h-11 w-11 rounded-[3px]" sizes="44px" />
        ) : (
          <Metres km={next.distanceKm} />
        )}
      </Link>
      <span className="sr-only">
        {next.name} is {sameBuilding ? "in the same place" : `${distanceParts(next.distanceKm).value} ${distanceParts(next.distanceKm).unit} away`} from {here.name}.
      </span>
    </div>
  );
}
