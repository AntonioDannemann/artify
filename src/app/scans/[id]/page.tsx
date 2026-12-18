import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ScanButton } from "@/components/scan-button";
import { NextStop, pickNext } from "@/components/next-stop";
import { SightBody, WallLabel } from "@/components/sight-details";
import { wallFor } from "@/lib/wall";
import { FavouriteButton } from "@/components/favourite-button";
import { BADGES, badgeTitle } from "@/lib/achievements";
import { isFavourite, nearbySights, scanById, takeUnseenUnlocks } from "@/lib/queries";
import { currentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Your discovery", robots: { index: false } };

export default function ScanPage(props: PageProps<"/scans/[id]">) {
  return (
    <Suspense fallback={<div className="h-[70vh] animate-pulse bg-ink/90" />}>
      <ScanResult {...props} />
    </Suspense>
  );
}

async function ScanResult({ params, searchParams }: PageProps<"/scans/[id]">) {
  const [{ id }, query, user] = await Promise.all([params, searchParams, currentUser()]);
  const row = await scanById(id);
  if (!row || !user || row.scan.userId !== user.id) notFound();
  const { scan, sight } = row;
  const fresh = query.new === "1";

  const [favourite, nearby, unlocked] = await Promise.all([
    isFavourite(user.id, sight.id),
    sight.lat != null && sight.lng != null ? nearbySights(sight.lat, sight.lng, { radiusKm: 5, limit: 7, excludeId: sight.id }) : [],
    fresh ? takeUnseenUnlocks(user.id) : Promise.resolve([]),
  ]);

  // Your photo hangs on the wall this work would hang on in a museum; buildings stay on ink.
  const wall = wallFor(sight);
  const next = pickNext(sight, nearby);

  return (
    <div>
      <div className="relative" style={{ background: wall?.colour ?? "var(--color-ink)" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/api/photos/${scan.id}`} alt={`Your photo of ${sight.name}`} className="mx-auto h-[58vh] min-h-80 w-full max-w-6xl object-cover md:h-[66vh]" />
        <p className="absolute left-4 top-4 rounded-full bg-ink/70 px-3 py-1 text-label font-medium text-plaster backdrop-blur">
          Your photo, {scan.createdAt.toLocaleDateString("en", { day: "numeric", month: "long", year: "numeric" })}
        </p>
      </div>

      <div className="relative mx-auto -mt-32 max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <WallLabel sight={sight} animate={fresh}>
            <FavouriteButton sightId={sight.id} initial={favourite} />
            <Link href={`/sights/${sight.slug}`} className="rounded-full px-4 py-2.5 font-semibold ring-1 ring-black/15 hover:ring-ink/50">
              Full page
            </Link>
          </WallLabel>
          {fresh && (
            <p className="mt-3 animate-label-in text-sm font-medium text-ink [animation-delay:700ms]">
              Added to your collection.{" "}
              {user.isGuest && (
                <Link href={`/signup?next=/scans/${scan.id}`} className="underline">
                  Create an account to keep it on all your devices.
                </Link>
              )}
            </p>
          )}
          {scan.confidence != null && scan.confidence < 0.6 && (
            <p className="mt-2 text-sm text-soft">
              We&apos;re not completely sure about this one. If it&apos;s wrong, try a closer photo with the whole subject in frame.
            </p>
          )}
        </div>

        {unlocked.length > 0 && (
          <section aria-label="New badges" className="mt-8 flex flex-wrap gap-3">
            {unlocked.map((u, i) => {
              const badge = BADGES.find((b) => b.id === u.badge);
              return (
                <Link
                  key={`${u.badge}-${u.level}`}
                  href="/badges"
                  className="flex animate-badge-in items-center gap-3 rounded-full bg-paper py-2 pl-2 pr-5 ring-1 ring-line"
                  style={{ animationDelay: `${900 + i * 150}ms` }}
                >
                  <span className="grid h-10 w-10 place-items-center rounded-full bg-ink text-xl text-plaster" aria-hidden>
                    {badge?.icon}
                  </span>
                  <span>
                    <span className="block text-label text-soft">New badge</span>
                    <span className="block font-bold">{badgeTitle(u.badge, u.level)}</span>
                  </span>
                </Link>
              );
            })}
          </section>
        )}

        <div className="mt-10">
          <SightBody sight={sight} favourite={null} nearby={nearby} />
        </div>

        <div className="mt-12 flex flex-col items-start gap-3 rounded-md bg-paper p-6 ring-1 ring-line sm:flex-row sm:items-center sm:justify-between">
          <p className="font-serif text-2xl">Spotted something else?</p>
          <ScanButton variant="hero" />
        </div>
      </div>
      {next && <NextStop here={sight} next={next} />}
    </div>
  );
}
