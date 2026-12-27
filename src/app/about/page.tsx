import PageTitle from "@/components/common/PageTitle";
import type { Metadata } from "next";
import Link from "next/link";
import { CATEGORY_POLICY, DEFAULT_PARAMS } from "@/core/sensing/policy";
import { trafficAvailable } from "@/lib/google-traffic";
import { formatDuration } from "@/core/transit/time";

export const metadata: Metadata = {
  title: "About | Komyut ta Bai",
};

const FORMULA = "mt-2 block overflow-x-auto rounded-lg bg-muted px-4 py-3 font-mono text-sm";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-9">
      <h2 className="text-lg font-bold">{title}</h2>
      <div className="mt-2 max-w-prose space-y-3 text-base leading-relaxed">{children}</div>
    </section>
  );
}

export default function AboutPage() {
  const percent = (value: number) => `${Math.round(value * 100)}%`;
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-16 pt-8">
      <PageTitle>About</PageTitle>
      <p className="mt-4 max-w-prose text-base font-semibold leading-snug">
        Komyut ta Bai: A Participatory Sensing Framework for Real-Time Transit Data Enrichment in Cebu&apos;s Informal
        Public Transportation Network
      </p>
      <p className="mt-1 max-w-prose text-sm text-muted-foreground">
        Integrating Soft IoT and Mobile Crowdsensing into a Multimodal Transit Planner for Metro Cebu, Philippines. BS
        Computer Science special problem, University of the Philippines Cebu.
      </p>

      <Section title="What it does">
        <p>
          It plans trips on Metro Cebu&apos;s public transportation, then adjusts them with what commuters report: delays,
          floods, full vehicles, and road problems. Phones are the sensors, so no equipment is
          installed in vehicles.
        </p>
        <p>
          Routes are added one by one as they are checked, and the{" "}
          <Link href="/routes" className="font-medium underline underline-offset-4">
            route list
          </Link>{" "}
          shows what is covered so far. Trips are planned only between stops in Metro Cebu.
        </p>
        <p>It needs an internet connection. It is a pilot for research, not an official service.</p>
      </Section>

      <Section title="How a report is checked">
        <p>
          No single person approves reports. Each person counts once, people whose past reports were right count more, and
          older reports count less.
        </p>
        <code className={FORMULA}>
          C = 1 − ∏ (1 − R<sub>i</sub> · e<sup>−Δt<sub>i</sub>/τ<sub>k</sub></sup>)
        </code>
        <p className="text-sm text-muted-foreground">
          C is the confidence, R a reporter&apos;s reputation, Δt the age of the report, and τ how fast that type fades:{" "}
          {Object.values(CATEGORY_POLICY)
            .map((policy) => `${policy.label.toLowerCase()} ${formatDuration(policy.tau_mins)}`)
            .join(", ")}
          .
        </p>
        <code className={FORMULA}>
          R<sub>u</sub> = (r<sub>u</sub> + 1) / (r<sub>u</sub> + s<sub>u</sub> + 2)
        </code>
        <p className="text-sm text-muted-foreground">
          Reputation comes from how many of a person&apos;s reports turned out right (r) and wrong (s). A new account starts
          at 50%.
        </p>
        <p>
          A report is pending until its confidence reaches {percent(DEFAULT_PARAMS.publish)}. Then it is verified and changes
          routes, until it falls below {percent(DEFAULT_PARAMS.expire)} or people say it has cleared. A road is treated as
          closed only at {percent(DEFAULT_PARAMS.block)} or more. These values are being tested and may change.
        </p>
      </Section>

      <Section title="Official information">
        <p>
          No live government feed is connected. Records from PAGASA, DOST-ASTI, or PHIVOLCS appear only when the researcher
          enters them by hand from a published source, and they are labeled Official (manual).
        </p>
      </Section>

      <Section title="Privacy">
        <p>
          You can plan without an account. Reporting uses Google sign-in, and others see only a random nickname. You can
          view, download, and delete your data under{" "}
          <Link href="/me" className="font-medium underline underline-offset-4">
            Me
          </Link>
          .
        </p>
        {trafficAvailable && (
          <p>
            Road traffic on the map comes from Google and is separate from commuter reports. It loads only when you open the
            Traffic view, and Google then sees which area you are looking at.
          </p>
        )}
      </Section>
    </main>
  );
}
