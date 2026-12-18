// Wikidata queries, run against the QLever endpoint (same data as query.wikidata.org,
// but fast enough to rank hundreds of thousands of items by popularity).

import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";

export const USER_AGENT = "ArtifyDataImporter/1.0 (open-source educational project)";
const ENDPOINT = "https://qlever.dev/api/wikidata";

const PREFIXES = `
PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX p: <http://www.wikidata.org/prop/>
PREFIX ps: <http://www.wikidata.org/prop/statement/>
PREFIX pq: <http://www.wikidata.org/prop/qualifier/>
PREFIX wikibase: <http://wikiba.se/ontology#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX schema: <http://schema.org/>
PREFIX geof: <http://www.opengis.net/def/function/geosparql/>
`;

export type Row = Record<string, string | undefined>;

const CACHE_DIR = ".cache/sparql";

/**
 * Run a query. Results are cached on disk for a day: QLever gives each client a query-time
 * budget per hour, and re-running the importer while tuning shouldn't spend it.
 */
export async function sparql(query: string): Promise<Row[]> {
  const file = `${CACHE_DIR}/${createHash("sha1").update(query).digest("hex")}.json`;
  try {
    if (Date.now() - (await stat(file)).mtimeMs < 24 * 3600_000) return JSON.parse(await readFile(file, "utf8"));
  } catch {
    // not cached
  }
  const url = `${ENDPOINT}?${new URLSearchParams({ query: PREFIXES + query })}`;
  let throttled = 0;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/sparql-results+json" },
    });
    if (res.ok) {
      const json = (await res.json()) as {
        results: { bindings: Record<string, { value: string }>[] };
      };
      const rows = json.results.bindings.map((b) =>
        Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])),
      );
      await mkdir(CACHE_DIR, { recursive: true });
      await writeFile(file, JSON.stringify(rows));
      return rows;
    }
    const body = await res.text();
    // On a used-up budget QLever says how long to wait ("Please retry in 1010s"). Waiting for it
    // isn't a failure, so it doesn't count as an attempt.
    const wait = Number(body.match(/retry in (\d+)s/)?.[1]);
    if (res.status === 429 && wait > 0 && wait < 3600) {
      console.log(`  QLever query budget used up; waiting ${Math.ceil(wait / 60)} min…`);
      await new Promise((r) => setTimeout(r, (wait + 5) * 1000));
      attempt--;
    } else if (res.status === 429 && throttled < 8) {
      // The web server in front of QLever also rate-limits, with a bare page and no wait time.
      // Back off for longer each time: 2, 4, 8, then 15 minutes.
      const minutes = Math.min(15, 2 ** ++throttled);
      console.log(`  QLever is rate-limiting requests; waiting ${minutes} min…`);
      await new Promise((r) => setTimeout(r, minutes * 60_000));
      attempt--;
    } else if (attempt >= 4) {
      throw new Error(`SPARQL ${res.status}: ${body.slice(0, 500)}`);
    } else {
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

// English label of ?x bound into ?xLabel.
const label = (x: string) =>
  `OPTIONAL { ?${x} rdfs:label ?${x}Label . FILTER(LANG(?${x}Label) = "en") }`;

const enwiki = (x: string) => `
  ?article schema:about ?${x} ;
           schema:isPartOf <https://en.wikipedia.org/> ;
           schema:name ?wiki .`;

// Fields shared by landmark queries. GROUP BY ?item collapses multi-valued properties.
const landmarkSelect = `
SELECT ?item (SAMPLE(?itemLabel) AS ?name) (SAMPLE(?coord) AS ?coordinates) (SAMPLE(?img) AS ?image)
       (MAX(?sl) AS ?sitelinks) (SAMPLE(?wiki) AS ?wikiTitle) (SAMPLE(?countryLabel) AS ?country)
       (SAMPLE(?iso) AS ?countryCode) (SAMPLE(?placeLabel) AS ?city) (SAMPLE(?place) AS ?placeItem)
       (GROUP_CONCAT(DISTINCT ?typeLabel; SEPARATOR="|") AS ?categories) (SAMPLE(?site) AS ?website) (MIN(?inception) AS ?inceptionDate) (SAMPLE(?architectLabel) AS ?creator)
       (SAMPLE(?unesco) AS ?isUnesco)`;

const landmarkFields = `
  ?item wdt:P625 ?coord ; wdt:P18 ?img ; wikibase:sitelinks ?sl .
  ${enwiki("item")}
  ${label("item")}
  OPTIONAL { ?item wdt:P17 ?countryItem . ${label("countryItem").replace(/countryItemLabel/g, "countryLabel")}
             OPTIONAL { ?countryItem wdt:P297 ?iso }
             FILTER NOT EXISTS { ?countryItem wdt:P576 ?dissolved } }
  OPTIONAL { ?item wdt:P131 ?place . ${label("place")} }
  OPTIONAL { ?item wdt:P31 ?type . ${label("type")} }
  OPTIONAL { ?item wdt:P856 ?site }
  OPTIONAL { ?item wdt:P571 ?inception }
  OPTIONAL { ?item wdt:P84 ?architect . ${label("architect")} }
  OPTIONAL { ?item wdt:P1435 wd:Q9259 . BIND(true AS ?unesco) }`;

/** Every UNESCO World Heritage Site that has coordinates, a photo and an English article. */
export const unescoQuery = `
${landmarkSelect}
WHERE {
  ?item wdt:P1435 wd:Q9259 .
  ${landmarkFields}
}
GROUP BY ?item
ORDER BY DESC(?sitelinks)`;

// Types of place people come to see: buildings and structures (any subclass), monuments,
// archaeological sites and squares. Mountains, lakes and other nature are left to the UNESCO list:
// Artify is about what people made.
const LANDMARK_ROOTS = [
  "Q811979", // architectural structure
  "Q4989906", // monument
  "Q839954", // archaeological site
  "Q174782", // town square
  "Q2319498", // landmark (e.g. the Atomium)
];

// Matched against an item's *direct* types only: subclass chains in Wikidata are too tangled
// (the Eiffel Tower is, via several hops, a "facility" and a "business").
const EXCLUDED_TYPES = [
  "Q6256", // country
  "Q3624078", // sovereign state
  "Q515", // city
  "Q1549591", // big city
  "Q5119", // capital city
  "Q1637706", // city with millions of inhabitants
  "Q486972", // human settlement
  "Q1248784", // airport
  "Q644371", // international airport
  "Q928830", // metro station
  "Q55488", // railway station
  "Q18543139", // central station
  "Q3918", // university
  "Q902104", // private university
  "Q875538", // public university
  "Q34442", // road
  "Q44782", // port
  "Q40357", // prison
  "Q159719", // power station
  "Q4830453", // business
  "Q43229", // organization
  "Q165", // sea
  "Q11446", // ship
  "Q852190", // shipwreck
  "Q16917", // hospital
  "Q3914", // school
  "Q9842", // primary school
  "Q159334", // secondary school
  "Q1195942", // fire station
  "Q44377", // tunnel
  "Q11755880", // residential building
  "Q1021645", // office building
  "Q22808404", // station
  "Q2175765", // tram stop
  "Q4663385", // former railway station
  "Q1311958", // railway tunnel
  "Q12323", // dam
  "Q1497364", // building complex (often just an address)
  "Q1802963", // mansion house (mostly private)
];

/** Landmarks with between minSitelinks and maxSitelinks Wikipedia language editions. */
export const famousLandmarksQuery = (minSitelinks: number, maxSitelinks = 100000) => `
${landmarkSelect}
WHERE {
  { SELECT DISTINCT ?item WHERE {
    VALUES ?root { ${LANDMARK_ROOTS.map((q) => `wd:${q}`).join(" ")} }
    ?item wdt:P31/wdt:P279* ?root .
  } }
  ?item wikibase:sitelinks ?minSl . FILTER(?minSl >= ${minSitelinks} && ?minSl <= ${maxSitelinks})
  # Not places-as-territories or infrastructure people don't visit to look at.
  FILTER NOT EXISTS {
    VALUES ?bad { ${EXCLUDED_TYPES.map((q) => `wd:${q}`).join(" ")} }
    ?item wdt:P31 ?bad .
  }
  ${landmarkFields}
}
GROUP BY ?item
ORDER BY DESC(?sitelinks)`;

// Matched against an item's direct types. Wikidata's "visual artwork" subclass tree is too
// tangled to use (it reaches city gates, manuscripts and song contests).
const ARTWORK_TYPES = [
  "Q3305213", // painting
  "Q134194", // fresco painting
  "Q22669139", // fresco
  "Q99516640", // wall painting
  "Q219423", // mural
  "Q19573550", // painted ceiling
  "Q16905550", // cycle of frescoes
  "Q1278452", // polyptych
  "Q79218", // triptych
  "Q18573970", // group of paintings
  "Q15727816", // painting series (Monet's Water Lilies, Van Gogh's Sunflowers)
  "Q93184", // drawing
  "Q11060274", // print
  "Q28913685", // woodblock print (The Great Wave)
  "Q18218093", // etching print
  "Q184296", // tapestry
  "Q133067", // mosaic
  "Q860861", // sculpture
  "Q179700", // statue
  "Q1779653", // colossal statue
  "Q241045", // bust
  "Q245117", // relief sculpture
  "Q2293362", // group of sculptures
  "Q19479037", // sculpture series
  "Q28890616", // group of casts (The Thinker)
];

const MUSEUM_TYPES = [
  "Q33506", // museum
  "Q207694", // art museum
  "Q2668072", // national museum
  "Q1007870", // art gallery
  "Q17431399", // national museum (alternative class)
  "Q3329412", // archaeological museum
];

const NOT_PHYSICAL = [
  "Q11424", // film
  "Q202866", // animated film
  "Q5398426", // television series
  "Q581714", // animated series
  "Q7889", // video game
  "Q1004", // comics
  "Q7725634", // literary work
];

/** Works this famous are included even without a free photo (e.g. Dalí, still under copyright). */
const FAMOUS_WITHOUT_PHOTO = 40;

/** The most famous artworks, with artist, date and the museum that holds them. */
export const artworksQuery = (minSitelinks: number, maxSitelinks = 100000) => `
SELECT ?item (SAMPLE(?itemLabel) AS ?name) (SAMPLE(?img) AS ?image) (MAX(?sl) AS ?sitelinks)
       (SAMPLE(?wiki) AS ?wikiTitle) (GROUP_CONCAT(DISTINCT ?typeLabel; SEPARATOR="|") AS ?categories)
       (SAMPLE(?creatorLabel) AS ?creator)
       (MIN(?inception) AS ?inceptionDate) (SAMPLE(?ownCoord) AS ?ownCoordinates)
       (MIN(CONCAT(?venuePriority, STR(?museumRank), "|", COALESCE(?museumLabel, ""), "|", STR(?museumCoord), "|",
                   COALESCE(?placeLabel, ""), "|", COALESCE(?countryLabel, ""), "|", COALESCE(?iso, ""), "|",
                   COALESCE(STR(?place), ""))) AS ?venue)
       (SAMPLE(?materialLabel) AS ?medium)
       (SAMPLE(?movLabel) AS ?movement)
WHERE {
  VALUES ?artType { ${ARTWORK_TYPES.map((q) => `wd:${q}`).join(" ")} }
  ?item wdt:P31 ?artType .
  ?item wikibase:sitelinks ?sl .
  FILTER(?sl >= ${minSitelinks} && ?sl <= ${maxSitelinks})
  OPTIONAL { ?item wdt:P18 ?img }
  FILTER(BOUND(?img) || ?sl >= ${FAMOUS_WITHOUT_PHOTO})
  ${enwiki("item")}
  ${label("item")}
  OPTIONAL { ?item wdt:P31 ?type . ${label("type")} }
  OPTIONAL { ?item wdt:P170 ?creatorItem . ${label("creatorItem").replace(/creatorItemLabel/g, "creatorLabel")} }
  OPTIONAL { ?item wdt:P571 ?inception }
  OPTIONAL { ?item wdt:P186 ?material . ${label("material")} }
  OPTIONAL { ?item wdt:P135 ?mov . ${label("mov")} }
  # Where it is. ?venue (above) packs one venue per work into a string and keeps the best:
  # 0. a museum that is both its location and its owner (Primavera: the Uffizi, not the
  #    Palazzo Medici Riccardi where it once hung), 1. a location that is a museum (The Night
  #    Watch hangs in the Rijksmuseum, though the Amsterdam Museum owns it), 2. the owning
  #    collection, 3. any other location (David's include the Piazza della Signoria, where it
  #    stood until 1873). Countries are never a venue (Monet's Water Lilies are "in France").
  #    Locations with an end date are past ones and are skipped: Primavera left the Palazzo
  #    Medici Riccardi for the Uffizi in 1919.
  OPTIONAL {
    { ?item wdt:P195 ?museum BIND("2" AS ?venuePriority) }
    UNION
    { ?item p:P276 ?locatedAt . ?locatedAt ps:P276 ?museum .
      FILTER NOT EXISTS { ?locatedAt pq:P582 ?until }
      FILTER NOT EXISTS { ?locatedAt wikibase:rank wikibase:DeprecatedRank }
      OPTIONAL { VALUES ?museumType { ${MUSEUM_TYPES.map((q) => `wd:${q}`).join(" ")} } ?museum wdt:P31 ?museumType }
      OPTIONAL { ?item wdt:P195 ?owner . FILTER(?owner = ?museum) }
      BIND(IF(BOUND(?museumType), IF(BOUND(?owner), "0", "1"), "3") AS ?venuePriority) }
    FILTER NOT EXISTS { ?museum wdt:P297 ?museumIsCountry }
    ?museum wdt:P625 ?museumCoord .
    # Ties go to the better-known venue: a fixed-width rank that sorts the most-linked first.
    OPTIONAL { ?museum wikibase:sitelinks ?museumLinks }
    BIND(19999 - COALESCE(?museumLinks, 0) AS ?museumRank)
    ${label("museum")}
    OPTIONAL { ?museum wdt:P131 ?place . ${label("place")} }
    OPTIONAL { ?museum wdt:P17 ?countryItem . ${label("countryItem").replace(/countryItemLabel/g, "countryLabel")}
               OPTIONAL { ?countryItem wdt:P297 ?iso }
             FILTER NOT EXISTS { ?countryItem wdt:P576 ?dissolved } }
  }
  OPTIONAL { ?item wdt:P625 ?ownCoord }
  BIND(COALESCE(?ownCoord, ?museumCoord) AS ?coord)
  # Only works you can go and stand in front of. This also drops films and TV series, which
  # Wikidata files under "visual artwork" too.
  FILTER(BOUND(?coord))
  FILTER NOT EXISTS {
    VALUES ?media { ${NOT_PHYSICAL.map((q) => `wd:${q}`).join(" ")} }
    ?item wdt:P31 ?media .
  }
}
GROUP BY ?item
ORDER BY DESC(?sitelinks)`;
