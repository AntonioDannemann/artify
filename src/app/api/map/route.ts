import { cacheLife } from "next/cache";
import { mapPoints } from "@/lib/queries";
import { wallFor } from "@/lib/wall";

async function geojson() {
  "use cache";
  cacheLife("hours");
  const points = await mapPoints();
  return {
    type: "FeatureCollection" as const,
    features: points.map((p) => ({
      type: "Feature" as const,
      // Rounded to about 1 m: the full doubles would double the size of the download.
      geometry: { type: "Point" as const, coordinates: [Math.round(p.lng! * 1e5) / 1e5, Math.round(p.lat! * 1e5) / 1e5] },
      // Short keys, as this is ~40,000 features: s slug, n name, p popularity, w the artwork's
      // wall colour key (drawn as its swatch). Buildings have no w.
      properties: { s: p.slug, n: p.name, p: p.popularity, ...(p.kind === "artwork" ? { w: wallFor(p)?.key } : {}) },
    })),
  };
}

export async function GET() {
  return Response.json(await geojson(), { headers: { "Cache-Control": "public, max-age=3600" } });
}
