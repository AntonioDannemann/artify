import type { Metadata } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NextStop, pickNext } from "@/components/next-stop";
import { Outdoors, Room, SightBody } from "@/components/sight-details";
import { wallFor } from "@/lib/wall";
import { FavouriteButton } from "@/components/favourite-button";
import { isFavourite, nearbySights, sightBySlug } from "@/lib/queries";
import { currentUser } from "@/lib/session";

async function load(slug: string) {
  "use cache";
  cacheLife("days");
  cacheTag(`sight:${slug}`);
  const sight = await sightBySlug(slug);
  if (!sight) return null;
  const nearby = sight.lat != null && sight.lng != null ? await nearbySights(sight.lat, sight.lng, { radiusKm: 5, limit: 7, excludeId: sight.id }) : [];
  return { sight, nearby };
}

export async function generateMetadata({ params }: PageProps<"/sights/[slug]">): Promise<Metadata> {
  const data = await load((await params).slug);
  if (!data) return { title: "Not found" };
  return {
    title: data.sight.name,
    description: data.sight.summary,
    openGraph: { images: data.sight.imageThumbUrl ? [data.sight.imageThumbUrl] : [] },
  };
}

export default function SightPage({ params }: PageProps<"/sights/[slug]">) {
  return (
    <Suspense fallback={<div className="mx-auto h-[60vh] max-w-6xl animate-pulse px-4" />}>
      <Sight params={params} />
    </Suspense>
  );
}

async function Sight({ params }: { params: PageProps<"/sights/[slug]">["params"] }) {
  const data = await load((await params).slug);
  if (!data) notFound();
  const { sight, nearby } = data;
  const wall = wallFor(sight);
  const next = pickNext(sight, nearby);
  const save = (
    <Suspense>
      <SaveButton sightId={sight.id} />
    </Suspense>
  );
  return (
    <div>
      {wall ? <Room sight={sight} wall={wall} actions={save} /> : <Outdoors sight={sight} actions={save} />}
      <div className="mx-auto max-w-6xl px-4 pt-10 sm:px-6">
        <SightBody sight={sight} favourite={null} nearby={nearby} />
      </div>
      {next && <NextStop here={sight} next={next} />}
    </div>
  );
}

async function SaveButton({ sightId }: { sightId: number }) {
  const user = await currentUser();
  return <FavouriteButton sightId={sightId} initial={user ? await isFavourite(user.id, sightId) : false} compact />;
}
