import "server-only";
import { and, asc, desc, eq, ilike, isNotNull, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Sight } from "@/db/schema";
import { bestDay, earnedLevels, type Stats } from "./achievements";

const { sights, scans, favourites, unlocks } = schema;

/** Great-circle distance in km from (lat, lng) to each sight, as SQL. */
export function distanceKm(lat: number, lng: number): SQL<number> {
  return sql<number>`6371 * 2 * asin(sqrt(
    power(sin(radians(${sights.lat} - ${lat}) / 2), 2) +
    cos(radians(${lat})) * cos(radians(${sights.lat})) * power(sin(radians(${sights.lng} - ${lng}) / 2), 2)
  ))`;
}

export type SightCard = Pick<
  Sight,
  "id" | "slug" | "kind" | "name" | "category" | "group" | "summary" | "city" | "country" | "countryCode" | "imageThumbUrl" | "creator" | "museum" | "year" | "unesco" | "medium"
>;

const cardColumns = {
  id: sights.id,
  slug: sights.slug,
  kind: sights.kind,
  name: sights.name,
  category: sights.category,
  group: sights.group,
  summary: sights.summary,
  city: sights.city,
  country: sights.country,
  countryCode: sights.countryCode,
  imageThumbUrl: sights.imageThumbUrl,
  creator: sights.creator,
  museum: sights.museum,
  year: sights.year,
  unesco: sights.unesco,
  medium: sights.medium,
};

export async function sightBySlug(slug: string) {
  const [s] = await db.select().from(sights).where(eq(sights.slug, slug)).limit(1);
  return s ?? null;
}

export async function nearbySights(lat: number, lng: number, opts: { radiusKm?: number; limit?: number; excludeId?: number } = {}) {
  const { radiusKm = 25, limit = 12, excludeId } = opts;
  const d = distanceKm(lat, lng);
  // Cheap bounding box first so Postgres can use the geo index, then the exact distance.
  const dLat = radiusKm / 111;
  const dLng = radiusKm / (111 * Math.max(0.1, Math.cos((lat * Math.PI) / 180)));
  return db
    .select({ ...cardColumns, lat: sights.lat, lng: sights.lng, distanceKm: d })
    .from(sights)
    .where(
      and(
        isNotNull(sights.lat),
        sql`${sights.lat} between ${lat - dLat} and ${lat + dLat}`,
        sql`${sights.lng} between ${lng - dLng} and ${lng + dLng}`,
        sql`${d} <= ${radiusKm}`,
        excludeId ? sql`${sights.id} <> ${excludeId}` : undefined,
      ),
    )
    .orderBy(asc(d))
    .limit(limit);
}

export interface SearchParams {
  q?: string;
  kind?: "landmark" | "artwork";
  group?: string;
  country?: string;
  unesco?: boolean;
  page?: number;
}

export const PAGE_SIZE = 24;

export async function searchSights(p: SearchParams) {
  const filters: (SQL | undefined)[] = [];
  const q = p.q?.trim();
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
    filters.push(
      or(
        ilike(sights.name, like),
        ilike(sights.city, like),
        ilike(sights.country, like),
        ilike(sights.creator, like),
        ilike(sights.museum, like),
        ilike(sights.category, like),
      ),
    );
  }
  if (p.kind) filters.push(eq(sights.kind, p.kind));
  if (p.group) filters.push(eq(sights.group, p.group));
  if (p.country) filters.push(eq(sights.countryCode, p.country));
  if (p.unesco) filters.push(eq(sights.unesco, true));
  const where = and(...filters);

  // Exact and prefix name matches first, then by fame.
  const order: SQL[] = q
    ? [sql`case when lower(${sights.name}) = lower(${q}) then 0 when ${sights.name} ilike ${q + "%"} then 1 else 2 end`]
    : [];
  const page = Math.max(1, p.page ?? 1);
  const [rows, [{ total }]] = await Promise.all([
    db
      .select(cardColumns)
      .from(sights)
      .where(where)
      .orderBy(...order, desc(sights.popularity), asc(sights.name))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ total: sql<number>`count(*)::int` }).from(sights).where(where),
  ]);
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

/** Countries that have sights, for the filter menu. */
export async function countries() {
  return db
    .select({ code: sights.countryCode, name: sql<string>`min(${sights.country})`, count: sql<number>`count(*)::int` })
    .from(sights)
    .where(isNotNull(sights.countryCode))
    .groupBy(sights.countryCode)
    .orderBy(asc(sql`min(${sights.country})`));
}

/** Compact points for the map: every sight with coordinates. */
export async function mapPoints() {
  return db
    .select({
      slug: sights.slug,
      name: sights.name,
      kind: sights.kind,
      lat: sights.lat,
      lng: sights.lng,
      popularity: sights.popularity,
      category: sights.category,
      medium: sights.medium,
      year: sights.year,
    })
    .from(sights)
    .where(isNotNull(sights.lat));
}

// Places too big or too general to stand in front of and photograph: the daily pick skips them.
const NOT_A_SIGHT = String.raw`\m(mountain|lake|city|town|national park|island|archipelago|volcano|landform|hill|reef|cave|region|prefecture|canal|tell|port|spa|avenue|square|emporium|cordon|lost|comune|river|sea|desert|forest|landscape|airport|university|school|stadium|arena|business|street|district|cosmodrome)\M`;

/**
 * The same famous, photographed sight for everyone each day, alternating between an artwork
 * and a building or monument. Popularity alone would pick mountains, lakes and capital cities.
 */
export async function featuredSight(date = new Date()) {
  const day = Math.floor(date.getTime() / 86_400_000);
  const kind = day % 2 === 0 ? "artwork" : "landmark";
  const pool = await db
    .select(cardColumns)
    .from(sights)
    .where(
      and(
        eq(sights.kind, kind),
        isNotNull(sights.imageThumbUrl),
        sql`coalesce(${sights.category}, '') !~* ${NOT_A_SIGHT}`,
      ),
    )
    .orderBy(desc(sights.popularity), asc(sights.id))
    .limit(kind === "artwork" ? 120 : 200);
  if (pool.length === 0) return null;
  // Multiply by a prime so consecutive days jump around the list.
  return pool[(Math.floor(day / 2) * 7919) % pool.length];
}

export async function popularSights(kind: "landmark" | "artwork", limit = 10) {
  return db
    .select(cardColumns)
    .from(sights)
    // Mountains and whole cities are popular on Wikipedia but aren't sights you stand in front of.
    .where(and(eq(sights.kind, kind), isNotNull(sights.imageThumbUrl), sql`coalesce(${sights.category}, '') !~* ${NOT_A_SIGHT}`))
    .orderBy(desc(sights.popularity))
    .limit(limit);
}

export async function catalogueCounts() {
  const [row] = await db
    .select({
      landmarks: sql<number>`count(*) filter (where ${sights.kind} = 'landmark')::int`,
      artworks: sql<number>`count(*) filter (where ${sights.kind} = 'artwork')::int`,
      unesco: sql<number>`count(*) filter (where ${sights.unesco})::int`,
      countries: sql<number>`count(distinct ${sights.countryCode})::int`,
    })
    .from(sights);
  return row;
}

// ── A user's collection ─────────────────────────────────────────────────────

export async function userScans(userId: string, q?: string) {
  const like = q?.trim() ? `%${q.trim().replace(/[%_\\]/g, "\\$&")}%` : null;
  return db
    .select({ scanId: scans.id, photoPath: scans.photoPath, scannedAt: scans.createdAt, sight: cardColumns })
    .from(scans)
    .innerJoin(sights, eq(scans.sightId, sights.id))
    .where(
      and(
        eq(scans.userId, userId),
        like ? or(ilike(sights.name, like), ilike(sights.city, like), ilike(sights.country, like), ilike(sights.creator, like)) : undefined,
      ),
    )
    .orderBy(desc(scans.createdAt));
}

export async function scanById(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db
    .select({ scan: scans, sight: sights })
    .from(scans)
    .innerJoin(sights, eq(scans.sightId, sights.id))
    .where(eq(scans.id, id))
    .limit(1);
  return row ?? null;
}

export async function userFavourites(userId: string) {
  return db
    .select(cardColumns)
    .from(favourites)
    .innerJoin(sights, eq(favourites.sightId, sights.id))
    .where(eq(favourites.userId, userId))
    .orderBy(desc(favourites.createdAt));
}

export async function isFavourite(userId: string, sightId: number) {
  const [row] = await db
    .select({ id: favourites.sightId })
    .from(favourites)
    .where(and(eq(favourites.userId, userId), eq(favourites.sightId, sightId)))
    .limit(1);
  return Boolean(row);
}

export async function userStats(userId: string): Promise<Stats> {
  const rows = await db
    .select({
      sightId: scans.sightId,
      createdAt: scans.createdAt,
      kind: sights.kind,
      unesco: sights.unesco,
      country: sights.countryCode,
      city: sights.city,
    })
    .from(scans)
    .innerJoin(sights, eq(scans.sightId, sights.id))
    .where(eq(scans.userId, userId));

  // Count each sight once, at its first discovery.
  const first = new Map<number, (typeof rows)[number]>();
  for (const r of rows) {
    const seen = first.get(r.sightId);
    if (!seen || r.createdAt < seen.createdAt) first.set(r.sightId, r);
  }
  const unique = [...first.values()];
  const cityCounts = new Map<string, number>();
  for (const r of unique) if (r.city) cityCounts.set(r.city, (cityCounts.get(r.city) ?? 0) + 1);
  const top = [...cityCounts.entries()].sort((a, b) => b[1] - a[1])[0];

  return {
    sights: unique.length,
    landmarks: unique.filter((r) => r.kind === "landmark").length,
    artworks: unique.filter((r) => r.kind === "artwork").length,
    unesco: unique.filter((r) => r.unesco).length,
    countries: new Set(unique.map((r) => r.country).filter(Boolean)).size,
    bestDay: bestDay(unique.map((r) => r.createdAt)),
    topCity: top ? { name: top[0], count: top[1] } : null,
  };
}

/** Record any newly earned badge levels; returns the ones that are new. */
export async function awardBadges(userId: string) {
  const earned = earnedLevels(await userStats(userId));
  if (earned.length === 0) return [];
  return db
    .insert(unlocks)
    .values(earned.map((e) => ({ userId, ...e })))
    .onConflictDoNothing()
    .returning({ badge: unlocks.badge, level: unlocks.level });
}

export async function userUnlocks(userId: string) {
  return db.select().from(unlocks).where(eq(unlocks.userId, userId)).orderBy(desc(unlocks.unlockedAt));
}

/** Badges earned but not shown yet; marks them as shown. */
export async function takeUnseenUnlocks(userId: string) {
  return db
    .update(unlocks)
    .set({ seen: true })
    .where(and(eq(unlocks.userId, userId), eq(unlocks.seen, false)))
    .returning({ badge: unlocks.badge, level: unlocks.level });
}
