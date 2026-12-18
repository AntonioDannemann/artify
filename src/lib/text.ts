/** First sentences of a text, up to roughly `max` characters, for cards and previews. */
export function summarize(text: string, max = 280): string {
  const sentences = text.replace(/\s+/g, " ").match(/[^.!?]+[.!?]+(\s|$)/g) ?? [text];
  let out = "";
  for (const s of sentences) {
    if (out && (out + s).length > max) break;
    out += s;
  }
  return out.trim() || text.slice(0, max);
}

/** Splits a Wikipedia extract into readable paragraphs. */
export function paragraphs(text: string): string[] {
  return text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** "1889", "c. 500 BC" */
export function formatYear(year: number | null | undefined): string | null {
  if (year == null) return null;
  if (year < 0) return `${-year} BC`;
  // "Ancient city, 200" reads like a typo; "AD 200" doesn't.
  return year < 1000 ? `AD ${year}` : String(year);
}

export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

// Pronunciation guides and foreign-language glosses: IPA, respellings, "French: …", "listen".
const GLOSS = /[;/[\]ˈˌəɪʊʃʒθðŋɛɔæɑʁːɲʎ]|\blisten\b|\bpronounced\b|\blit\.|:/;

/**
 * Wikipedia intros open with parentheses that read badly on a label:
 * "The Eiffel Tower ( EYE-fəl; French: Tour Eiffel [tuʁ ɛfɛl] ) is…". Removes those from the
 * first paragraph; ordinary asides such as dates "(1503–1519)" stay.
 */
export function cleanExtract(text: string): string {
  const [first, ...rest] = text.trim().split(/\n+/);
  let out = first;
  for (let previous = ""; previous !== out; ) {
    previous = out;
    out = out.replace(/\s*\(([^()]*)\)/g, (match, inner: string) => (GLOSS.test(inner) || !inner.trim() ? "" : match));
  }
  out = out.replace(/\s{2,}/g, " ").replace(/\s+([,.;])/g, "$1");
  return [out, ...rest].join("\n");
}

/** Average walking pace, with a little extra for streets that don't run straight. */
const METRES_PER_MINUTE = 80;
const DETOUR = 1.2;

/** Walking minutes for a straight-line distance, or null when it's too far to walk. */
export function walkMinutes(km: number): number | null {
  if (km > 3) return null;
  return Math.max(1, Math.round((km * 1000 * DETOUR) / METRES_PER_MINUTE));
}

/** The distance as a big number and its unit: { value: "350", unit: "metres" } or { value: "1.1", unit: "km" }. */
export function distanceParts(km: number): { value: string; unit: string } {
  if (km < 1) {
    const m = km < 0.1 ? Math.max(10, Math.round((km * 1000) / 10) * 10) : Math.round((km * 1000) / 50) * 50;
    if (m < 1000) return { value: String(m), unit: "metres" };
  }
  return { value: km < 10 ? km.toFixed(1) : String(Math.round(km)), unit: "km" };
}

/** Compass bearing in degrees from the first point to the second, 0 = north. */
export function bearing(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = Math.PI / 180;
  const y = Math.sin((lng2 - lng1) * r) * Math.cos(lat2 * r);
  const x = Math.cos(lat1 * r) * Math.sin(lat2 * r) - Math.sin(lat1 * r) * Math.cos(lat2 * r) * Math.cos((lng2 - lng1) * r);
  return ((Math.atan2(y, x) / r) + 360) % 360;
}

const DIRECTIONS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

export function compass(degrees: number): string {
  return DIRECTIONS[Math.round(degrees / 45) % 8];
}

/** Straight-line distance in km, for the browser (the server uses SQL). */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lng2 - lng1) * r) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}
