<div align="center"><img src="public/icons/icon-192.png" height="96" alt=""></div>

# Artify

Point your phone at a landmark or an artwork and find out what it is, who made it and the story behind it. Every discovery goes into your collection and counts towards badges.

Artify started in 2023 as a Le Wagon bootcamp project (Rails 7 + Google Cloud Vision). This is a full rebuild.

## What's in it

- **Photo recognition for landmarks and artworks.** Photos are read by Claude, with the photo's GPS position (or your phone's) and the known sights around it as hints. Recognition works for paintings and statues in museums as well as buildings.
- **A curated database of ~3,000 sights**, built from Wikidata and Wikipedia:
  - the UNESCO World Heritage Sites that have coordinates, a photo and an English Wikipedia article,
  - the world's most famous landmarks (ranked by how many Wikipedia languages cover them),
  - the most famous paintings, sculptures and statues, with artist, date, medium, movement and the museum that holds them.

  Each sight has a Wikipedia description, a Commons photo with author and licence, coordinates, city and country. Anything a user scans that isn't in the database is added from Wikipedia automatically.
- **Browse and search** by name, city, country, artist or museum, with filters for type, category, country and UNESCO status.
- **World map** of every sight, clustered, with "near me".
- **Collection** of your own photos and saved places. Guests can start straight away; signing up keeps everything they found.
- **Badges** with levels: First Find, Explorer, Sightseer, Art Lover, Heritage Hunter, Traveller, Sprinter, Local Expert.
- Installable as an app on phones (PWA).

## Design

The city is the museum. The home screen is a map drawn like a floor plan: calm and pale, with buildings as ink dots and artworks as small squares in the colour of the wall they would hang on. Open a painting or a statue and the screen becomes a gallery room, its wall chosen the way museums choose them (`src/lib/wall.ts`):

| Wall | For |
|---|---|
| Renaissance blue `#1F2C48` | Paintings before 1600, as in the National Gallery's 2025 rehang |
| Rijks grey `#3E4A54` | 1600–1750, as at the Rijksmuseum |
| Salon crimson `#6A2329` | 1750–1860, the 19th-century gallery red |
| Grey-green `#4F5E4E` | 1860–1910 |
| Stone `#46423E` | Every sculpture |
| White cube `#EFEEEC` | After 1910 |

Buildings get no wall: the photo is the room. Every sight ends with the next one: which way, how many metres, and how many minutes on foot (straight-line distance plus 20%, at 80 metres a minute). The interface itself is ink, plaster and one brass accent, used only for scanning and for going next. Titles are set in Instrument Serif, everything else in Archivo, with distances in its narrow width. The design studies are in `docs/design/`.

## Stack

Next.js 16 (App Router, Server Actions, Cache Components), React 19, TypeScript, Tailwind CSS 4, PostgreSQL with Drizzle ORM, MapLibre with OpenFreeMap tiles (no map key needed), the Claude API for recognition, Vitest.

## Running it locally

You need Node 20+ and PostgreSQL.

```bash
npm install
cp .env.example .env          # then edit it, see below
createdb artify_dev
npm run db:setup              # creates tables and loads data/sights.json.gz
npm run dev
```

Open http://localhost:3000.

For production, run `npm run db:setup` against the production database **before** `npm run build`: the home page and the map data are prerendered at build time and then refreshed hourly.

Photos people scan are stored in `storage/uploads/` on the server's disk, so host it somewhere with a persistent disk (or a mounted volume).

### Photo recognition

Recognition uses the Claude API. On your own machine, sign in with the Anthropic CLI (`ant auth login`), or put an `ANTHROPIC_API_KEY` from the [Claude Console](https://console.anthropic.com/) in `.env`. On a server, use an API key. Without credentials the app still runs: a scan then matches the sight at the photo's location, if there is one within 300 m.

### Environment

| Variable | What it's for |
| --- | --- |
| `DATABASE_URL` | Postgres connection string |
| `SESSION_SECRET` | Signs login cookies. Generate one with `openssl rand -base64 32` |
| `ANTHROPIC_API_KEY` | Photo recognition (optional locally, see above) |

## The data

`data/sights.json.gz` is checked in, so setting up needs no network. To rebuild it from the live sources:

```bash
npm run data:import   # Wikidata via QLever, then Wikipedia and Commons. Under an hour the first time.
npm run db:seed       # loads it; safe to re-run, existing sights are updated
```

The import is polite to Wikimedia (paced requests, retries that honour `Retry-After`) and caches responses in `.cache/`, so a rerun only fetches what's missing. Tune the size with `LANDMARK_TARGET` and `ARTWORK_TARGET` in `scripts/import/run.ts`.

Descriptions come from Wikipedia (CC BY-SA 4.0), photos from Wikimedia Commons under their authors' licences, which the app shows with each photo, and facts from Wikidata (CC0).

## Scripts

| Command | |
| --- | --- |
| `npm run dev` | Development server |
| `npm test` | Unit and integration tests (uses the `artify_test` database, or `TEST_DATABASE_URL`) |
| `npm run typecheck` / `npm run lint` | Static checks |
| `npm run db:generate` | New migration after changing `src/db/schema.ts` |

## Credits

Original Artify by Louis Ramos, Rutger Schoone, Mariana Carlota and Antonio Dannemann.
