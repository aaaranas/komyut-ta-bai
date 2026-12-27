"use client";

import PageTitle from "@/components/common/PageTitle";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 pb-16 pt-16">
      <PageTitle>Something went wrong</PageTitle>
      <p className="mt-2 text-muted-foreground">This screen couldn&apos;t load. Your reports and saved trips are safe.</p>
      <Button size="lg" className="mt-5" onClick={() => unstable_retry()}>
        Try again
      </Button>
    </main>
  );
}
