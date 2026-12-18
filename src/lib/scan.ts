import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq, ilike, or, sql } from "drizzle-orm";
import exif from "exif-reader";
import sharp, { type Metadata } from "sharp";
import { db, schema } from "@/db";
import type { Sight } from "@/db/schema";
import { awardBadges, nearbySights } from "./queries";
import { identifyPhoto, recognitionAvailable, type Identification } from "./recognize";
import { sightFromWikipedia, wikipediaUrl } from "./wikipedia";

export const UPLOAD_DIR = path.join(process.cwd(), "storage", "uploads");
const MAX_BYTES = 25 * 1024 * 1024;

export type ScanResult =
  | { ok: true; scanId: string }
  | { ok: false; error: string; guess?: string };

/** EXIF GPS → decimal degrees, if the photo has it. */
export function gpsFromExif(buffer: Buffer | undefined): { lat: number; lng: number } | null {
  if (!buffer) return null;
  try {
    const gps = exif(buffer).GPSInfo;
    if (!gps?.GPSLatitude || !gps.GPSLongitude) return null;
    const toDeg = ([d, m, s]: number[]) => d + (m ?? 0) / 60 + (s ?? 0) / 3600;
    const lat = toDeg(gps.GPSLatitude) * (gps.GPSLatitudeRef === "S" ? -1 : 1);
    const lng = toDeg(gps.GPSLongitude) * (gps.GPSLongitudeRef === "W" ? -1 : 1);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null;
    return { lat, lng };
  } catch {
    return null;
  }
}

/** Normalise any phone photo (HEIC excluded) into an upright JPEG Claude and browsers both like. */
async function preparePhoto(file: File) {
  if (file.size > MAX_BYTES) throw new UserError("That photo is larger than 25 MB. Try a smaller one.");
  const input = Buffer.from(await file.arrayBuffer());
  let meta: Metadata;
  try {
    meta = await sharp(input).metadata();
  } catch {
    throw new UserError("That file isn't a photo we can read. Try a JPEG, PNG or WebP image.");
  }
  const jpeg = await sharp(input)
    .rotate() // apply EXIF orientation
    .resize(1568, 1568, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
  return { jpeg, gps: gpsFromExif(meta.exif) };
}

class UserError extends Error {}

/** Find an identified thing in our database, trying the most reliable keys first. */
async function matchSight(id: Identification, near: { id: number; name: string }[]): Promise<Sight | null> {
  const titles = [id.wikipediaTitle, id.name].filter((t): t is string => !!t);
  if (titles.length) {
    const urls = titles.map((t) => wikipediaUrl(t).toLowerCase());
    const [byUrl] = await db
      .select()
      .from(schema.sights)
      .where(sql`lower(${schema.sights.wikipediaUrl}) in (${sql.join(urls.map((u) => sql`${u}`), sql`, `)})`)
      .limit(1);
    if (byUrl) return byUrl;

    const [byName] = await db
      .select()
      .from(schema.sights)
      .where(or(...titles.map((t) => ilike(schema.sights.name, t.replace(/[%_\\]/g, "\\$&")))))
      .orderBy(sql`${schema.sights.popularity} desc`)
      .limit(1);
    if (byName) return byName;
  }
  // Loose match against what's nearby ("Notre Dame" vs "Notre-Dame de Paris").
  const simple = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");
  const wanted = simple(id.name ?? "");
  const close = near.find((n) => wanted.length > 3 && (simple(n.name).includes(wanted) || wanted.includes(simple(n.name))));
  if (close) {
    const [s] = await db.select().from(schema.sights).where(eq(schema.sights.id, close.id)).limit(1);
    return s ?? null;
  }
  return null;
}

/** Add a sight we didn't know yet, from its Wikipedia article. */
async function createSight(id: Identification): Promise<Sight | null> {
  const title = id.wikipediaTitle ?? id.name;
  if (!title || !id.kind) return null;
  const data = await sightFromWikipedia(title, {
    kind: id.kind,
    city: id.city,
    country: id.country,
    creator: id.creator,
  }).catch(() => null);
  if (!data) return null;

  const { slugBase, ...values } = data;
  if (values.wikidataId) {
    const [existing] = await db.select().from(schema.sights).where(eq(schema.sights.wikidataId, values.wikidataId)).limit(1);
    if (existing) return existing;
  }
  for (const slug of [slugBase, `${slugBase}-${randomUUID().slice(0, 6)}`]) {
    const [created] = await db
      .insert(schema.sights)
      .values({ ...values, slug })
      .onConflictDoNothing()
      .returning();
    if (created) return created;
  }
  return null;
}

/**
 * The whole scan: photo in, scan id out. `position` is the device location, used when the
 * photo itself has no GPS data.
 */
export async function scanPhoto(
  file: File,
  userId: string,
  position: { lat: number; lng: number } | null,
): Promise<ScanResult> {
  try {
    const { jpeg, gps } = await preparePhoto(file);
    const where = gps ?? position;
    const near = where ? await nearbySights(where.lat, where.lng, { radiusKm: 2, limit: 15 }) : [];

    let sight: Sight | null = null;
    let confidence: number | null = null;

    if (recognitionAvailable()) {
      const id = await identifyPhoto(jpeg, {
        lat: where?.lat,
        lng: where?.lng,
        nearby: near.map((n) => ({ name: n.name, kind: n.kind, distanceKm: n.distanceKm })),
      });
      if (!id || id.confidence < 0.35) {
        return {
          ok: false,
          error: "We couldn't recognise a landmark or artwork in this photo.",
          guess: id?.name ?? undefined,
        };
      }
      confidence = id.confidence;
      sight = (await matchSight(id, near)) ?? (await createSight(id));
      if (!sight) {
        return { ok: false, error: `This looks like ${id.name}, but we couldn't find details about it yet.` };
      }
    } else if (near[0] && near[0].distanceKm <= 0.3) {
      // No recognition configured: fall back to the sight right where the photo was taken.
      const [s] = await db.select().from(schema.sights).where(eq(schema.sights.id, near[0].id)).limit(1);
      sight = s ?? null;
      confidence = 0.3;
    }

    if (!sight) {
      return {
        ok: false,
        error: recognitionAvailable()
          ? "We couldn't recognise a landmark or artwork in this photo."
          : "Photo recognition isn't set up on this server, and there's no known sight where this photo was taken.",
      };
    }

    const scanId = randomUUID();
    await mkdir(UPLOAD_DIR, { recursive: true });
    await writeFile(path.join(UPLOAD_DIR, `${scanId}.jpg`), jpeg);
    await db.insert(schema.scans).values({ id: scanId, userId, sightId: sight.id, photoPath: `${scanId}.jpg`, confidence });
    await awardBadges(userId);
    return { ok: true, scanId };
  } catch (err) {
    if (err instanceof UserError) return { ok: false, error: err.message };
    console.error("scan failed", err);
    return { ok: false, error: "Something went wrong while reading your photo. Please try again." };
  }
}
