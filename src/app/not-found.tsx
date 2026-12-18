import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md px-4 py-20 text-center">
      <h1 className="font-serif text-display">Not on the map</h1>
      <p className="mt-3 text-soft">This page doesn&apos;t exist, or the discovery belongs to someone else.</p>
      <Link href="/" className="mt-6 inline-block rounded-full bg-ink px-5 py-2.5 font-semibold text-paper">
        Go to Discover
      </Link>
    </div>
  );
}
