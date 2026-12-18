// Loads data/sights.json.gz into the database. Safe to re-run: existing sights are updated in place,
// and sights no longer in the file are removed unless someone has scanned or saved them.
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { and, inArray, notInArray, sql } from "drizzle-orm";
import type { Sight as ImportedSight } from "./import/run";

const { db, schema } = await import("../src/db");

const data = JSON.parse(gunzipSync(await readFile("data/sights.json.gz")).toString("utf8")) as ImportedSight[];
const rows = data.map(({ ...s }) => s);

const ids = rows.map((r) => r.wikidataId);
const { sights, scans, favourites } = schema;
const removed = await db
  .delete(sights)
  .where(
    and(
      notInArray(sights.wikidataId, ids),
      sql`not exists (select 1 from ${scans} where ${scans.sightId} = ${sights.id})`,
      sql`not exists (select 1 from ${favourites} where ${favourites.sightId} = ${sights.id})`,
    ),
  )
  .returning({ id: sights.id });
if (removed.length) console.log(`Removed ${removed.length} sights no longer in the data.`);

// Slugs follow names, which can change between imports. Park changed ones on a temporary value
// so two sights can swap slugs without colliding.
const newSlug = new Map(rows.map((r) => [r.wikidataId, r.slug]));
const existing = await db.select({ id: sights.id, wikidataId: sights.wikidataId, slug: sights.slug }).from(sights).where(inArray(sights.wikidataId, ids));
const moved = existing.filter((e) => e.wikidataId && newSlug.get(e.wikidataId) !== e.slug);
for (const e of moved) await db.update(sights).set({ slug: `moving-${e.id}` }).where(sql`${sights.id} = ${e.id}`);

for (let i = 0; i < rows.length; i += 500) {
  await db
    .insert(schema.sights)
    .values(rows.slice(i, i + 500))
    .onConflictDoUpdate({
      target: schema.sights.wikidataId,
      set: Object.fromEntries(
        Object.keys(rows[0])
          .filter((k) => k !== "wikidataId")
          .map((k) => {
            const column = schema.sights[k as keyof typeof schema.sights.$inferInsert] as { name: string };
            return [k, sql.raw(`excluded."${column.name}"`)];
          }),
      ),
    });
}

const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(schema.sights);
console.log(`Seeded ${rows.length} sights (${count} in database).`);
process.exit(0);
