import PageTitle from "@/components/common/PageTitle";
import type { Metadata } from "next";
import Link from "next/link";
import LiveMap from "@/components/map/LiveMap";

export const metadata: Metadata = { title: "Live map | Komyut ta Bai" };

export default function MapPage() {
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-8rem)] w-full max-w-6xl flex-1 flex-col px-4 md:px-6 pb-6 pt-5">
      <div className="mb-3 flex items-center justify-between gap-4">
        <PageTitle>Live map</PageTitle>
        <Link href="/routes" className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4">
          Route list
        </Link>
      </div>
      <LiveMap />
    </main>
  );
}
