// Pure helpers that turn raw Wikidata rows into Artify sights. Kept free of I/O so they can be tested.

type Row = Record<string, string | undefined>;

export type Kind = "landmark" | "artwork";

export type SightGroup =
  | "religious"
  | "castle"
  | "tower"
  | "bridge"
  | "museum"
  | "ancient"
  | "monument"
  | "nature"
  | "square"
  | "building"
  | "painting"
  | "sculpture"
  | "artwork";

export interface RawSight {
  wikidataId: string;
  /** The district or town it's "located in" (P131); the importer resolves it to a town name. */
  placeQid: string | null;
  kind: Kind;
  name: string;
  wikiTitle: string;
  category: string | null;
  group: SightGroup;
  lat: number | null;
  lng: number | null;
  city: string | null;
  country: string | null;
  countryCode: string | null;
  imageFile: string | null;
  popularity: number;
  year: number | null;
  creator: string | null;
  museum: string | null;
  medium: string | null;
  movement: string | null;
  website: string | null;
  unesco: boolean;
}

export const qid = (uri: string) => uri.slice(uri.lastIndexOf("/") + 1);

/** "POINT(lng lat)" → [lat, lng] */
export function parsePoint(point: string | undefined): [number, number] | [null, null] {
  const m = point?.match(/POINT\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)/);
  if (!m) return [null, null];
  const lng = Number(m[1]);
  const lat = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return [null, null];
  }
  return [lat, lng];
}

/** Wikidata dates look like "1889-03-31T00:00:00Z" or "-0500-01-01T00:00:00Z" (500 BC). */
export function parseYear(date: string | undefined): number | null {
  const m = date?.match(/^(-?)(\d{1,})-/);
  if (!m) return null;
  const year = Number(m[2]) * (m[1] ? -1 : 1);
  return Number.isFinite(year) && year !== 0 ? year : null;
}

/** File name from a Special:FilePath URL. */
export function imageFile(url: string | undefined): string | null {
  if (!url) return null;
  const i = url.indexOf("Special:FilePath/");
  return i === -1 ? null : decodeURIComponent(url.slice(i + "Special:FilePath/".length));
}

/** Display name from the English Wikipedia title: "Pantheon, Rome" stays, "Atlas (statue)" → "Atlas". */
export function displayName(title: string): string {
  return title.replace(/\s*\([^)]*\)\s*$/, "").trim();
}

const GENERIC = new Set([
  "building",
  "tourist attraction",
  "structure",
  "architectural structure",
  "geographic location",
  "heritage site",
  "world heritage site",
  "cultural heritage",
  "group of structures or buildings",
  "landmark",
  "collection",
  "religious building",
  "successor state",
  "enclave",
  "city-state",
  "work of art",
  "artwork",
  "visual artwork",
]);

/** Pick the most specific, human-friendly category from "a|b|c". */
export function pickCategory(categories: string | undefined): string | null {
  const list = (categories ?? "")
    .split("|")
    .map((c) => c.trim())
    .filter((c) => c && !/^Q\d+$/.test(c) && !c.startsWith("Wikimedia"));
  const specific = list.filter((c) => !GENERIC.has(c.toLowerCase()));
  // Prefer short labels ("cathedral" over "Catholic cathedral of the diocese of …").
  specific.sort((a, b) => a.length - b.length);
  const picked = specific[0] ?? list[0] ?? null;
  return picked ? (CATEGORY_ALIASES[picked] ?? picked) : null;
}

/** Wikidata class names that read badly on a label, in plainer words. */
const CATEGORY_ALIASES: Record<string, string> = {
  "Commonwealth War Graves Commission maintained cemetery": "war cemetery",
  "Commonwealth War Graves Commission maintained memorial": "war memorial",
  polis: "ancient Greek city",
  city: "historic city",
  "big city": "historic city",
  "human settlement": "historic settlement",
  "urban area": "historic city",
  group: "group of sites",
  "group of structures or buildings": "group of buildings",
  "group of protected areas": "protected areas",
  "association football venue": "football stadium",
  "Catholic cathedral": "cathedral",
  "church building": "church",
  "fresco painting": "fresco",
  "group of paintings": "painting series",
  "group of casts": "sculpture",
};

const GROUP_RULES: [SightGroup, RegExp][] = [
  ["religious", /church|cathedral|basilica|mosque|temple|abbey|monaster|shrine|chapel|synagogue|pagoda|stupa|minster|convent|wat\b|religious/i],
  ["castle", /castle|palace|fort|citadel|château|chateau|kremlin|residence|manor|villa|walls?\b|fortification/i],
  ["tower", /tower|skyscraper|minaret|lighthouse|spire|high-rise/i],
  ["bridge", /bridge|viaduct|aqueduct/i],
  ["museum", /museum|gallery|library|opera|theatre|theater|concert hall/i],
  ["ancient", /archaeolog|ruin|ancient|pyramid|polis|necropolis|tomb|amphitheatre|amphitheater|megalith|prehistoric|rock art|cave/i],
  ["monument", /monument|memorial|statue|arch|obelisk|column|fountain|mausoleum|sculpture|cemetery/i],
  ["nature", /mountain|volcano|waterfall|lake|canyon|glacier|beach|national park|park|island|reef|forest|desert|river|valley|bay|natural|landscape|nature|garden|mount\b/i],
  ["square", /square|plaza|street|avenue|boulevard|market|piazza|district|old town|historic centre|historic center|historic city|historic settlement/i],
];

export function groupFor(kind: Kind, category: string | null): SightGroup {
  const c = category ?? "";
  if (kind === "artwork") {
    if (/painting|polyptych|triptych|altarpiece|fresco|mural|drawing|print|tapestry|mosaic/i.test(c)) return "painting";
    if (/sculpture|statue|relief|bust/i.test(c)) return "sculpture";
    return "artwork";
  }
  for (const [group, re] of GROUP_RULES) if (re.test(c)) return group;
  return "building";
}

export function landmarkFromRow(r: Row): RawSight | null {
  if (!r.item || !r.wikiTitle) return null;
  const [lat, lng] = parsePoint(r.coordinates);
  if (lat === null) return null;
  const category = pickCategory(r.categories);
  return {
    wikidataId: qid(r.item),
    placeQid: r.placeItem ? qid(r.placeItem) : null,
    kind: "landmark",
    name: displayName(r.wikiTitle),
    wikiTitle: r.wikiTitle,
    category,
    group: groupFor("landmark", category),
    lat,
    lng,
    city: r.city ?? null,
    country: countryName(r.country),
    countryCode: r.countryCode ?? null,
    imageFile: imageFile(r.image),
    popularity: Number(r.sitelinks ?? 0),
    year: parseYear(r.inceptionDate),
    creator: r.creator ?? null,
    museum: null,
    medium: null,
    movement: null,
    website: r.website ?? null,
    unesco: r.isUnesco === "true" || r.isUnesco === "1",
  };
}

/** Everyday names for countries Wikidata labels formally. */
const COUNTRY_NAMES: Record<string, string> = {
  "People's Republic of China": "China",
  "United States of America": "United States",
  "Kingdom of the Netherlands": "Netherlands",
  "Kingdom of Denmark": "Denmark",
  "State of Palestine": "Palestine",
  "Republic of Ireland": "Ireland",
  "Holy See": "Vatican City",
  "Federated States of Micronesia": "Micronesia",
};

export function countryName(label: string | undefined | null): string | null {
  if (!label) return null;
  return COUNTRY_NAMES[label] ?? label;
}

/** "Department of Paintings of the Louvre" is the Louvre to a visitor. */
export function museumName(name: string | undefined | null): string | null {
  if (!name) return null;
  return name.replace(/^Department of .+? of (?:the )?/i, "") || name;
}

/** Tidies administrative names: "Roma Capitale" → "Rome", "Copenhagen Municipality" → "Copenhagen". */
export function cityName(name: string | undefined | null): string | null {
  if (!name) return null;
  const fixed: Record<string, string> = { "Roma Capitale": "Rome", "Metropolitan City of Rome Capital": "Rome", "Mexico City Municipality": "Mexico City" };
  return (
    fixed[name] ??
    name
      .replace(/\s+(Municipality|Municipal District|Urban District|City Municipality)$/i, "")
      .replace(/^(Municipality|City) of /i, "")
      // London's 32 boroughs and the City of Westminster are all "London" to a visitor.
      .replace(/^London Borough of .+$|^Royal Borough of (?:Kensington and Chelsea|Greenwich|Kingston upon Thames)$|^Westminster$/i, "London")
      // Merged parishes name their parts in brackets: "Évora (São Mamede, Sé, São Pedro e Santo Antão)".
      .replace(/\s*\([^()]*\)(?:\s+e\s+.+)?$/, "")
  );
}

/** Splits the packed venue string from the artworks query. */
export function parseVenue(venue: string | undefined) {
  const [priority, museum, coord, city, country, iso, place] = (venue ?? "").split("|");
  if (!priority) return null;
  // The first character is the priority; a tie-break rank follows it.
  return {
    fromCollection: priority[0] !== "3",
    museum: museumName(museum),
    coordinates: coord || undefined,
    city: city || null,
    country: country || null,
    countryCode: iso || null,
    placeQid: place ? qid(place) : null,
  };
}

export function artworkFromRow(r: Row): RawSight | null {
  if (!r.item || !r.wikiTitle) return null;
  const venue = parseVenue(r.venue);
  // A work held by a museum is wherever the museum is; otherwise use its own position.
  const [lat, lng] = parsePoint(
    venue?.fromCollection ? venue.coordinates : (r.ownCoordinates ?? venue?.coordinates ?? r.coordinates),
  );
  if (lat === null) return null;
  const category = pickCategory(r.categories ?? r.category);
  return {
    wikidataId: qid(r.item),
    placeQid: venue?.placeQid ?? null,
    kind: "artwork",
    name: displayName(r.wikiTitle),
    wikiTitle: r.wikiTitle,
    category,
    group: groupFor("artwork", category),
    lat,
    lng,
    city: venue?.city ?? r.city ?? null,
    country: countryName(venue?.country ?? r.country),
    countryCode: venue?.countryCode ?? r.countryCode ?? null,
    imageFile: imageFile(r.image),
    popularity: Number(r.sitelinks ?? 0),
    year: parseYear(r.inceptionDate),
    creator: r.creator && !/^Q\d+$/.test(r.creator) ? r.creator : null,
    museum: venue?.museum ?? r.museumName ?? null,
    medium: r.medium ?? null,
    movement: r.movement ?? null,
    website: null,
    unesco: false,
  };
}

/**
 * Display names must be unique so people can tell sights apart. The most famous keeps the short
 * name ("David"); others fall back to their Wikipedia title ("David (Donatello)"), and if that
 * is still ambiguous, get their city ("Old Town, Tallinn").
 */
export function uniqueNames<T extends { name: string; wikiTitle: string; city: string | null; popularity: number }>(list: T[]): T[] {
  const byName = new Map<string, T[]>();
  for (const s of list) byName.set(s.name, [...(byName.get(s.name) ?? []), s]);
  const taken = new Set<string>();
  const out = new Map<T, string>();
  for (const group of byName.values()) {
    const sorted = [...group].sort((a, b) => b.popularity - a.popularity);
    for (const [i, s] of sorted.entries()) {
      const candidates = i === 0 ? [s.name] : [s.wikiTitle, s.city ? `${s.name}, ${s.city}` : null, `${s.wikiTitle} ${i + 1}`];
      out.set(s, candidates.find((c): c is string => !!c && !taken.has(c))!);
      taken.add(out.get(s)!);
    }
  }
  return list.map((s) => ({ ...s, name: out.get(s)! }));
}

/** URL-safe slug; callers make it unique. */
export function slugify(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** Strip the HTML Commons puts in "Artist" fields and collapse whitespace. */
export function stripHtml(html: string | undefined): string | null {
  if (!html) return null;
  const text = html
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text ? text.slice(0, 200) : null;
}
