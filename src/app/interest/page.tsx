import type { Metadata } from "next";
import InterestForm from "@/components/interest/InterestForm";

export const metadata: Metadata = { title: "Join the study — Komyut ta Bai", robots: { index: false } };
// Opened and closed by an environment variable, so it is read on each request.
export const dynamic = "force-dynamic";

export default function InterestPage() {
  const open = process.env.KOMYUT_INTEREST === "on";
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 pb-16 pt-8">
      <h1 className="text-[2rem] font-extrabold leading-tight tracking-[-0.025em]">Help improve commuting in Metro Cebu</h1>
      <p className="mt-3 text-base">
        Komyut ta Bai is a UP Cebu student research project. It plans trips by jeepney, bus, and V-hire, and adjusts them
        with verified reports from commuters.
      </p>
      {open ? (
        <InterestForm />
      ) : (
        <p className="mt-6 rounded-xl border p-4 text-base">
          Sign-ups are not open yet. They open once the study has ethics clearance.
        </p>
      )}
    </main>
  );
}
