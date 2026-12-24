"use client";

import { useRef, useState } from "react";
import Board from "@/components/common/Board";
import JeepneyStage, { type StageHandle } from "@/components/scene/JeepneyStage";
import JourneySearchForm from "@/components/search/JourneySearchForm";

/** The trip search over a street scene. The jeepney's sign shows where you're headed. */
export default function HomeHero() {
  const stage = useRef<StageHandle>(null);
  const [destination, setDestination] = useState<string | null>(null);

  return (
    <section aria-label="Plan a trip" className="relative">
      <JeepneyStage ref={stage} sign={destination} className="h-[38svh] min-h-60 md:absolute md:inset-0 md:h-full" />
      {/* Clicks beside the panel reach the scene behind it. */}
      <div className="relative mx-auto w-full max-w-6xl md:pointer-events-none md:min-h-[38rem] md:px-6 md:py-8">
        <div className="relative rounded-t-2xl bg-background px-4 pb-2 max-md:-mt-5 md:pointer-events-auto md:w-[25rem] md:rounded-2xl md:p-5">
          <Board className="max-md:-translate-y-1/2">Where to, bai?</Board>
          <div className="md:mt-4">
            <JourneySearchForm onDestination={setDestination} beforeLeave={() => stage.current?.leave()} />
          </div>
        </div>
      </div>
    </section>
  );
}
