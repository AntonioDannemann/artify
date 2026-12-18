"use client";

import { useActionState, useEffect, useRef, useState, startTransition } from "react";
import { scanAction } from "@/app/actions";
import type { ScanResult } from "@/lib/scan";

type Position = { lat: number; lng: number } | null;

/** Ask for the device location without ever blocking the scan for long. */
function locate(timeoutMs = 3500): Promise<Position> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        clearTimeout(timer);
        resolve({ lat: p.coords.latitude, lng: p.coords.longitude });
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
      { enableHighAccuracy: false, maximumAge: 5 * 60_000, timeout: timeoutMs },
    );
  });
}

export function ScanButton({ variant = "lens" }: { variant?: "lens" | "hero" | "tab" }) {
  const [state, action, pending] = useActionState<ScanResult | null, FormData>(scanAction, null);
  const input = useRef<HTMLInputElement>(null);
  const position = useRef<Promise<Position> | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  function open() {
    // Start locating now, in parallel with the camera, so the scan isn't delayed later.
    position.current = locate();
    input.current?.click();
  }

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPreview(URL.createObjectURL(file));
    setDismissed(false);
    const pos = await (position.current ?? Promise.resolve(null));
    const data = new FormData();
    data.set("photo", file);
    if (pos) {
      data.set("lat", String(pos.lat));
      data.set("lng", String(pos.lng));
    }
    e.target.value = "";
    startTransition(() => action(data));
  }

  const failed = state && !state.ok && !pending && !dismissed;

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={onPick}
      />

      {variant === "hero" && (
        <button
          type="button"
          onClick={open}
          className="group inline-flex items-center gap-3 rounded-full bg-brass py-2.5 pl-2.5 pr-6 text-base font-semibold text-ink shadow-[0_10px_26px_-6px_rgb(27_36_48/0.35)] transition hover:bg-[#cfaa55]"
        >
          <Lens size={40} />
          Scan a building or artwork
        </button>
      )}

      {variant === "tab" && (
        <button
          type="button"
          onClick={open}
          aria-label="Scan a photo"
          className="-mt-7 grid place-items-center rounded-full bg-brass p-1 shadow-[0_8px_22px_rgb(27_36_48/0.35)] ring-4 ring-paper"
        >
          <Lens size={56} />
        </button>
      )}

      {variant === "lens" && (
        <button
          type="button"
          onClick={open}
          className="inline-flex items-center gap-2 rounded-full bg-brass py-1.5 pl-1.5 pr-4 text-sm font-semibold text-ink hover:bg-[#cfaa55]"
        >
          <Lens size={22} />
          Scan
        </button>
      )}

      {pending && <Analysing preview={preview} />}

      {failed && (
        <div role="alertdialog" aria-labelledby="scan-error" className="fixed inset-0 z-50 grid place-items-end bg-ink/50 p-4 sm:place-items-center">
          <div className="w-full max-w-md rounded-2xl bg-paper p-6 shadow-2xl">
            {preview && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="" className="mb-4 h-40 w-full rounded-lg object-cover opacity-80" />
            )}
            <h2 id="scan-error" className="font-serif text-title">
              No match this time
            </h2>
            <p className="mt-2 text-soft">{state.error}</p>
            {state.guess && <p className="mt-1 text-sm text-muted">Best guess: {state.guess}</p>}
            <p className="mt-3 text-sm text-muted">
              Fill the frame with the building or artwork, avoid strong glare, and try again.
            </p>
            <div className="mt-5 flex gap-3">
              <button type="button" onClick={open} className="flex-1 rounded-full bg-brass px-4 py-3 font-semibold text-ink">
                Take another photo
              </button>
              <button type="button" onClick={() => setDismissed(true)} className="rounded-full px-4 py-3 font-semibold text-soft hover:bg-plan">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Analysing({ preview }: { preview: string | null }) {
  return (
    <div role="status" aria-live="polite" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-8 bg-ink p-8 text-paper">
      <div className="relative aspect-[3/4] w-64 overflow-hidden rounded-xl ring-1 ring-paper/20">
        {preview && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" className="h-full w-full object-cover" />
        )}
        <div className="absolute inset-x-0 top-0 h-1/3 animate-[scanline_2.2s_ease-in-out_infinite] bg-gradient-to-b from-transparent via-brass/45 to-transparent motion-reduce:hidden" />
        <Corners />
      </div>
      <div className="text-center">
        <p className="font-serif text-title">Looking closely…</p>
        <p className="mt-1 text-paper/70">Matching your photo against thousands of landmarks and artworks</p>
      </div>
      <style>{`@keyframes scanline { 0% { transform: translateY(-100%) } 100% { transform: translateY(300%) } }`}</style>
    </div>
  );
}

function Corners() {
  const c = "absolute h-6 w-6 border-brass";
  return (
    <>
      <span className={`${c} left-2 top-2 border-l-2 border-t-2`} />
      <span className={`${c} right-2 top-2 border-r-2 border-t-2`} />
      <span className={`${c} bottom-2 left-2 border-b-2 border-l-2`} />
      <span className={`${c} bottom-2 right-2 border-b-2 border-r-2`} />
    </>
  );
}

/** The app's mark: a camera lens with a brass ring. */
export function Lens({ size = 48 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden className="shrink-0">
      <circle cx="24" cy="24" r="23" fill="#c09a45" />
      <circle cx="24" cy="24" r="18.5" fill="#1b2430" />
      <circle cx="24" cy="24" r="11" fill="none" stroke="#efebe5" strokeWidth="2" />
      <circle cx="24" cy="24" r="4.5" fill="#efebe5" />
      <circle cx="30.5" cy="17.5" r="2" fill="#efebe5" opacity="0.7" />
    </svg>
  );
}
