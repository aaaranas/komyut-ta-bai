import type { Metadata } from "next";
import AlertDetail from "@/components/alerts/AlertDetail";

export const metadata: Metadata = { title: "Alert | Komyut ta Bai" };

export default async function AlertPage({ params }: PageProps<"/alerts/[id]">) {
  const { id } = await params;
  return <AlertDetail id={decodeURIComponent(id)} />;
}
