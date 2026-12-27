import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { describeDiscountedFare, describeFare, discountedFareForDistance, fareForDistance, formatPeso, toCentavo } from "@/core/transit/fare";

describe("fares, hand-calculated", () => {
  const fare = { kind: "distance", base_fare: 15, base_km: 5, per_km: 2.65 } as const;

  it("adds the rate after the kilometres the minimum fare covers", () => {
    assert.equal(fareForDistance(fare, 5), 15);
    // 15 + (8.25 - 5) × 2.65 = 23.6125
    assert.equal(toCentavo(fareForDistance(fare, 8.25)), 23.61);
    // 15 + (5.3 - 5) × 2.65 = 15.795, which rounds up
    assert.equal(toCentavo(fareForDistance(fare, 5.3)), 15.8);
  });

  it("shows centavos only when there are some", () => {
    assert.equal(formatPeso(15), "₱15");
    assert.equal(formatPeso(15.8), "₱15.80");
    assert.equal(formatPeso(1250), "₱1,250");
    assert.equal(describeFare(fare), "₱15 first 5 km + ₱2.65/km");
  });

  it("takes 20% off for students, seniors, and PWDs", () => {
    // 45 × 0.8 = 36; 65 × 0.8 = 52; 15 × 0.8 = 12 and 2.65 × 0.8 = 2.12
    assert.equal(discountedFareForDistance({ kind: "flat", amount: 65 }, 10), 52);
    assert.equal(describeDiscountedFare({ kind: "flat", amount: 45 }), "₱36 flat");
    assert.equal(describeDiscountedFare(fare), "₱12 first 5 km + ₱2.12/km");
    // An operator's printed discount wins over the computed one.
    assert.equal(describeDiscountedFare({ kind: "flat", amount: 50, discounted_amount: 45 }), "₱45 flat");
    assert.equal(describeDiscountedFare({ kind: "flat", amount: 0 }), null);
  });
});
