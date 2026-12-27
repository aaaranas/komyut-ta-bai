import PageTitle from "@/components/common/PageTitle";
import type { Metadata } from "next";
import { Suspense } from "react";
import { ContributionGate } from "@/components/auth/Identity";
import ReportFlow from "@/components/report/ReportFlow";

export const metadata: Metadata = {
  title: "Report | Komyut ta Bai",
};

export default function ReportPage() {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 pb-16 pt-8">
      <PageTitle>Report a problem</PageTitle>
      <p className="mt-1 max-w-prose text-sm text-muted-foreground">
        Your report is checked against others before it changes anyone&apos;s route. You can withdraw it any time.
        Don&apos;t report while driving or in danger, and never go to a flooded place to check.
      </p>
      <Suspense fallback={null}>
        <ContributionGate>
          <ReportFlow />
        </ContributionGate>
      </Suspense>
    </main>
  );
}
