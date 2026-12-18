"use client";

import Link from "next/link";
import { useActionState } from "react";
import { logInAction, signUpAction, type AuthState } from "@/app/actions";

export function AuthForm({ mode, next }: { mode: "login" | "signup"; next?: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(mode === "login" ? logInAction : signUpAction, null);
  const field = "mt-1 h-12 w-full rounded-lg bg-paper px-4 ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-ink";
  return (
    <form action={action} className="space-y-4" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      {mode === "signup" && (
        <div>
          <label htmlFor="name" className="text-sm font-semibold">
            Name
          </label>
          <input id="name" name="name" autoComplete="name" required defaultValue={state?.fields?.name} className={field} />
        </div>
      )}
      <div>
        <label htmlFor="email" className="text-sm font-semibold">
          Email
        </label>
        <input id="email" name="email" type="email" autoComplete="email" required defaultValue={state?.fields?.email} className={field} />
      </div>
      <div>
        <label htmlFor="password" className="text-sm font-semibold">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={mode === "signup" ? 8 : undefined}
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          aria-describedby={mode === "signup" ? "pw-hint" : undefined}
          className={field}
        />
        {mode === "signup" && (
          <p id="pw-hint" className="mt-1 text-label text-muted">
            At least 8 characters.
          </p>
        )}
      </div>
      {state?.error && (
        <p role="alert" className="rounded-lg bg-[#f4e4e2] px-4 py-3 text-sm font-medium text-w-romantic">
          {state.error}
        </p>
      )}
      <button disabled={pending} className="h-12 w-full rounded-full bg-ink font-semibold text-paper hover:bg-[#1d2d52] disabled:opacity-60">
        {pending ? (mode === "login" ? "Logging in…" : "Creating account…") : mode === "login" ? "Log in" : "Create account"}
      </button>
      <p className="text-center text-sm text-soft">
        {mode === "login" ? "New to Artify? " : "Already have an account? "}
        <Link href={`/${mode === "login" ? "signup" : "login"}${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-ink underline">
          {mode === "login" ? "Create an account" : "Log in"}
        </Link>
      </p>
    </form>
  );
}
