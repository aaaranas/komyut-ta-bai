import type { Metadata } from "next";
import { Suspense } from "react";
import MeView from "@/components/privacy/MeView";

export const metadata: Metadata = { title: "Profile and privacy — Komyut ta Bai" };
// Whether sign-ups are open is read on each request.
export const dynamic = "force-dynamic";

export default function MePage() {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 pb-16 pt-8">
      <h1 className="text-[2rem] font-extrabold leading-tight tracking-[-0.025em]">Profile and privacy</h1>
      <Suspense fallback={null}>
        <MeView interestOpen={process.env.KOMYUT_INTEREST === "on"} />
      </Suspense>
    </main>
  );
}
