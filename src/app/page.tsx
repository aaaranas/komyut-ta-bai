import LiveNow from "@/components/home/LiveNow";
import SavedTrips from "@/components/home/SavedTrips";
import JourneySearchForm from "@/components/search/JourneySearchForm";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-12 pt-6 md:grid md:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] md:gap-16 md:pt-10">
      <div>
        <h1 className="text-2xl font-bold">Where to, bai?</h1>
        <div className="mt-4">
          <JourneySearchForm />
        </div>
      </div>

      <div className="mt-10 md:mt-0">
        <SavedTrips />
        <LiveNow />
      </div>
    </main>
  );
}
