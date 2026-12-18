"use client";

import { useOptimistic, useTransition } from "react";
import { toggleFavourite } from "@/app/actions";

/** compact: the small pill in a room's top bar, readable on any wall or photo. */
export function FavouriteButton({ sightId, initial, compact = false }: { sightId: number; initial: boolean; compact?: boolean }) {
  const [pending, start] = useTransition();
  const [saved, setSaved] = useOptimistic(initial);
  return (
    <button
      type="button"
      aria-pressed={saved}
      disabled={pending}
      onClick={() =>
        start(async () => {
          setSaved(!saved);
          await toggleFavourite(sightId);
        })
      }
      className={`inline-flex items-center gap-2 rounded-full font-semibold ring-1 transition ${compact ? "px-3.5 py-1.5 text-sm" : "px-4 py-2.5"} ${
        saved ? "bg-ink text-plaster ring-ink" : compact ? "bg-plaster/95 text-ink ring-black/10 hover:bg-white" : "bg-paper text-ink ring-line hover:ring-ink/40"
      }`}
    >
      <svg width={compact ? 15 : 18} height={compact ? 15 : 18} viewBox="0 0 24 24" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" aria-hidden>
        <path d="M12 21s-7.5-4.6-9.5-9.2C1 8.2 3.4 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.6 0 6 3.7 4.5 7.3C19.5 16.4 12 21 12 21z" />
      </svg>
      {saved ? "Saved" : "Save"}
    </button>
  );
}
