import type { Metadata } from "next";
import { TriangleAlert } from "lucide-react";
import { Suspense } from "react";
import { ContributionGate } from "@/components/auth/Identity";
import ReportFlow from "@/components/report/ReportFlow";

export const metadata: Metadata = {
  title: "Report — Komyut ta Bai",
};

export default function ReportPage() {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 pb-16 pt-8">
      <h1 className="text-[2rem] font-extrabold leading-tight tracking-[-0.025em]">Report a problem</h1>
      <p className="mt-1 max-w-prose text-sm text-muted-foreground">
        Your report is checked against others before it changes anyone&apos;s route. You can withdraw it any time.
      </p>
      <p className="mt-4 flex max-w-prose gap-3 rounded-xl border-2 border-warn bg-warn-soft px-4 py-3 text-base font-medium">
        <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warn" aria-hidden="true" />
        Don&apos;t report while driving or in danger. Get somewhere safe first, and never go to a flooded place to check.
      </p>
      <Suspense fallback={null}>
        <ContributionGate>
          <ReportFlow />
        </ContributionGate>
      </Suspense>
    </main>
  );
}
