import { cebuDepartureTime } from "@/core/transit/time";

export type DayPhase = "day" | "golden" | "night";

/** Light over Cebu by the clock. Sunrise is about 5:30 to 6:20 and sunset 17:25 to 18:20 all year. */
export function dayPhase(instant: Date): DayPhase {
  const { minutes } = cebuDepartureTime(instant);
  if (minutes < 5 * 60 + 15 || minutes >= 18 * 60 + 30) return "night";
  if (minutes < 6 * 60 + 30 || minutes >= 17 * 60) return "golden";
  return "day";
}
