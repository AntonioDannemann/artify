import Image from "next/image";
import Link from "next/link";
import { formatDistance, formatYear } from "@/lib/text";
import { wallFor } from "@/lib/wall";

export type Kind = "landmark" | "artwork";

/** The colour that stands for a sight on maps and lists: its wall for an artwork, ink for a building. */
export function swatchColour(s: { kind: Kind; category?: string | null; medium?: string | null; year?: number | null }) {
  return wallFor(s)?.colour ?? "var(--color-ink)";
}

export function KindTag({ sight, onDark = false }: { sight: { kind: Kind; category?: string | null; medium?: string | null; year?: number | null; unesco?: boolean | null }; onDark?: boolean }) {
  const wall = wallFor(sight);
  return (
    <span className={`inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-label font-medium ${onDark ? "text-plaster/85" : "text-soft"}`}>
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-hidden
          className={sight.kind === "artwork" ? "h-3 w-3 rounded-[3px] ring-1 ring-white/70" : "h-2.5 w-2.5 rounded-full bg-ink ring-1 ring-white/70"}
          style={wall ? { background: wall.colour } : undefined}
        />
        {sight.kind === "artwork" ? "Artwork" : "Landmark"}
      </span>
      {sight.unesco && <span>UNESCO World Heritage Site</span>}
    </span>
  );
}

/** "Paris, France" */
export function place(s: { city?: string | null; country?: string | null; museum?: string | null }) {
  return [s.museum, s.city, s.country].filter((v, i, a) => v && a.indexOf(v) === i).join(", ");
}

/** "Vincent van Gogh, 1889" or "Gothic cathedral, 1163" */
export function makerLine(s: { creator?: string | null; year?: number | null; category?: string | null; kind: Kind }) {
  const who = s.creator ?? (s.kind === "landmark" ? capitalise(s.category) : null);
  return [who, formatYear(s.year)].filter(Boolean).join(", ");
}

export function capitalise(s: string | null | undefined) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : null;
}

export function SightImage({
  src,
  alt,
  className = "",
  sizes = "(max-width: 768px) 100vw, 400px",
  priority = false,
  kind = "landmark",
  fit = "cover",
  imageClassName = "",
}: {
  src: string | null | undefined;
  alt: string;
  kind?: "landmark" | "artwork";
  className?: string;
  sizes?: string;
  priority?: boolean;
  /** "contain" shows the whole image, as a painting should be seen. */
  fit?: "cover" | "contain";
  imageClassName?: string;
}) {
  if (!src) {
    return (
      // Usually a work still under copyright, so Wikimedia has no free photo of it.
      <div className={`grid place-items-center bg-line/60 text-muted ${className}`}>
        <div className="flex flex-col items-center gap-2 px-4 text-center">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
            {kind === "artwork" ? (
              <>
                <rect x="3" y="4" width="18" height="16" rx="0.5" />
                <rect x="6.5" y="7.5" width="11" height="9" />
              </>
            ) : (
              <path d="M3 21h18M5 21V9l7-5 7 5v12M9 21v-6h6v6" />
            )}
          </svg>
          <span className="text-sm">No free photo of this {kind === "artwork" ? "work" : "place"}</span>
        </div>
      </div>
    );
  }
  const wikimedia = src.startsWith("https://upload.wikimedia.org/");
  return (
    <div className={`relative overflow-hidden ${className.includes("bg-") ? "" : "bg-line/60"} ${className}`}>
      {wikimedia ? (
        <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className={`${fit === "contain" ? "object-contain" : "object-cover"} ${imageClassName}`} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} className={`absolute inset-0 h-full w-full ${fit === "contain" ? "object-contain" : "object-cover"} ${imageClassName}`} />
      )}
    </div>
  );
}

export interface CardSight {
  slug: string;
  kind: Kind;
  name: string;
  category: string | null;
  city: string | null;
  country: string | null;
  museum?: string | null;
  creator?: string | null;
  year?: number | null;
  imageThumbUrl: string | null;
  unesco?: boolean | null;
  medium?: string | null;
}

export function SightCard({ sight, extra, compact = false }: { sight: CardSight; extra?: React.ReactNode; compact?: boolean }) {
  return (
    <Link
      href={`/sights/${sight.slug}`}
      className="group block overflow-hidden rounded-md bg-paper ring-1 ring-line transition hover:ring-ink/30"
    >
      <SightImage src={sight.imageThumbUrl} alt={sight.name} kind={sight.kind} className={compact ? "aspect-[4/3]" : "aspect-[4/5]"} />
      <div className="border-t-[5px] p-3" style={{ borderColor: swatchColour(sight) }}>
        <h3 className="font-semibold leading-snug group-hover:underline">{sight.name}</h3>
        <p className="mt-0.5 line-clamp-1 text-label text-soft">{makerLine(sight) || capitalise(sight.category)}</p>
        <p className="mt-0.5 line-clamp-1 text-label text-muted">{place(sight)}</p>
        {extra}
      </div>
    </Link>
  );
}

/** Horizontal, swipeable row of cards. */
export function Shelf({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div role="list" aria-label={label} className="shelf -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6">
      {children}
    </div>
  );
}

export function ShelfItem({ children }: { children: React.ReactNode }) {
  return (
    <div role="listitem" className="w-44 shrink-0 snap-start sm:w-52">
      {children}
    </div>
  );
}

export function PhotoCredit({ credit, license, href }: { credit?: string | null; license?: string | null; href?: string | null }) {
  if (!credit && !license) return null;
  return (
    <p className="text-[0.75rem] text-muted">
      Photo: {[credit, license].filter(Boolean).join(", ")}, via Wikimedia Commons
      {href && (
        <>
          {" "}
          <a href={href} className="underline underline-offset-2 hover:text-ink" target="_blank" rel="noreferrer">
            Full-size original
          </a>
        </>
      )}
    </p>
  );
}

/**
 * One line of a list on the plan: a bar in the sight's colour, its name and maker, and on the
 * right how far it is (or where it is, when we don't know where you are).
 */
export function SightRow({ sight, distanceKm, thumb = false }: { sight: CardSight; distanceKm?: number | null; thumb?: boolean }) {
  return (
    <li>
      <Link href={`/sights/${sight.slug}`} className="group grid grid-cols-[auto_1fr_auto] items-center gap-3 border-b border-plan py-2.5">
        {thumb ? (
          <span className="relative block h-12 w-12 overflow-hidden rounded-[3px] border-l-[5px]" style={{ borderColor: swatchColour(sight) }}>
            <SightImage src={sight.imageThumbUrl} alt="" kind={sight.kind} className="h-full w-full" sizes="48px" />
          </span>
        ) : (
          <span aria-hidden className="h-8 w-2.5 rounded-[2px]" style={{ background: swatchColour(sight) }} />
        )}
        <span className="min-w-0">
          <span className="block truncate font-medium leading-snug group-hover:underline">{sight.name}</span>
          <span className="block truncate text-label text-soft">{makerLine(sight) || capitalise(sight.category)}</span>
        </span>
        {distanceKm != null ? (
          <span className="numerals text-lg">{formatDistance(distanceKm)}</span>
        ) : (
          <span className="max-w-28 truncate text-right text-label text-soft">{sight.city ?? sight.country}</span>
        )}
      </Link>
    </li>
  );
}
