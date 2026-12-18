import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "Log in" };

export default function Page({ searchParams }: PageProps<"/login">) {
  return (
    <div className="mx-auto max-w-sm px-4 py-12">
      <h1 className="font-serif text-display">Log in</h1>
      <p className="mt-2 text-soft">Pick up your collection on any device.</p>
      <div className="mt-8">
        <Suspense>
          <Form searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}

async function Form({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const next = (await searchParams).next;
  return <AuthForm mode="login" next={typeof next === "string" ? next : undefined} />;
}
