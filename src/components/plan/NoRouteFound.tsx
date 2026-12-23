import Link from "next/link";
import NoRoutesYet from "@/components/common/NoRoutesYet";
import { Button } from "@/components/ui/button";
import { plannableModes } from "@/core/transit/catalog";

export default function NoRouteFound({ limited = false, onReset }: { limited?: boolean; onReset?: () => void }) {
  if (plannableModes().size === 0) return <NoRoutesYet className="mt-8 max-w-prose" />;
  return (
    <div className="mt-10">
      <p className="text-lg font-semibold">No route found</p>
      <p className="mt-1 max-w-prose text-muted-foreground">
        {limited
          ? "No trip fits the vehicles and transfers you chose."
          : "These stops aren't connected in our route data at this time of day. Try a nearby terminal, or leave at another time."}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {onReset && (
          <Button size="lg" onClick={onReset}>
            Allow all vehicles and transfers
          </Button>
        )}
        <Button asChild size="lg" variant="outline">
          <Link href="/routes">See covered routes</Link>
        </Button>
      </div>
    </div>
  );
}
