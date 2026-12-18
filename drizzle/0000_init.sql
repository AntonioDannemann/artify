CREATE TYPE "public"."sight_kind" AS ENUM('landmark', 'artwork');--> statement-breakpoint
CREATE TABLE "favourites" (
	"user_id" uuid NOT NULL,
	"sight_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "favourites_user_id_sight_id_pk" PRIMARY KEY("user_id","sight_id")
);
--> statement-breakpoint
CREATE TABLE "scans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"sight_id" integer NOT NULL,
	"photo_path" text NOT NULL,
	"confidence" real,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sights" (
	"id" serial PRIMARY KEY NOT NULL,
	"wikidata_id" text,
	"slug" text NOT NULL,
	"kind" "sight_kind" NOT NULL,
	"name" text NOT NULL,
	"category" text,
	"group" text NOT NULL,
	"summary" text NOT NULL,
	"description" text NOT NULL,
	"lat" double precision,
	"lng" double precision,
	"city" text,
	"country" text,
	"country_code" text,
	"year" integer,
	"creator" text,
	"museum" text,
	"medium" text,
	"movement" text,
	"website" text,
	"wikipedia_url" text,
	"image_url" text,
	"image_thumb_url" text,
	"image_credit" text,
	"image_license" text,
	"unesco" boolean DEFAULT false NOT NULL,
	"popularity" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sights_wikidata_id_unique" UNIQUE("wikidata_id"),
	CONSTRAINT "sights_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "unlocks" (
	"user_id" uuid NOT NULL,
	"badge" text NOT NULL,
	"level" smallint DEFAULT 1 NOT NULL,
	"seen" boolean DEFAULT false NOT NULL,
	"unlocked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text,
	"name" text,
	"password_hash" text,
	"is_guest" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "favourites" ADD CONSTRAINT "favourites_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favourites" ADD CONSTRAINT "favourites_sight_id_sights_id_fk" FOREIGN KEY ("sight_id") REFERENCES "public"."sights"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scans" ADD CONSTRAINT "scans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scans" ADD CONSTRAINT "scans_sight_id_sights_id_fk" FOREIGN KEY ("sight_id") REFERENCES "public"."sights"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unlocks" ADD CONSTRAINT "unlocks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scans_user_created_idx" ON "scans" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "sights_kind_popularity_idx" ON "sights" USING btree ("kind","popularity");--> statement-breakpoint
CREATE INDEX "sights_country_idx" ON "sights" USING btree ("country_code");--> statement-breakpoint
CREATE INDEX "sights_geo_idx" ON "sights" USING btree ("lat","lng");--> statement-breakpoint
CREATE INDEX "sights_search_idx" ON "sights" USING gin (to_tsvector('simple', "name" || ' ' || coalesce("city", '') || ' ' || coalesce("country", '') || ' ' || coalesce("creator", '') || ' ' || coalesce("museum", '')));--> statement-breakpoint
CREATE UNIQUE INDEX "unlocks_user_badge_level_idx" ON "unlocks" USING btree ("user_id","badge","level");