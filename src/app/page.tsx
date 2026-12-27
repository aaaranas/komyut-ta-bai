import PageTitle from "@/components/common/PageTitle";
import HomeMap from "@/components/home/HomeMap";
import LiveNow from "@/components/home/LiveNow";
import SavedTrips from "@/components/home/SavedTrips";
import JourneySearchForm from "@/components/search/JourneySearchForm";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-12 pt-6 md:px-6 md:pt-8">
      <div className="md:grid md:grid-cols-[22rem_minmax(0,1fr)] md:gap-8 lg:grid-cols-[25rem_minmax(0,1fr)]">
        <section aria-labelledby="plan">
          <PageTitle id="plan">Where to?</PageTitle>
          <div className="mt-4">
            <JourneySearchForm />
          </div>
        </section>
        <HomeMap />
      </div>
      <div className="mt-10 grid gap-10 md:gap-16 md:has-[>:nth-child(2)]:grid-cols-2">
        <SavedTrips />
        <LiveNow />
      </div>
      <footer className="mx-auto mt-12 w-full max-w-6xl px-4 text-sm text-muted-foreground md:px-6">
        Built by{" "}
        <a
          href="https://andre-milan-aranas.vercel.app"
          className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-4"
        >
          Andre Milan Arañas
        </a>
      </footer>
    </main>
  );
}
