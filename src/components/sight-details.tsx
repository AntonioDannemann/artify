import Link from "next/link";
import type { Sight } from "@/db/schema";
import { formatDistance, formatYear, paragraphs } from "@/lib/text";
import { wallReason, type Wall } from "@/lib/wall";
import { FavouriteButton } from "./favourite-button";
import { capitalise, KindTag, makerLine, PhotoCredit, place, SightCard, SightImage } from "./sight-bits";

/** The printed card beside a work in a museum: name, maker and date, medium, where it is. */
export function WallLabel({
  sight,
  animate = false,
  tag = true,
  onLightWall = false,
  children,
}: {
  sight: Sight;
  animate?: boolean;
  tag?: boolean;
  onLightWall?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={`rounded-[2px] bg-plaster p-5 text-[#241e1a] shadow-[0_14px_30px_-14px_rgb(0_0_0/0.55)] sm:p-6 ${onLightWall ? "ring-1 ring-black/10" : ""} ${
        animate ? "animate-label-in [animation-delay:250ms]" : ""
      }`}
    >
      {tag && <KindTag sight={sight} />}
      <h1 className={`font-serif text-[2.3rem] leading-[0.95] sm:text-[2.75rem] ${tag ? "mt-2" : ""}`}>{sight.name}</h1>
      {makerLine(sight) && <p className="mt-2.5 font-medium">{makerLine(sight)}</p>}
      {sight.kind === "artwork" && sight.medium && <p className="text-sm text-[#4b443e]">{capitalise(sight.medium)}</p>}
      {place(sight) && <p className="mt-0.5 text-sm text-[#4b443e]">{place(sight)}</p>}
      {children && <div className="mt-5 flex flex-wrap items-center gap-3">{children}</div>}
    </div>
  );
}

/** The image as a museum would hang it: gilt for old paintings, a dark frame later, none for sculpture and modern art. */
export function Hung({ sight, wall, priority = false }: { sight: Sight; wall: Wall; priority?: boolean }) {
  if (!sight.imageThumbUrl) {
    return <SightImage src={null} alt={sight.name} kind="artwork" className="aspect-[4/5] h-full max-h-96 rounded-sm bg-black/15 text-current" />;
  }
  return (
    // The frame wraps the picture itself, so the image keeps its own proportions: next/image would need its size.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={sight.imageThumbUrl}
      alt={sight.name}
      fetchPriority={priority ? "high" : undefined}
      className={`frame-${wall.frame} h-auto max-h-full w-auto max-w-full object-contain`}
    />
  );
}

/**
 * An artwork's room: the wall is painted the colour a curator would choose for this work, the
 * picture hangs in the middle and the label sits below it.
 */
export function Room({ sight, wall, actions }: { sight: Sight; wall: Wall; actions?: React.ReactNode }) {
  const where = [sight.museum, sight.city].filter((v, i, a) => v && a.indexOf(v) === i).join(", ");
  return (
    <section style={{ background: wall.colour }} className={wall.light ? "text-ink" : "text-plaster"}>
      <div className="mx-auto flex min-h-14 max-w-6xl items-center justify-between gap-4 px-4 pt-3 sm:px-6">
        <span className="text-label opacity-80">{where}</span>
        {actions}
      </div>
      <div className="mx-auto flex h-[52vh] max-h-[680px] min-h-72 max-w-6xl items-center justify-center px-6 py-6 md:h-[60vh] md:px-10">
        <Hung sight={sight} wall={wall} priority />
      </div>
      <div className="mx-auto max-w-xl px-4 pb-10 pt-2">
        <WallLabel sight={sight} tag={false} onLightWall={wall.light} />
        <p className="mt-3 text-[0.75rem] opacity-70">{wallReason(wall, sight.year)}</p>
      </div>
    </section>
  );
}

/** A building's page: outdoors there is no wall, so the photo is the room. */
export function Outdoors({ sight, actions }: { sight: Sight; actions?: React.ReactNode }) {
  const facts = [
    sight.year != null && { value: formatYear(sight.year), label: "Built" },
    sight.unesco && { value: "UNESCO", label: "World Heritage Site" },
    sight.category && { value: capitalise(sight.category), label: "Type" },
    sight.creator && !sight.unesco && { value: sight.creator, label: "Architect" },
  ].filter(Boolean) as { value: string; label: string }[];
  return (
    <>
      <section className="relative h-[60vh] max-h-[760px] min-h-96 bg-ink text-white">
        <div className="absolute inset-0">
          <SightImage src={sight.imageThumbUrl} alt={sight.name} kind="landmark" className="h-full w-full bg-ink" priority sizes="100vw" />
        </div>
        <div aria-hidden className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/45 to-transparent" />
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-[rgb(16_20_26/0.85)] to-transparent" />
        <div className="absolute inset-x-0 top-0 mx-auto flex min-h-14 max-w-6xl items-center justify-between gap-4 px-4 pt-3 sm:px-6">
          <span className="text-label opacity-90">{[sight.city, sight.country].filter(Boolean).join(", ")}</span>
          {actions}
        </div>
        <div className="absolute inset-x-0 bottom-0 mx-auto max-w-6xl px-4 pb-6 sm:px-6 sm:pb-8">
          <KindTag sight={sight} onDark />
          <h1 className="mt-2 max-w-4xl font-serif text-[2.9rem] leading-[0.92] [text-wrap:balance] sm:text-hero">{sight.name}</h1>
        </div>
      </section>
      {facts.length > 0 && (
        <dl className="border-b border-line bg-paper">
          <div className="mx-auto grid max-w-6xl grid-cols-3 gap-4 px-4 py-4 sm:flex sm:gap-12 sm:px-6">
            {facts.slice(0, 3).map((f) => (
              <div key={f.label} className="min-w-0">
                <dd className="numerals truncate text-[1.45rem] leading-none">{f.value}</dd>
                <dt className="mt-1 text-[0.6875rem] text-soft">{f.label}</dt>
              </div>
            ))}
          </div>
        </dl>
      )}
    </>
  );
}

export function Facts({ sight }: { sight: Sight }) {
  const rows: [string, React.ReactNode][] = [];
  if (sight.category) rows.push(["Type", capitalise(sight.category)]);
  if (sight.creator) rows.push([sight.kind === "artwork" ? "Artist" : "Architect", sight.creator]);
  if (sight.year != null) rows.push([sight.kind === "artwork" ? "Made" : "Built", formatYear(sight.year)]);
  if (sight.movement) rows.push(["Movement", sight.movement]);
  if (sight.medium) rows.push(["Medium", capitalise(sight.medium)]);
  if (sight.museum) rows.push([sight.kind === "artwork" ? "Where to see it" : "Location", sight.museum]);
  if (sight.city || sight.country) rows.push(["Place", [sight.city, sight.country].filter(Boolean).join(", ")]);
  if (sight.unesco) rows.push(["Status", "UNESCO World Heritage Site"]);
  if (rows.length === 0) return null;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-soft">{k}</dt>
          <dd className="font-medium">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SightBody({
  sight,
  favourite,
  nearby,
}: {
  sight: Sight;
  favourite: boolean | null;
  nearby: (Parameters<typeof SightCard>[0]["sight"] & { id: number; distanceKm: number })[];
}) {
  const link = "text-ink underline decoration-brass decoration-2 underline-offset-4 hover:decoration-ink";
  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_300px]">
      <article>
        <h2 className="sr-only">About {sight.name}</h2>
        <div className="prose-wall">
          {paragraphs(sight.description).map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
        <div className="mt-6 flex flex-wrap gap-5 text-sm font-semibold">
          {sight.wikipediaUrl && (
            <a href={sight.wikipediaUrl} target="_blank" rel="noreferrer" className={link}>
              Read more on Wikipedia
            </a>
          )}
          {sight.website && (
            <a href={sight.website} target="_blank" rel="noreferrer" className={link}>
              Official website
            </a>
          )}
          {sight.lat != null && sight.lng != null && (
            <a href={`https://www.openstreetmap.org/directions?to=${sight.lat}%2C${sight.lng}`} target="_blank" rel="noreferrer" className={link}>
              Directions
            </a>
          )}
        </div>
      </article>
      <aside className="space-y-5">
        <div className="rounded-md bg-paper p-5 ring-1 ring-line">
          <Facts sight={sight} />
          {favourite !== null && (
            <div className="mt-5">
              <FavouriteButton sightId={sight.id} initial={favourite} />
            </div>
          )}
        </div>
        <PhotoCredit credit={sight.imageCredit} license={sight.imageLicense} href={sight.imageUrl} />
      </aside>

      {nearby.length > 0 && (
        <section className="lg:col-span-2">
          <h2 className="mb-4 border-b-2 border-ink pb-1.5 font-serif text-title">Also nearby</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {nearby.map((n) => (
              <SightCard
                key={n.id}
                sight={n}
                compact
                extra={
                  <p className="numerals mt-1 text-base">
                    {n.museum && n.museum === sight.museum ? <span className="font-sans text-label font-semibold [font-stretch:100%]">Same museum</span> : formatDistance(n.distanceKm)}
                  </p>
                }
              />
            ))}
          </div>
        </section>
      )}

      <p className="text-label text-soft lg:col-span-2">
        Text from <Link href={sight.wikipediaUrl ?? "https://en.wikipedia.org"} className="underline">Wikipedia</Link>, available under CC BY-SA 4.0.
      </p>
    </div>
  );
}
