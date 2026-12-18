"use server";

import bcrypt from "bcryptjs";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { awardBadges } from "@/lib/queries";
import { scanPhoto, type ScanResult } from "@/lib/scan";
import { currentOrGuestUser, currentUser, endSession, startSession } from "@/lib/session";

const coordinate = (max: number) =>
  z.preprocess((v) => (v === "" || v == null ? undefined : Number(v)), z.number().min(-max).max(max).optional());

export async function scanAction(_prev: ScanResult | null, form: FormData): Promise<ScanResult> {
  const photo = form.get("photo");
  if (!(photo instanceof File) || photo.size === 0) return { ok: false, error: "Choose a photo to scan." };
  const lat = coordinate(90).safeParse(form.get("lat"));
  const lng = coordinate(180).safeParse(form.get("lng"));
  const position = lat.data !== undefined && lng.data !== undefined ? { lat: lat.data, lng: lng.data } : null;

  const user = await currentOrGuestUser();
  const result = await scanPhoto(photo, user.id, position);
  if (!result.ok) return result;
  // The collection, badges and (for a new guest) the header all change.
  revalidatePath("/", "layout");
  redirect(`/scans/${result.scanId}?new=1`);
}

export async function toggleFavourite(sightId: number): Promise<boolean> {
  const user = await currentOrGuestUser();
  const where = and(eq(schema.favourites.userId, user.id), eq(schema.favourites.sightId, sightId));
  const [existing] = await db.select().from(schema.favourites).where(where).limit(1);
  if (existing) {
    await db.delete(schema.favourites).where(where);
  } else {
    await db.insert(schema.favourites).values({ userId: user.id, sightId }).onConflictDoNothing();
  }
  revalidatePath("/collection");
  return !existing;
}

/** Only same-site paths, never "//evil.com" or "https://…". */
function safeNext(value: FormDataEntryValue | null): string {
  const next = typeof value === "string" ? value : "";
  return next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/collection";
}

export type AuthState = { error?: string; fields?: { name?: string; email?: string } } | null;

const SignUp = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(8, "Use at least 8 characters for your password.").max(200),
});

export async function signUpAction(_prev: AuthState, form: FormData): Promise<AuthState> {
  const parsed = SignUp.safeParse(Object.fromEntries(form));
  const fields = { name: String(form.get("name") ?? ""), email: String(form.get("email") ?? "") };
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields };
  const { name, email, password } = parsed.data;

  const [taken] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email)).limit(1);
  if (taken) return { error: "An account with this email already exists. Log in instead.", fields };

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await currentUser();
  if (user?.isGuest) {
    // Keep everything collected as a guest.
    await db.update(schema.users).set({ name, email, passwordHash, isGuest: false }).where(eq(schema.users.id, user.id));
  } else {
    const [created] = await db.insert(schema.users).values({ name, email, passwordHash, isGuest: false }).returning();
    await startSession(created.id);
  }
  revalidatePath("/", "layout"); // the header shows who's logged in
  redirect(safeNext(form.get("next")));
}

const LogIn = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

export async function logInAction(_prev: AuthState, form: FormData): Promise<AuthState> {
  const parsed = LogIn.safeParse(Object.fromEntries(form));
  const fields = { email: String(form.get("email") ?? "") };
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields };

  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, parsed.data.email)).limit(1);
  const valid = user?.passwordHash ? await bcrypt.compare(parsed.data.password, user.passwordHash) : false;
  if (!user || !valid) return { error: "That email and password don't match an account.", fields };

  // Move anything found as a guest on this device into the account.
  const guest = await currentUser();
  if (guest?.isGuest && guest.id !== user.id) {
    await db.update(schema.scans).set({ userId: user.id }).where(eq(schema.scans.userId, guest.id));
    const favs = await db.select().from(schema.favourites).where(eq(schema.favourites.userId, guest.id));
    if (favs.length) {
      await db
        .insert(schema.favourites)
        .values(favs.map((f) => ({ ...f, userId: user.id })))
        .onConflictDoNothing();
    }
    await db.delete(schema.users).where(eq(schema.users.id, guest.id));
    await awardBadges(user.id);
  }
  await startSession(user.id);
  revalidatePath("/", "layout"); // the header shows who's logged in
  redirect(safeNext(form.get("next")));
}

export async function logOutAction() {
  await endSession();
  revalidatePath("/", "layout");
  redirect("/");
}
