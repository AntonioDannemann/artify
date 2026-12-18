import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "Create your account" };

export default function Page({ searchParams }: PageProps<"/signup">) {
  return (
    <div className="mx-auto max-w-sm px-4 py-12">
      <h1 className="font-serif text-display">Create your account</h1>
      <p className="mt-2 text-soft">Keep your discoveries and badges, on every device. Anything you found as a guest comes with you.</p>
      <div className="mt-8">
        <Suspense>
          <Form searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}

async function Form({ searchParams }: { searchParams: PageProps<"/signup">["searchParams"] }) {
  const next = (await searchParams).next;
  return <AuthForm mode="signup" next={typeof next === "string" ? next : undefined} />;
}
