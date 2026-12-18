// Builds data/sights.json.gz: UNESCO World Heritage Sites, ~36,000 well-known landmarks and every
// painting and sculpture with an English Wikipedia article and a known location, enriched with Wikipedia summaries and Commons photo credits.
//
//   npm run data:import            (first run ≈ 1–2 hours, cached after; needs network)
//   npm run db:seed                (loads data/sights.json.gz into Postgres, offline)

import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { artworksQuery, famousLandmarksQuery, sparql, unescoQuery, USER_AGENT } from "./sparql";
import { cleanExtract, summarize } from "../../src/lib/text";
import { artworkFromRow, cityName, countryName, landmarkFromRow, slugify, stripHtml, uniqueNames, type RawSight } from "../../src/lib/normalize";

// Landmarks known in at least this many Wikipedia languages (UNESCO sites always count).
// At 10 that is ~36,000 worldwide: Portugal gets ~270, not 15.
const LANDMARK_MIN_SITELINKS = 10;
// Artworks need only an English article and a place you can see them.
const ARTWORK_MIN_SITELINKS = 1;

export interface Sight extends Omit<RawSight, "imageFile" | "wikiTitle" | "placeQid"> {
  slug: string;
  summary: string;
  description: string;
  wikipediaUrl: string;
  imageUrl: string | null;
  imageThumbUrl: string | null;
  imageCredit: string | null;
  imageLicense: string | null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const CACHE_DIR = ".cache/import";

/** GET JSON politely: cached on disk, paced, and backing off when Wikimedia says to (429). */
async function getJson<T>(url: string): Promise<T> {
  const file = `${CACHE_DIR}/${createHash("sha1").update(url).digest("hex")}.json`;
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    // not cached yet
  }
  for (let attempt = 1; ; attempt++) {
    await sleep(REQUEST_GAP_MS);
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, "Accept-Encoding": "gzip" } });
    if (res.ok) {
      const text = await res.text();
      await mkdir(CACHE_DIR, { recursive: true });
      await writeFile(file, text);
      return JSON.parse(text) as T;
    }
    if (attempt >= 8 || (res.status < 500 && res.status !== 429)) {
      throw new Error(`${res.status} ${url.slice(0, 200)}`);
    }
    const retryAfter = Number(res.headers.get("retry-after"));
    await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 5000 * attempt);
  }
}
const REQUEST_GAP_MS = 1000;

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

interface WikiPage {
  title: string;
  extract?: string;
  description?: string;
  missing?: string;
}

type Intro = { extract: string; description: string | null; title: string };

/**
 * Every Wikipedia page found in earlier runs' cached responses, by each name it was asked for
 * (its title, and the names that redirect or normalise to it). Lets a rerun fetch only new titles.
 */
async function cachedIntros(): Promise<Map<string, Intro>> {
  const known = new Map<string, Intro>();
  let files: string[] = [];
  try {
    files = await readdir(CACHE_DIR);
  } catch {
    return known;
  }
  for (const f of files) {
    const json = JSON.parse(await readFile(`${CACHE_DIR}/${f}`, "utf8")) as {
      query?: { pages?: WikiPage[]; redirects?: { from: string; to: string }[]; normalized?: { from: string; to: string }[] };
    };
    const pages = json.query?.pages;
    if (!pages?.some((p) => "extract" in p)) continue;
    for (const p of pages) {
      if (!p.extract) continue;
      const intro = { extract: p.extract, description: p.description ?? null, title: p.title };
      known.set(p.title, intro);
      // Walk aliases back to this page: a → b (normalised) → title (redirect).
      const aliases = [...(json.query?.normalized ?? []), ...(json.query?.redirects ?? [])];
      let names = [p.title];
      for (let hop = 0; hop < 3; hop++) {
        names = aliases.filter((a) => names.includes(a.to)).map((a) => a.from);
        for (const n of names) known.set(n, intro);
      }
    }
  }
  return known;
}

/** Intro text and short description for up to 20 English Wikipedia titles per request. */
async function wikipediaIntros(allTitles: string[]) {
  const out = await cachedIntros();
  const titles = allTitles.filter((t) => !out.has(t));
  console.log(`  ${allTitles.length - titles.length} already cached, fetching ${titles.length}`);
  const batches = chunk(titles, 20);
  for (const [i, batch] of batches.entries()) {
    const params = new URLSearchParams({
      action: "query",
      format: "json",
      formatversion: "2",
      prop: "extracts|description",
      exintro: "1",
      explaintext: "1",
      exlimit: "20",
      redirects: "1",
      titles: batch.join("|"),
    });
    const json = await getJson<{
      query: { pages: WikiPage[]; redirects?: { from: string; to: string }[]; normalized?: { from: string; to: string }[] };
    }>(`https://en.wikipedia.org/w/api.php?${params}`);

    // Map requested title → final title through normalization and redirects.
    const alias = new Map<string, string>();
    for (const n of json.query.normalized ?? []) alias.set(n.from, n.to);
    for (const r of json.query.redirects ?? []) alias.set(r.from, r.to);
    const byTitle = new Map(json.query.pages.map((p) => [p.title, p]));
    for (const requested of batch) {
      let t = requested;
      for (let hops = 0; alias.has(t) && hops < 3; hops++) t = alias.get(t)!;
      const page = byTitle.get(t);
      if (page?.extract) {
        out.set(requested, { extract: page.extract, description: page.description ?? null, title: page.title });
      }
    }
    if (i % 10 === 0) process.stdout.write(`  wikipedia ${i + 1}/${batches.length}\r`);
    await sleep(100);
  }
  console.log();
  return out;
}

interface CommonsPage {
  title: string;
  imageinfo?: {
    url: string;
    thumburl?: string;
    extmetadata?: Record<string, { value: string } | undefined>;
  }[];
}

const CENSORED_FILE = /conforme à la loi|freedom of panorama|\bFoP\b|censored|blurred/i;

/** Commons appends ?utm_source=… to file URLs; the images don't need it. */
const stripTracking = (url: string) => url.replace(/\?utm_[^#]*$/, "");

type ImageInfo = { url: string; thumb: string; credit: string | null; license: string | null };
type CommonsResponse = { query?: { pages?: CommonsPage[]; normalized?: { from: string; to: string }[] } };

/** File name (as asked for) → photo details, from one Commons API response. */
function readCommons(json: CommonsResponse, into: Map<string, ImageInfo>) {
  const alias = new Map((json.query?.normalized ?? []).map((n) => [n.to, n.from]));
  for (const page of json.query?.pages ?? []) {
    const info = page.imageinfo?.[0];
    if (!info) continue;
    // Copies with the artwork blanked out to respect copyright ("conforme à la loi danoise")
    // are worse than no photo.
    if (CENSORED_FILE.test(page.title)) continue;
    const meta = info.extmetadata ?? {};
    const value = {
      url: stripTracking(info.url),
      thumb: stripTracking(info.thumburl ?? info.url),
      credit: stripHtml(meta.Artist?.value) ?? stripHtml(meta.Credit?.value),
      license: stripHtml(meta.LicenseShortName?.value),
    };
    into.set(page.title.replace(/^File:/, ""), value);
    const requested = alias.get(page.title);
    if (requested) into.set(requested.replace(/^File:/, ""), value);
  }
}

/** Full URL, 1024px thumbnail, author and license for up to 50 Commons files per request. */
async function commonsInfo(allFiles: string[]) {
  const out = new Map<string, ImageInfo>();
  for (const f of await readdir(CACHE_DIR).catch(() => [] as string[])) {
    const json = JSON.parse(await readFile(`${CACHE_DIR}/${f}`, "utf8")) as CommonsResponse;
    if (json.query?.pages?.some((p) => p.imageinfo)) readCommons(json, out);
  }
  const files = allFiles.filter((f) => !out.has(f));
  console.log(`  ${allFiles.length - files.length} already cached, fetching ${files.length}`);
  const batches = chunk(files, 50);
  for (const [i, batch] of batches.entries()) {
    const params = new URLSearchParams({
      action: "query",
      format: "json",
      formatversion: "2",
      prop: "imageinfo",
      iiprop: "url|extmetadata",
      // One of Wikimedia's standard thumbnail widths, big enough for a full-width hero. Originals
      // can be huge (the Mona Lisa's is ~90 MB), too big for the image optimiser.
      iiurlwidth: "1280",
      iiextmetadatafilter: "Artist|LicenseShortName|Credit",
      titles: batch.map((f) => `File:${f}`).join("|"),
    });
    readCommons(await getJson<CommonsResponse>(`https://commons.wikimedia.org/w/api.php?${params}`), out);
    if (i % 5 === 0) process.stdout.write(`  commons ${i + 1}/${batches.length}\r`);
  }
  console.log();
  return out;
}

// Types that count as a town: the Eiffel Tower is in Paris, not "7th arrondissement of Paris".
const TOWN_TYPES = new Set([
  "Q515", // city
  "Q1549591", // big city
  "Q1637706", // city with millions of inhabitants
  "Q5119", // capital city
  "Q200250", // metropolis
  "Q3957", // town
  "Q484170", // commune of France
  "Q747074", // comune of Italy
  "Q2074737", // municipality of Spain
  "Q1093829", // city of the United States
  "Q15284", // municipality
  "Q532", // village
  "Q13217644", // municipality of Portugal: Sintra, not "Sintra (Santa Maria e São Miguel, …)", a parish
]);

type Place = { label: string | null; types: string[]; parent: string | null };

/**
 * Only real item ids. The query service stands in for "unknown value" statements with a
 * placeholder such as "2bab731e…", and one of those makes Wikidata reject the whole batch.
 */
function isQid(id: string): boolean {
  return /^Q\d+$/.test(id);
}

/** Label, types and parent ("located in", P131) of Wikidata items, 50 per request. */
async function places(ids: string[]): Promise<Map<string, Place>> {
  const out = new Map<string, Place>();
  for (const batch of chunk(ids.filter(isQid), 50)) {
    const params = new URLSearchParams({
      action: "wbgetentities",
      format: "json",
      ids: batch.join("|"),
      props: "labels|claims",
      languages: "en",
    });
    type Claim = { mainsnak: { datavalue?: { value?: { id?: string } } } };
    const json = await getJson<{
      entities: Record<string, { labels?: { en?: { value: string } }; claims?: Record<string, Claim[]> }>;
    }>(`https://www.wikidata.org/w/api.php?${params}`);
    for (const [id, e] of Object.entries(json.entities ?? {})) {
      const ids = (p: string) => (e.claims?.[p] ?? []).map((c) => c.mainsnak.datavalue?.value?.id).filter((x): x is string => !!x);
      out.set(id, { label: e.labels?.en?.value ?? null, types: ids("P31"), parent: ids("P131")[0] ?? null });
    }
  }
  return out;
}

/**
 * Types that count as a town: the list above, plus any type that is directly a kind of one.
 * Countries have their own: Lisbon is a "city of Portugal" and a "national capital".
 */
async function townTypes(types: Iterable<string>): Promise<Set<string>> {
  const out = new Set(TOWN_TYPES);
  const unknown = [...new Set(types)].filter((t) => !out.has(t));
  for (const [id, e] of await entities(unknown)) if (refs(e, "P279").some((t) => TOWN_TYPES.has(t))) out.add(id);
  return out;
}

/** For each place, the name of the first town at or above it, walking up at most 4 levels. */
async function resolveTowns(start: (string | null)[]): Promise<Map<string, string>> {
  const known = new Map<string, Place>();
  let towns = new Set(TOWN_TYPES);
  let frontier = [...new Set(start.filter((x): x is string => !!x))];
  for (let level = 0; level < 5 && frontier.length; level++) {
    for (const [id, p] of await places(frontier.filter((id) => !known.has(id)))) known.set(id, p);
    towns = await townTypes([...known.values()].flatMap((p) => p.types));
    frontier = [
      ...new Set(
        [...known.values()].filter((p) => !p.types.some((t) => towns.has(t)) && p.parent && !known.has(p.parent)).map((p) => p.parent!),
      ),
    ];
  }
  const names = new Map<string, string>();
  for (const id of new Set(start.filter((x): x is string => !!x))) {
    let cur: string | null = id;
    for (let i = 0; cur && i < 5; i++) {
      const p = known.get(cur);
      if (!p) break;
      if (p.types.some((t) => towns.has(t)) && p.label) {
        names.set(id, p.label);
        break;
      }
      cur = p.parent;
    }
  }
  console.log(`  ${names.size} of ${new Set(start.filter(Boolean)).size} places resolved to a town`);
  return names;
}

type Claim = { rank?: string; mainsnak: { datavalue?: { value?: unknown } } };
type Entity = { label: string | null; claims: Record<string, Claim[]> };

/** Labels and claims of Wikidata items, 50 per request. */
async function entities(ids: string[]): Promise<Map<string, Entity>> {
  const out = new Map<string, Entity>();
  for (const batch of chunk([...new Set(ids.filter(isQid))], 50)) {
    const params = new URLSearchParams({ action: "wbgetentities", format: "json", ids: batch.join("|"), props: "labels|claims", languages: "en" });
    const json = await getJson<{ entities: Record<string, { labels?: { en?: { value: string } }; claims?: Record<string, Claim[]> }> }>(
      `https://www.wikidata.org/w/api.php?${params}`,
    );
    for (const [id, e] of Object.entries(json.entities ?? {})) out.set(id, { label: e.labels?.en?.value ?? null, claims: e.claims ?? {} });
  }
  return out;
}

/** Item ids a property points to, preferred statements first, deprecated ones left out. */
function refs(e: Entity | undefined, prop: string): string[] {
  const claims = (e?.claims[prop] ?? []).filter((c) => c.rank !== "deprecated");
  claims.sort((a, b) => Number(b.rank === "preferred") - Number(a.rank === "preferred"));
  return claims.map((c) => (c.mainsnak.datavalue?.value as { id?: string } | undefined)?.id).filter((x): x is string => !!x);
}

function text(e: Entity | undefined, prop: string): string | null {
  const v = e?.claims[prop]?.[0]?.mainsnak.datavalue?.value;
  return typeof v === "string" ? v : null;
}

/**
 * Sights whose country has no ISO code get one from Wikidata's own statements: the item's
 * country, else the country of where it is or who owns it. "Netherlands" has no ISO code on
 * Wikidata (the Kingdom of the Netherlands has), so a country without one takes its parent's;
 * former states (Classical Athens, East Germany) are skipped. What's left takes the country of
 * the nearest sight within 25 km.
 */
async function resolveCountries(sights: Sight[]) {
  const missing = sights.filter((s) => !s.countryCode);
  if (!missing.length) return;
  const items = await entities(missing.map((s) => s.wikidataId));
  const holders = await entities(missing.flatMap((s) => [...refs(items.get(s.wikidataId), "P276"), ...refs(items.get(s.wikidataId), "P195")]));

  const countries = new Map<string, Entity>();
  const loadCountries = async (ids: string[]) => {
    const todo = ids.filter((id) => !countries.has(id));
    for (const [id, e] of await entities(todo)) countries.set(id, e);
  };
  const candidates = (s: Sight) => {
    const item = items.get(s.wikidataId);
    const own = refs(item, "P17");
    if (own.length) return own;
    return [...refs(item, "P276"), ...refs(item, "P195")].flatMap((h) => refs(holders.get(h), "P17"));
  };
  await loadCountries(missing.flatMap(candidates));
  // One more level for countries without a code (Netherlands → Kingdom of the Netherlands).
  await loadCountries([...countries.values()].filter((c) => !text(c, "P297")).flatMap((c) => refs(c, "P17")));

  const resolve = (id: string, depth = 0): { code: string; name: string } | null => {
    const c = countries.get(id);
    if (!c || c.claims.P576) return null;
    const code = text(c, "P297");
    if (code) return { code, name: countryName(c.label) ?? code };
    if (depth > 0) return null;
    for (const parent of refs(c, "P17")) {
      if (parent === id) continue;
      const found = resolve(parent, depth + 1);
      if (found) return { code: found.code, name: countryName(c.label) ?? found.name };
    }
    return null;
  };

  let fixed = 0;
  for (const s of missing) {
    for (const id of candidates(s)) {
      const found = resolve(id);
      if (found) {
        s.countryCode = found.code;
        s.country = found.name;
        fixed++;
        break;
      }
    }
  }
  const located = sights.filter((s) => s.countryCode && s.lat !== null && s.lng !== null);
  for (const s of sights) {
    if (s.countryCode || s.lat === null || s.lng === null) continue;
    let best: { s: Sight; km: number } | null = null;
    for (const o of located) {
      const km = haversineKm(s.lat, s.lng, o.lat!, o.lng!);
      if (km < 25 && (!best || km < best.km)) best = { s: o, km };
    }
    if (best) {
      s.countryCode = best.s.countryCode;
      s.country = best.s.country;
      fixed++;
    } else {
      s.country = null;
    }
  }
  // One name per country code, the most common one.
  const names = new Map<string, Map<string, number>>();
  for (const s of sights) {
    if (!s.countryCode || !s.country) continue;
    const m = names.get(s.countryCode) ?? new Map<string, number>();
    m.set(s.country, (m.get(s.country) ?? 0) + 1);
    names.set(s.countryCode, m);
  }
  for (const s of sights) {
    const m = s.countryCode ? names.get(s.countryCode) : undefined;
    if (m) s.country = [...m.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }
  console.log(`  country fixed for ${fixed} of ${missing.length}; ${sights.filter((s) => !s.countryCode).length} still without one`);
}

/** A sight with no town takes the town of the nearest sight within 3 km (same country). */
function fillMissingCities(sights: Sight[]) {
  const byCountry = new Map<string | null, Sight[]>();
  for (const s of sights) {
    if (!s.city || s.lat === null || s.lng === null) continue;
    const list = byCountry.get(s.countryCode) ?? [];
    list.push(s);
    byCountry.set(s.countryCode, list);
  }
  let filled = 0;
  for (const s of sights) {
    if (s.city || s.lat === null || s.lng === null) continue;
    let best: { city: string; km: number } | null = null;
    for (const o of byCountry.get(s.countryCode) ?? []) {
      // ~3 km is ~0.03° of latitude: skip the trigonometry for anything clearly further.
      if (Math.abs(o.lat! - s.lat) > 0.05) continue;
      const km = haversineKm(s.lat, s.lng, o.lat!, o.lng!);
      if (km < 3 && (!best || km < best.km)) best = { city: o.city!, km };
    }
    if (best) {
      s.city = best.city;
      filled++;
    }
  }
  console.log(`  filled in the town for ${filled} sights from their neighbours`);
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

async function main() {
  console.log("Querying Wikidata…");
  // One at a time: QLever budgets query time per client, and parallel queries just queue there.
  const unescoRows = await sparql(unescoQuery);
  // In bands: one query for everything would run past QLever's time limit.
  const famousRows = [
    ...(await sparql(famousLandmarksQuery(30))),
    ...(await sparql(famousLandmarksQuery(16, 29))),
    ...(await sparql(famousLandmarksQuery(LANDMARK_MIN_SITELINKS, 15))),
  ];
  const artRows = [
    ...(await sparql(artworksQuery(8))),
    ...(await sparql(artworksQuery(3, 7))),
    ...(await sparql(artworksQuery(ARTWORK_MIN_SITELINKS, 2))),
  ];
  console.log(`  ${unescoRows.length} UNESCO, ${famousRows.length} famous landmarks, ${artRows.length} artworks`);

  const seen = new Set<string>();
  const take = (s: RawSight | null) => {
    if (!s || seen.has(s.wikidataId)) return null;
    seen.add(s.wikidataId);
    return s;
  };

  // Every UNESCO site first, then the other landmarks.
  const landmarks: RawSight[] = [];
  for (const r of unescoRows) {
    const s = take(landmarkFromRow(r));
    if (s) landmarks.push({ ...s, unesco: true });
  }
  for (const r of famousRows) {
    const s = take(landmarkFromRow(r));
    if (s) landmarks.push(s);
  }
  // Artworks that are also landmarks (Statue of Liberty) stay landmarks.
  const artworks: RawSight[] = [];
  for (const r of artRows) {
    const s = take(artworkFromRow(r));
    if (s) artworks.push(s);
  }

  const all = [...landmarks, ...artworks];
  console.log(`Fetching Wikipedia intros for ${all.length} articles…`);
  const intros = await wikipediaIntros(all.map((s) => s.wikiTitle));

  console.log("Fetching Commons photo credits…");
  const files = [...new Set(all.map((s) => s.imageFile).filter((f): f is string => !!f))];
  const images = await commonsInfo(files);

  const slugs = new Set<string>();
  const uniqueSlug = (s: RawSight) => {
    const base = slugify(s.name) || s.wikidataId.toLowerCase();
    for (const candidate of [base, `${base}-${slugify(s.city ?? "")}`, `${base}-${s.wikidataId.toLowerCase()}`]) {
      if (candidate && !candidate.endsWith("-") && !slugs.has(candidate)) {
        slugs.add(candidate);
        return candidate;
      }
    }
    throw new Error(`no slug for ${s.wikidataId}`);
  };

  // Keep only entries with a real description.
  const keep = (list: RawSight[]) => list.filter((x) => (intros.get(x.wikiTitle)?.extract.length ?? 0) >= 120);
  console.log("Finding the town each sight is in…");
  const towns = await resolveTowns([...landmarks, ...artworks].map((x) => x.placeQid));
  const chosen = uniqueNames([...keep(landmarks), ...keep(artworks)]);

  const sights: Sight[] = chosen.map((s) => {
    const intro = intros.get(s.wikiTitle)!;
    const img = s.imageFile ? images.get(s.imageFile) : undefined;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { imageFile, wikiTitle, placeQid, ...rest } = s;
    return {
      ...rest,
      // No town found above it (the Taj Mahal is "in" the state of Uttar Pradesh): leave it
      // blank so a neighbour's town (Agra) fills it, and use the raw label only as a last resort.
      city: placeQid && !towns.has(placeQid) ? null : cityName((placeQid && towns.get(placeQid)) || s.city),
      slug: uniqueSlug(s),
      category: s.category ?? intro.description,
      summary: summarize(cleanExtract(intro.extract)),
      description: cleanExtract(intro.extract),
      wikipediaUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(intro.title.replace(/ /g, "_"))}`,
      imageUrl: img?.url ?? null,
      imageThumbUrl: img?.thumb ?? null,
      imageCredit: img?.credit ?? null,
      imageLicense: img?.license ?? null,
    };
  });
  console.log("Checking countries…");
  await resolveCountries(sights);
  fillMissingCities(sights);
  const rawCity = new Map(chosen.map((s) => [s.wikidataId, cityName(s.city)]));
  for (const s of sights) s.city ??= rawCity.get(s.wikidataId) ?? null;
  const missingPhotos = sights.filter((s) => !s.imageUrl).map((s) => s.name);
  if (missingPhotos.length) console.log(`  ${missingPhotos.length} without a free photo: ${missingPhotos.slice(0, 10).join(", ")}…`);
  await mkdir("data", { recursive: true });
  // Compressed: at ~50,000 sights the plain JSON is well over GitHub's 100 MB file limit.
  await writeFile("data/sights.json.gz", gzipSync(JSON.stringify(sights) + "\n", { level: 9 }));

  const count = (k: string) => sights.filter((s) => s.kind === k).length;
  console.log(
    `Wrote data/sights.json.gz: ${sights.length} sights (${count("landmark")} landmarks, ${count("artwork")} artworks; ` +
      `${sights.filter((s) => s.unesco).length} UNESCO, ${sights.filter((s) => s.imageUrl).length} with photos, ` +
      `${sights.filter((s) => s.lat !== null).length} on the map)`,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
