import HomeHero from "@/components/home/HomeHero";
import LiveNow from "@/components/home/LiveNow";
import SavedTrips from "@/components/home/SavedTrips";

export default function Home() {
  return (
    <main className="w-full flex-1 pb-12">
      <HomeHero />
      <div className="mx-auto mt-8 grid w-full max-w-6xl gap-10 px-4 md:gap-16 md:has-[>:nth-child(2)]:grid-cols-2 md:px-6">
        <LiveNow />
        <SavedTrips />
      </div>
    </main>
  );
}
