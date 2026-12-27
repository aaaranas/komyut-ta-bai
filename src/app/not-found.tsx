import PageTitle from "@/components/common/PageTitle";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 pb-16 pt-16">
      <PageTitle>This page doesn&apos;t exist</PageTitle>
      <p className="mt-2 text-muted-foreground">The link may be old, or the route was removed from our data.</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button asChild size="lg">
          <Link href="/">Plan a trip</Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href="/routes">Route list</Link>
        </Button>
      </div>
    </main>
  );
}
