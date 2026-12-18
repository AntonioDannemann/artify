import { sql } from "drizzle-orm";
import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const sightKind = pgEnum("sight_kind", ["landmark", "artwork"]);

/** A landmark or an artwork. Seeded from data/sights.json.gz; new ones are added when users scan them. */
export const sights = pgTable(
  "sights",
  {
    id: serial("id").primaryKey(),
    wikidataId: text("wikidata_id").unique(),
    slug: text("slug").notNull().unique(),
    kind: sightKind("kind").notNull(),
    name: text("name").notNull(),
    category: text("category"),
    group: text("group").notNull(),
    summary: text("summary").notNull(),
    description: text("description").notNull(),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    city: text("city"),
    country: text("country"),
    countryCode: text("country_code"),
    year: integer("year"),
    creator: text("creator"),
    museum: text("museum"),
    medium: text("medium"),
    movement: text("movement"),
    website: text("website"),
    wikipediaUrl: text("wikipedia_url"),
    imageUrl: text("image_url"),
    imageThumbUrl: text("image_thumb_url"),
    imageCredit: text("image_credit"),
    imageLicense: text("image_license"),
    unesco: boolean("unesco").notNull().default(false),
    popularity: integer("popularity").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("sights_kind_popularity_idx").on(t.kind, t.popularity),
    index("sights_country_idx").on(t.countryCode),
    index("sights_geo_idx").on(t.lat, t.lng),
    // Fast case-insensitive search over name, city, country, artist and museum.
    index("sights_search_idx").using(
      "gin",
      sql`to_tsvector('simple', ${t.name} || ' ' || coalesce(${t.city}, '') || ' ' || coalesce(${t.country}, '') || ' ' || coalesce(${t.creator}, '') || ' ' || coalesce(${t.museum}, ''))`,
    ),
  ],
);

/** A person using Artify. Guests get a row too, so their scans survive signing up. */
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").unique(),
  name: text("name"),
  passwordHash: text("password_hash"),
  isGuest: boolean("is_guest").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One photo a user took and what Artify recognised in it. */
export const scans = pgTable(
  "scans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sightId: integer("sight_id")
      .notNull()
      .references(() => sights.id, { onDelete: "cascade" }),
    photoPath: text("photo_path").notNull(),
    confidence: real("confidence"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("scans_user_created_idx").on(t.userId, t.createdAt)],
);

export const favourites = pgTable(
  "favourites",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sightId: integer("sight_id")
      .notNull()
      .references(() => sights.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.sightId] })],
);

/** Badges a user has earned (definitions live in src/lib/achievements.ts). */
export const unlocks = pgTable(
  "unlocks",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    badge: text("badge").notNull(),
    level: smallint("level").notNull().default(1),
    seen: boolean("seen").notNull().default(false),
    unlockedAt: timestamp("unlocked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("unlocks_user_badge_level_idx").on(t.userId, t.badge, t.level)],
);

export type Sight = typeof sights.$inferSelect;
export type NewSight = typeof sights.$inferInsert;
export type User = typeof users.$inferSelect;
export type Scan = typeof scans.$inferSelect;
