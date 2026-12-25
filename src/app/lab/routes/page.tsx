import type { Metadata } from "next";
import { Suspense } from "react";
import RouteMaker from "@/components/lab/RouteMaker";

export const metadata: Metadata = {
  title: "Route maker | Komyut ta Bai",
  robots: { index: false },
};

export default function RouteMakerPage() {
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-16 pt-6">
      <Suspense>
        <RouteMaker />
      </Suspense>
    </main>
  );
}
