import type { StopRecord } from "@/data/schema";

/**
 * MyBus stops from earlier notes that the current posters don't list, kept
 * for reference. Positions are approximate (about 100–300 m). The stops in
 * use are in mybus.ts.
 */
export const myBusStops: StopRecord[] = [
  // ── Minglanilla ──
  { id: "mybus-chowking-calajoan", name: "Chowking Calajo-an", lat: 10.2435, lng: 123.803, municipality: "Minglanilla", type: "street_stop" },
  { id: "mybus-don-macchiatos-lipata", name: "Don Macchiatos (Lipata)", lat: 10.254, lng: 123.812, municipality: "Minglanilla", type: "street_stop" },
  { id: "mybus-lipata-elementary", name: "Lipata Elementary School", lat: 10.255148, lng: 123.810164, municipality: "Minglanilla", type: "street_stop" },
  // ── Talisay City ──
  { id: "mybus-jlc-building-linao", name: "JLC Building (McDonald's Linao)", lat: 10.2582, lng: 123.8176, municipality: "Talisay City", type: "street_stop" },
  { id: "mybus-mcdonalds-linao", name: "McDonald's Linao", lat: 10.257945, lng: 123.817962, municipality: "Talisay City", type: "street_stop" },
  // ── Cebu City — SRP & reclamation ──
  { id: "mybus-malacanang-sa-sugbo", name: "Malacañang sa Sugbo", lat: 10.288, lng: 123.9015, municipality: "Cebu City", type: "street_stop" },
  { id: "mybus-compania-maritima", name: "Compania Maritima", lat: 10.291527, lng: 123.902232, municipality: "Cebu City", type: "street_stop" },
  { id: "mybus-sm-hypermarket", name: "SM Hypermarket", lat: 10.3118, lng: 123.9172, municipality: "Cebu City", type: "street_stop" },
  // ── Mandaue City ──
  { id: "mybus-harrison-park", name: "Harrison Park", lat: 10.3255, lng: 123.9298, municipality: "Mandaue City", type: "street_stop" },
];
