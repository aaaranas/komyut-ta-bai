import withSerwist from "@serwist/next";
import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";
/** Hosts the maps load from; see src/lib/basemaps.ts and src/lib/google-traffic.ts. */
const TILE_HOSTS = [
  "https://tile.openstreetmap.org https://tiles.openfreemap.org https://server.arcgisonline.com",
  ...(process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ? ["https://tile.googleapis.com"] : []),
].join(" ");

/**
 * Pages are static, so scripts can't carry per-request nonces; Next.js and the
 * theme script need 'unsafe-inline'. Everything else is limited to this site,
 * the map tile hosts, and Google's sign-in redirect.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${TILE_HOSTS}`,
  "font-src 'self' data:",
  `connect-src 'self' ${TILE_HOSTS}${dev ? " ws:" : ""}`,
  "worker-src 'self' blob:",
  "form-action 'self' https://accounts.google.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Every image is a static icon, so the optimizer endpoint stays off.
  images: { unoptimized: true },
  turbopack: {},
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "geolocation=(self), screen-wake-lock=(self), camera=(), microphone=()" },
        ...(dev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]),
      ],
    },
  ],
  redirects: async () => [{ source: "/privacy", destination: "/me", permanent: true }],
};

export default withSerwist({
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
  cacheOnNavigation: true,
  reloadOnOnline: true,
  // The street scene is decoration, so it never costs anyone data up front.
  exclude: [
    /street-scene/,
    ({ asset }) => asset.name.endsWith(".js") && asset.source.source().includes("THREE."),
    /\.map$/,
    /^manifest.*\.js$/,
  ],
  globPublicPatterns: ["*.png", "manifest.json"],
  disable: process.env.NODE_ENV !== "production",
})(nextConfig);
