"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, MapLayerMouseEvent } from "maplibre-gl";
import { useEffect, useRef } from "react";
import { WALLS, type WallKey } from "@/lib/wall";

const STYLE = "https://tiles.openfreemap.org/styles/positron";
const INK = "#1b2430";
const BRASS = "#c09a45";
const PLAN = "#ecedea";
// Browsers keep /api/map for an hour; bump this when its format changes so nobody gets an old copy.
const MAP_DATA = "/api/map?v=2";

export type Filter = "all" | "landmark" | "artwork";
export type Point = { lat: number; lng: number };
export type MapSight = { slug: string; name: string; kind: "landmark" | "artwork"; w: WallKey | null; lat: number; lng: number };

/** A small rounded square in a wall colour, the map mark for an artwork. */
function swatch(colour: string, light: boolean): ImageData {
  const scale = 2;
  const size = 18 * scale;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.roundRect(1, 1, size - 2, size - 2, 5 * scale);
  ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.roundRect(2.5 * scale, 2.5 * scale, size - 5 * scale, size - 5 * scale, 3 * scale);
  ctx.fill();
  if (light) {
    ctx.strokeStyle = "#9a9d98";
    ctx.lineWidth = scale;
    ctx.stroke();
  }
  return ctx.getImageData(0, 0, size, size);
}

/** Tone the base map down to the plan's pale palette, so only the sights carry colour. */
function quieten(m: maplibregl.Map) {
  for (const layer of m.getStyle().layers ?? []) {
    try {
      if (layer.type === "background") m.setPaintProperty(layer.id, "background-color", PLAN);
      else if (layer.type === "fill" && /water/.test(layer.id)) m.setPaintProperty(layer.id, "fill-color", "#cdd8dc");
      else if (layer.type === "fill" && /park|landuse|wood|grass/.test(layer.id)) m.setPaintProperty(layer.id, "fill-color", "#e1e4dd");
    } catch {
      // A style update can rename layers; an unstyled layer only looks a little brighter.
    }
  }
}

const empty: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

/**
 * The plan: every sight on a calm map. Buildings are ink dots; artworks are swatches in the
 * colour of the wall they hang on. Shows where you are and a dashed line to the closest sight.
 */
export function PlanMap({
  filter,
  me,
  target,
  focus,
  onSelect,
}: {
  filter: Filter;
  me: Point | null;
  target: Point | null;
  /** Bottom padding to keep fitted points clear of the sheet, in pixels. */
  focus: { bottom: number; left: number } | null;
  onSelect: (s: MapSight) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const data = useRef<GeoJSON.FeatureCollection | null>(null);
  const meMarker = useRef<maplibregl.Marker | null>(null);
  const ready = useRef<Promise<void> | null>(null);
  const select = useRef(onSelect);
  useEffect(() => {
    select.current = onSelect;
  });

  useEffect(() => {
    if (!container.current) return;
    // Bundlers rename MapLibre's worker file; serve the copy made by `npm install` instead.
    maplibregl.setWorkerUrl(new URL("/vendor/maplibre-gl-worker.mjs", window.location.origin).href);
    const m = new maplibregl.Map({ container: container.current, style: STYLE, center: [10, 35], zoom: 1.6, attributionControl: { compact: true } });
    map.current = m;
    // Phones pinch to zoom, and the buttons would sit under the search box.
    if (window.matchMedia("(min-width: 768px)").matches) m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    ready.current = new Promise((resolve) => {
      m.on("load", async () => {
        quieten(m);
        for (const [key, wall] of Object.entries(WALLS)) m.addImage(`w-${key}`, swatch(wall.colour, wall.light), { pixelRatio: 2 });

        m.addSource("sights", { type: "geojson", data: empty, cluster: true, clusterRadius: 42, clusterMaxZoom: 13 });
        m.addSource("route", { type: "geojson", data: empty });
        m.addSource("target", { type: "geojson", data: empty });

        m.addLayer({
          id: "route",
          type: "line",
          source: "route",
          layout: { "line-cap": "round" },
          paint: { "line-color": BRASS, "line-width": 3, "line-dasharray": [0.1, 2] },
        });
        m.addLayer({
          id: "clusters",
          type: "circle",
          source: "sights",
          filter: ["has", "point_count"],
          paint: {
            "circle-color": INK,
            "circle-opacity": 0.86,
            "circle-stroke-color": "#ffffff",
            "circle-stroke-width": 2,
            "circle-radius": ["step", ["get", "point_count"], 13, 10, 17, 100, 22, 1000, 28],
          },
        });
        m.addLayer({
          id: "cluster-count",
          type: "symbol",
          source: "sights",
          filter: ["has", "point_count"],
          layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 12, "text-font": ["Noto Sans Bold"] },
          paint: { "text-color": "#efebe5" },
        });
        m.addLayer({
          id: "landmarks",
          type: "circle",
          source: "sights",
          filter: ["all", ["!", ["has", "point_count"]], ["!", ["has", "w"]]],
          paint: {
            "circle-color": INK,
            "circle-radius": ["interpolate", ["linear"], ["get", "p"], 0, 5, 150, 8],
            "circle-stroke-color": "#ffffff",
            "circle-stroke-width": 2,
          },
        });
        m.addLayer({
          id: "artworks",
          type: "symbol",
          source: "sights",
          filter: ["all", ["!", ["has", "point_count"]], ["has", "w"]],
          layout: {
            "icon-image": ["concat", "w-", ["get", "w"]],
            "icon-allow-overlap": true,
            "icon-size": ["interpolate", ["linear"], ["zoom"], 4, 0.75, 14, 1.1],
          },
        });
        m.addLayer({
          id: "target",
          type: "circle",
          source: "target",
          paint: { "circle-radius": 17, "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": BRASS, "circle-stroke-width": 3.5 },
        });

        m.on("click", "clusters", async (e: MapLayerMouseEvent) => {
          const feature = e.features?.[0];
          if (!feature) return;
          const zoom = await (m.getSource("sights") as GeoJSONSource).getClusterExpansionZoom(feature.properties.cluster_id);
          m.easeTo({ center: (feature.geometry as GeoJSON.Point).coordinates as [number, number], zoom });
        });
        for (const layer of ["landmarks", "artworks"]) {
          m.on("click", layer, (e: MapLayerMouseEvent) => {
            const f = e.features?.[0];
            if (!f) return;
            const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates;
            const p = f.properties as { s: string; n: string; w?: WallKey };
            select.current({ slug: p.s, name: p.n, kind: p.w ? "artwork" : "landmark", w: p.w ?? null, lat, lng });
          });
        }
        for (const layer of ["clusters", "landmarks", "artworks"]) {
          m.on("mouseenter", layer, () => (m.getCanvas().style.cursor = "pointer"));
          m.on("mouseleave", layer, () => (m.getCanvas().style.cursor = ""));
        }

        const res = await fetch(MAP_DATA);
        data.current = (await res.json()) as GeoJSON.FeatureCollection;
        resolve();
      });
    });
    return () => m.remove();
  }, []);

  // Show only the chosen kind; clusters are recounted from what's shown.
  useEffect(() => {
    void ready.current?.then(() => {
      const all = data.current;
      if (!all || !map.current) return;
      const source = map.current.getSource("sights") as GeoJSONSource;
      source.setData(filter === "all" ? all : { ...all, features: all.features.filter((f) => (f.properties?.w ? "artwork" : "landmark") === filter) });
    });
  }, [filter]);

  // You, the closest sight, and the line between.
  useEffect(() => {
    void ready.current?.then(() => {
      const m = map.current;
      if (!m) return;
      if (me) {
        if (!meMarker.current) {
          const dot = document.createElement("div");
          dot.className = "h-4 w-4 rounded-full bg-[#2f6fe4] shadow-[0_0_0_7px_rgb(47_111_228/0.2),0_0_0_2px_#fff]";
          dot.setAttribute("aria-label", "You are here");
          meMarker.current = new maplibregl.Marker({ element: dot }).setLngLat([me.lng, me.lat]).addTo(m);
        } else meMarker.current.setLngLat([me.lng, me.lat]);
      }
      const point = (p: Point): GeoJSON.Feature => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [p.lng, p.lat] } });
      (m.getSource("target") as GeoJSONSource).setData(target ? { type: "FeatureCollection", features: [point(target)] } : empty);
      (m.getSource("route") as GeoJSONSource).setData(
        me && target
          ? { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[me.lng, me.lat], [target.lng, target.lat]] } }] }
          : empty,
      );
      if (focus && (me || target)) {
        const pts = [me, target].filter(Boolean) as Point[];
        const bounds = new maplibregl.LngLatBounds();
        for (const p of pts) bounds.extend([p.lng, p.lat]);
        m.fitBounds(bounds, { padding: { top: 140, right: 50, bottom: focus.bottom + 40, left: focus.left + 50 }, maxZoom: 16, duration: 900 });
      }
    });
  }, [me, target, focus]);

  return <div ref={container} className="h-full w-full" />;
}
