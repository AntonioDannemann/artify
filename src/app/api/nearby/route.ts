import { NextResponse, type NextRequest } from "next/server";
import { nearbySights } from "@/lib/queries";

export async function GET(req: NextRequest) {
  const lat = Number(req.nextUrl.searchParams.get("lat"));
  const lng = Number(req.nextUrl.searchParams.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return NextResponse.json({ error: "lat and lng are required" }, { status: 400 });
  }
  const radius = Math.min(200, Math.max(1, Number(req.nextUrl.searchParams.get("radius")) || 30));
  const sights = await nearbySights(lat, lng, { radiusKm: radius, limit: 12 });
  return NextResponse.json({ sights });
}
