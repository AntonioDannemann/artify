import type { Metadata } from "next";
import { Suspense } from "react";
import { allProgress, ROMAN } from "@/lib/achievements";
import { userStats } from "@/lib/queries";
import { currentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Badges" };

export default function BadgesPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <h1 className="font-serif text-display">Badges</h1>
      <p className="mt-2 max-w-[60ch] text-soft">Each new landmark or artwork you discover counts towards these. Scanning the same one twice doesn&apos;t.</p>
      <Suspense fallback={<div className="mt-6 h-96 animate-pulse rounded-xl bg-line/50" />}>
        <Badges />
      </Suspense>
    </div>
  );
}

async function Badges() {
  const user = await currentUser();
  const stats = user
    ? await userStats(user.id)
    : { sights: 0, landmarks: 0, artworks: 0, unesco: 0, countries: 0, bestDay: 0, topCity: null };
  const progress = allProgress(stats);

  return (
    <>
      <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(
          [
            ["Discovered", stats.sights],
            ["Artworks", stats.artworks],
            ["UNESCO sites", stats.unesco],
            ["Countries", stats.countries],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="rounded-lg bg-paper p-4 ring-1 ring-line">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="numerals text-[2.2rem] leading-none">{value}</dd>
          </div>
        ))}
      </dl>

      <ul className="mt-8 grid gap-3 sm:grid-cols-2">
        {progress.map(({ badge, level, value, next, progress: p }) => {
          const earned = level > 0;
          const multi = badge.goals.length > 1;
          return (
            <li key={badge.id} className={`flex gap-4 rounded-lg p-4 ring-1 ${earned ? "bg-paper ring-brass/50" : "bg-paper/60 ring-line"}`}>
              <span
                className={`grid h-14 w-14 shrink-0 place-items-center rounded-full text-2xl ${earned ? "bg-brass text-paper" : "bg-plan grayscale"}`}
                aria-hidden
              >
                {badge.icon}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-bold">
                  {badge.title}
                  {multi && earned && <span className="ml-1.5 text-brass">{ROMAN[level]}</span>}
                </p>
                <p className="text-sm text-soft">
                  {badge.description}
                  {badge.id === "local" && stats.topCity ? ` (best so far: ${stats.topCity.name})` : ""}
                </p>
                {next !== null ? (
                  <>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-plan" role="progressbar" aria-valuemin={0} aria-valuemax={next} aria-valuenow={value} aria-label={`${badge.title} progress`}>
                      <div className="h-full rounded-full bg-brass" style={{ width: `${Math.round(p * 100)}%` }} />
                    </div>
                    <p className="mt-1 text-label text-muted">
                      {value} of {next}
                      {multi ? ` for level ${ROMAN[level + 1]}` : ""}
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-label font-semibold text-brass-deep">Complete</p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
