/**
 * The wall an artwork hangs on, chosen the way museums choose them: by period and by medium.
 *
 * - Renaissance blue: the National Gallery, London, rehung its Renaissance rooms on dark blue (2025).
 * - Rijks grey: the Rijksmuseum replaced white walls with a deep blue-grey for its golden-age rooms.
 * - Salon crimson: the 19th-century gallery red, the classic foil for gilt-framed paintings.
 * - Grey-green: the older gallery neutral, soft enough for Impressionist colour.
 * - Stone: sculpture wants a wall darker than marble but muted (V&A Raphael Court).
 * - White cube: modern art was made for white walls.
 *
 * A wall darker than the picture makes the picture look lighter and more saturated, which is why
 * every wall but the last is deep.
 */
export type WallKey = "renaissance" | "golden" | "romantic" | "salon" | "stone" | "modern";

export interface Wall {
  key: WallKey;
  name: string;
  colour: string;
  /** Light walls take dark text. */
  light: boolean;
  frame: "gilt" | "dark" | "none";
}

export const WALLS: Record<WallKey, Omit<Wall, "key" | "frame">> = {
  renaissance: { name: "Renaissance blue", colour: "#1f2c48", light: false },
  golden: { name: "Rijks grey", colour: "#3e4a54", light: false },
  romantic: { name: "Salon crimson", colour: "#6a2329", light: false },
  salon: { name: "Grey-green", colour: "#4f5e4e", light: false },
  stone: { name: "Stone", colour: "#46423e", light: false },
  modern: { name: "White cube", colour: "#efeeec", light: true },
};

const SCULPTURE = /\b(sculpture|statue|bust|kouros|kore|relief|figurine|daibutsu|colossus|monument|memorial|fountain|carving|stele)s?\b/i;
const PAINTING = /\b(painting|fresco|mural|tondo|triptych|diptych|polyptych|altarpiece|reredos|drawing|print|icon|mosaic)\b/i;
const SOLID = /\b(marble|bronze|limestone|granite|sandstone|stone|alabaster|terracotta|steel|concrete|iron)\b/i;

type Work = { kind: "landmark" | "artwork"; category?: string | null; medium?: string | null; year?: number | null };

/** The wall for an artwork, or null for a landmark: buildings are outdoors and get no wall. */
export function wallFor(s: Work): Wall | null {
  if (s.kind !== "artwork") return null;
  const category = s.category ?? "";
  if (SCULPTURE.test(category) || (!PAINTING.test(category) && SOLID.test(s.medium ?? ""))) {
    return { key: "stone", ...WALLS.stone, frame: "none" };
  }
  const key = periodWall(s.year);
  const frame = key === "modern" ? "none" : key === "salon" ? "dark" : "gilt";
  return { key, ...WALLS[key], frame };
}

function periodWall(year: number | null | undefined): Exclude<WallKey, "stone"> {
  // Undated works are mostly old: grey suits any period.
  if (year == null) return "golden";
  if (year < 1600) return "renaissance";
  if (year < 1750) return "golden";
  if (year < 1860) return "romantic";
  if (year < 1910) return "salon";
  return "modern";
}

/** A one-line note under the label saying why the wall has this colour. */
export function wallReason(wall: Wall, year: number | null | undefined): string {
  switch (wall.key) {
    case "stone":
      return "Stone, as for every sculpture";
    case "renaissance":
      return "Renaissance blue, for a work made before 1600";
    case "golden":
      return year == null ? "Rijks grey, the neutral for an undated work" : "Rijks grey, for the age of Rembrandt and Vermeer";
    case "romantic":
      return "Salon crimson, the 19th-century gallery red";
    case "salon":
      return "Grey-green, the gallery neutral of the Impressionists";
    case "modern":
      return "White, as modern art was made to be shown";
  }
}
