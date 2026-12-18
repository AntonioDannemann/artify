import "server-only";
import { displayName, groupFor, slugify } from "./normalize";
import { summarize } from "./text";
import type { NewSight } from "@/db/schema";

const UA = "Artify/2.0 (open-source educational project)";

interface Page {
  title: string;
  extract?: string;
  description?: string;
  missing?: boolean;
  coordinates?: { lat: number; lon: number }[];
  original?: { source: string };
  thumbnail?: { source: string };
  pageprops?: { wikibase_item?: string; disambiguation?: string };
}

/**
 * Build a new sight from an English Wikipedia article, for things users scan that aren't
 * in the seeded database yet. Returns null for missing or disambiguation pages.
 */
export async function sightFromWikipedia(
  title: string,
  extra: { kind: "landmark" | "artwork"; city?: string | null; country?: string | null; creator?: string | null },
): Promise<Omit<NewSight, "slug"> & { slugBase: string } | null> {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    prop: "extracts|description|coordinates|pageimages|pageprops",
    exintro: "1",
    explaintext: "1",
    piprop: "original|thumbnail",
    pithumbsize: "1024",
    redirects: "1",
    titles: title,
  });
  const res = await fetch(`https://en.wikipedia.org/w/api.php?${params}`, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { query?: { pages?: Page[] } };
  const page = json.query?.pages?.[0];
  if (!page || page.missing || page.pageprops?.disambiguation !== undefined || !page.extract) return null;
  if (page.extract.length < 80) return null;

  const coord = page.coordinates?.[0];
  const name = displayName(page.title);
  const category = page.description ?? null;
  return {
    slugBase: slugify(name),
    wikidataId: page.pageprops?.wikibase_item ?? null,
    kind: extra.kind,
    name,
    category,
    group: groupFor(extra.kind, category),
    summary: summarize(page.extract),
    description: page.extract.trim(),
    lat: coord?.lat ?? null,
    lng: coord?.lon ?? null,
    city: extra.city ?? null,
    country: extra.country ?? null,
    creator: extra.creator ?? null,
    wikipediaUrl: wikipediaUrl(page.title),
    imageUrl: page.original?.source ?? null,
    imageThumbUrl: page.thumbnail?.source ?? page.original?.source ?? null,
    imageCredit: "Wikimedia Commons",
    popularity: 0,
  };
}

export function wikipediaUrl(title: string): string {
  return `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
}
