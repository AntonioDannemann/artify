import Link from "next/link";
import { logOutAction } from "@/app/actions";
import { currentUser } from "@/lib/session";

export async function Account() {
  const user = await currentUser();
  if (!user || user.isGuest) {
    return (
      <Link href="/login" className="rounded-full px-3 py-1.5 text-sm font-semibold text-ink ring-1 ring-line hover:bg-paper">
        Log in
      </Link>
    );
  }
  return (
    <details className="relative">
      <summary className="grid h-9 w-9 cursor-pointer list-none place-items-center rounded-full bg-ink text-sm font-bold text-paper [&::-webkit-details-marker]:hidden">
        <span aria-hidden>{(user.name ?? user.email ?? "?").charAt(0).toUpperCase()}</span>
        <span className="sr-only">Account menu</span>
      </summary>
      <div className="absolute right-0 mt-2 w-56 rounded-lg bg-paper p-2 shadow-xl ring-1 ring-line">
        <p className="px-3 py-2 text-sm">
          <span className="block font-semibold">{user.name}</span>
          <span className="block truncate text-muted">{user.email}</span>
        </p>
        <form action={logOutAction}>
          <button className="w-full rounded-md px-3 py-2 text-left text-sm font-medium hover:bg-plan">Log out</button>
        </form>
      </div>
    </details>
  );
}
