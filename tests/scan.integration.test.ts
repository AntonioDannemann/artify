import { rm } from "node:fs/promises";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db, schema } from "@/db";
import type { Identification } from "@/lib/recognize";

const identify = vi.fn<(jpeg: Buffer, hints: unknown) => Promise<Identification | null>>();
const available = vi.fn(() => true);
vi.mock("@/lib/recognize", () => ({ identifyPhoto: identify, recognitionAvailable: available }));
vi.mock("@/lib/wikipedia", async (orig) => ({
  ...(await orig<typeof import("@/lib/wikipedia")>()),
  sightFromWikipedia: vi.fn(async () => null),
}));

const { scanPhoto, UPLOAD_DIR } = await import("@/lib/scan");
const { nearbySights, searchSights, userStats, userUnlocks } = await import("@/lib/queries");

const base = { summary: "s", description: "d", popularity: 10 };
const SIGHTS = [
  { ...base, slug: "eiffel-tower", wikidataId: "Q243", kind: "landmark" as const, name: "Eiffel Tower", group: "tower", lat: 48.8582, lng: 2.2945, city: "Paris", country: "France", countryCode: "FR", wikipediaUrl: "https://en.wikipedia.org/wiki/Eiffel_Tower", popularity: 180 },
  { ...base, slug: "louvre", wikidataId: "Q19675", kind: "landmark" as const, name: "Louvre", group: "museum", lat: 48.8606, lng: 2.3376, city: "Paris", country: "France", countryCode: "FR", unesco: true },
  { ...base, slug: "mona-lisa", wikidataId: "Q12418", kind: "artwork" as const, name: "Mona Lisa", group: "painting", lat: 48.8606, lng: 2.3376, city: "Paris", country: "France", countryCode: "FR", creator: "Leonardo da Vinci", museum: "Louvre", wikipediaUrl: "https://en.wikipedia.org/wiki/Mona_Lisa" },
  { ...base, slug: "colosseum", wikidataId: "Q10285", kind: "landmark" as const, name: "Colosseum", group: "ancient", lat: 41.8902, lng: 12.4922, city: "Rome", country: "Italy", countryCode: "IT", unesco: true },
];

let photo: File;
let userId: string;
const scanIds: string[] = [];

function idFor(name: string, extra: Partial<Identification> = {}): Identification {
  return { found: true, kind: "landmark", name, wikipediaTitle: name, confidence: 0.95, city: null, country: null, creator: null, reason: "", ...extra };
}

beforeAll(async () => {
  await db.execute(sql`truncate sights, users, scans, favourites, unlocks restart identity cascade`);
  await db.insert(schema.sights).values(SIGHTS);
  const jpeg = await sharp({ create: { width: 64, height: 48, channels: 3, background: "#888" } }).jpeg().toBuffer();
  photo = new File([new Uint8Array(jpeg)], "photo.jpg", { type: "image/jpeg" });
});

beforeEach(async () => {
  identify.mockReset();
  available.mockReturnValue(true);
  [{ id: userId }] = await db.insert(schema.users).values({ isGuest: true }).returning({ id: schema.users.id });
});

afterAll(async () => {
  await Promise.all(scanIds.map((id) => rm(path.join(UPLOAD_DIR, `${id}.jpg`), { force: true })));
});

async function scan(position: { lat: number; lng: number } | null = null) {
  const result = await scanPhoto(photo, userId, position);
  if (result.ok) scanIds.push(result.scanId);
  return result;
}

describe("search", () => {
  it("finds by name, city, artist and museum, best match first", async () => {
    expect((await searchSights({ q: "eiffel" })).rows.map((r) => r.slug)).toEqual(["eiffel-tower"]);
    expect((await searchSights({ q: "leonardo" })).rows.map((r) => r.slug)).toEqual(["mona-lisa"]);
    expect((await searchSights({ q: "louvre" })).rows[0].slug).toBe("louvre");
    expect((await searchSights({ q: "paris" })).total).toBe(3);
  });
  it("filters by kind, country and UNESCO", async () => {
    expect((await searchSights({ kind: "artwork" })).total).toBe(1);
    expect((await searchSights({ country: "IT" })).rows.map((r) => r.slug)).toEqual(["colosseum"]);
    expect((await searchSights({ unesco: true })).total).toBe(2);
  });
  it("treats LIKE wildcards in queries literally", async () => {
    expect((await searchSights({ q: "%" })).total).toBe(0);
  });
});

describe("nearby", () => {
  it("orders by distance and respects the radius", async () => {
    const near = await nearbySights(48.8584, 2.2945, { radiusKm: 10 });
    expect(near[0].slug).toBe("eiffel-tower");
    expect(near.map((n) => n.slug)).not.toContain("colosseum");
    expect(near[0].distanceKm).toBeLessThan(0.1);
  });
});

describe("scanning", () => {
  it("matches a recognised landmark by its Wikipedia article and records the scan", async () => {
    identify.mockResolvedValue(idFor("Eiffel Tower"));
    const result = await scan();
    expect(result.ok).toBe(true);
    const [row] = await db.select().from(schema.scans).where(eq(schema.scans.userId, userId));
    expect(row.sightId).toBe(1);
    expect(row.confidence).toBeCloseTo(0.95);
  });

  it("matches by name when the article title differs", async () => {
    identify.mockResolvedValue(idFor("Colosseum", { wikipediaTitle: "Flavian Amphitheatre" }));
    expect((await scan()).ok).toBe(true);
  });

  it("passes nearby sights to recognition as hints", async () => {
    identify.mockResolvedValue(idFor("Mona Lisa", { kind: "artwork" }));
    await scan({ lat: 48.8606, lng: 2.3376 });
    const hints = identify.mock.calls[0][1] as { nearby: { name: string }[] };
    expect(hints.nearby.map((n) => n.name)).toEqual(expect.arrayContaining(["Mona Lisa", "Louvre"]));
  });

  it("reports low-confidence or unrecognised photos without saving anything", async () => {
    identify.mockResolvedValue(idFor("Some Church", { confidence: 0.2 }));
    expect(await scan()).toMatchObject({ ok: false, guess: "Some Church" });
    identify.mockResolvedValue(null);
    expect((await scan()).ok).toBe(false);
    expect(await db.select().from(schema.scans).where(eq(schema.scans.userId, userId))).toHaveLength(0);
  });

  it("explains when a recognised sight can't be found anywhere", async () => {
    identify.mockResolvedValue(idFor("Unknown Folly"));
    const result = await scan();
    expect(result).toMatchObject({ ok: false });
    expect(!result.ok && result.error).toContain("Unknown Folly");
  });

  it("falls back to the sight at the photo's location when recognition is off", async () => {
    available.mockReturnValue(false);
    expect((await scan({ lat: 48.85825, lng: 2.29448 })).ok).toBe(true);
    expect((await scan({ lat: 45, lng: 5 })).ok).toBe(false);
    expect(identify).not.toHaveBeenCalled();
  });

  it("rejects files that aren't images", async () => {
    const text = new File(["hello"], "notes.txt", { type: "text/plain" });
    const result = await scanPhoto(text, userId, null);
    expect(result).toMatchObject({ ok: false });
  });

  it("counts each sight once and awards badges", async () => {
    identify.mockResolvedValue(idFor("Eiffel Tower"));
    await scan();
    await scan();
    identify.mockResolvedValue(idFor("Mona Lisa", { kind: "artwork" }));
    await scan();
    identify.mockResolvedValue(idFor("Colosseum"));
    await scan();

    const stats = await userStats(userId);
    expect(stats).toMatchObject({ sights: 3, landmarks: 2, artworks: 1, unesco: 1, countries: 2, bestDay: 3 });
    expect(stats.topCity).toEqual({ name: "Paris", count: 2 });
    const unlocked = (await userUnlocks(userId)).map((u) => `${u.badge}:${u.level}`);
    expect(unlocked).toEqual(expect.arrayContaining(["first-find:1"]));
    expect(unlocked).not.toContain("explorer:1");
  });
});
