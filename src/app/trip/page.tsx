import type { Metadata } from "next";
import TripView from "@/components/trip/TripView";

export const metadata: Metadata = { title: "Your trip | Komyut ta Bai" };

export default function TripPage() {
  return <TripView />;
}
