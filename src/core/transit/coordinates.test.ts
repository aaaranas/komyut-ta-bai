import assert from "node:assert/strict";
import { it } from "node:test";
import { googleMapsUrl, readCoordinates } from "@/core/transit/coordinates";

const at = { lat: 10.2968, lng: 123.8936 };

it("reads pasted coordinates and full map links", () => {
  for (const text of [
    "10.2968, 123.8936",
    " (10.2968,123.8936) ",
    "https://www.google.com/maps/@10.2968,123.8936,17z",
    // The place, not the middle of the view.
    "https://www.google.com/maps/place/X/@10.3,123.9,17z/data=!3m1!4b1!4m6!3m5!1s0x0!8m2!3d10.2968!4d123.8936",
    "https://www.google.com/maps/search/10.2968,+123.8936",
    "https://maps.google.com/?q=10.2968,123.8936",
    googleMapsUrl(at),
  ]) assert.deepEqual(readCoordinates(text), at, text);
});

it("refuses text without a position", () => {
  for (const text of ["", "Colon Street", "10.2968", "https://maps.app.goo.gl/AbC123", "123.8936, 10.2968"]) assert.equal(readCoordinates(text), null, text);
});
