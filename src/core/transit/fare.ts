import type { Fare } from "@/core/transit/types";

/** Statutory 20% discount for students, seniors, and PWDs (RA 11314, 9994, 10754). */
export const STATUTORY_DISCOUNT = 0.2;

/** Fare for riding `km` on one vehicle. */
export function fareForDistance(fare: Fare, km: number): number {
  if (fare.kind === "flat") return fare.amount;
  return fare.base_fare + Math.max(0, km - fare.base_km) * fare.per_km;
}

/** Discounted fare for the same ride (published amount when the operator has one). */
export function discountedFareForDistance(fare: Fare, km: number): number {
  if (fare.kind === "flat" && fare.discounted_amount !== undefined) {
    return fare.discounted_amount;
  }
  return fareForDistance(fare, km) * (1 - STATUTORY_DISCOUNT);
}

/** Rounds to the centavo, half up; the small addition absorbs floating-point error. */
export const toCentavo = (pesos: number): number => Math.round(pesos * 100 + 1e-6) / 100;

/** "₱50", or "₱15.66" when there are centavos. */
export function formatPeso(pesos: number): string {
  const amount = toCentavo(pesos);
  const digits = Number.isInteger(amount) ? 0 : 2;
  return `₱${amount.toLocaleString("en-PH", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

/** Who the discount is for, as shown beside a discounted fare. */
export const DISCOUNT_FOR = "student, senior, PWD";

/** e.g. "₱36 flat", "₱12 first 5 km + ₱2.12/km"; null for a free ride. */
export function describeDiscountedFare(fare: Fare): string | null {
  if (fare.kind === "flat") {
    return fare.amount === 0 ? null : describeFare({ kind: "flat", amount: discountedFareForDistance(fare, 0) });
  }
  const rate = 1 - STATUTORY_DISCOUNT;
  return describeFare({ ...fare, base_fare: fare.base_fare * rate, per_km: fare.per_km * rate });
}

/** e.g. "₱50 flat", "₱13 first 4 km + ₱1.80/km", "Free ride". */
export function describeFare(fare: Fare): string {
  if (fare.kind === "flat") {
    if (fare.amount === 0) return "Free ride";
    const discount =
      fare.discounted_amount !== undefined
        ? `, ${formatPeso(fare.discounted_amount)} discounted`
        : "";
    return `${formatPeso(fare.amount)} flat${discount}`;
  }
  const base =
    fare.base_km > 0
      ? `${formatPeso(fare.base_fare)} first ${fare.base_km} km`
      : formatPeso(fare.base_fare);
  return `${base} + ₱${fare.per_km.toFixed(2)}/km`;
}
