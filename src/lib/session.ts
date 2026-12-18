import "server-only";
import { io } from "next/cache";
import { eq } from "drizzle-orm";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { cache } from "react";
import { db, schema } from "@/db";
import type { User } from "@/db/schema";

const COOKIE = "artify_session";
const MAX_AGE = 60 * 60 * 24 * 365; // a year: guests keep their collection

function secret() {
  const value = process.env.SESSION_SECRET;
  if (!value || value === "change-me") {
    if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET must be set in production");
    return new TextEncoder().encode("artify-development-secret-do-not-use-in-production");
  }
  return new TextEncoder().encode(value);
}

async function readUserId(): Promise<string | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  // Checking the token's expiry reads the clock, which must happen per request.
  await io();
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

/** The signed-in user or guest, if any. Safe to call from Server Components. */
export const currentUser = cache(async (): Promise<User | null> => {
  const id = await readUserId();
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, id)).limit(1);
  return user ?? null;
});

/** Point the session cookie at a user. Only from Server Actions and Route Handlers. */
export async function startSession(userId: string) {
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

/** The current user, creating a guest on first use. Only from Server Actions and Route Handlers. */
export async function currentOrGuestUser(): Promise<User> {
  const existing = await currentUser();
  if (existing) return existing;
  const [guest] = await db.insert(schema.users).values({ isGuest: true }).returning();
  await startSession(guest.id);
  return guest;
}
