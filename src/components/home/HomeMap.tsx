"use client";

import LiveMap from "@/components/map/LiveMap";
import { useMediaQuery } from "@/hooks/useMediaQuery";

/** Live conditions beside the search. Phones have the Map tab, so nothing loads there. */
export default function HomeMap() {
  const wide = useMediaQuery("(min-width: 768px)");
  return (
    <section aria-label="Live map" className="hidden min-h-[30rem] md:flex">
      {wide && <LiveMap embedded />}
    </section>
  );
}
