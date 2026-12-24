import type { Metadata, Viewport } from "next";
import { Bungee, Overpass } from "next/font/google";
import Link from "next/link";
import { DesktopNav, MobileTabBar } from "@/components/layout/AppNav";
import InstallPrompt from "@/components/layout/InstallPrompt";
import LiveStatus from "@/components/layout/LiveStatus";
import OfflineIndicator from "@/components/layout/OfflineIndicator";
import ThemeToggle from "@/components/layout/ThemeToggle";
import WelcomeSheet from "@/components/layout/WelcomeSheet";
import { ThemeProvider } from "@/components/layout/theme-provider";
import { ConditionsProvider } from "@/components/providers/ConditionsProvider";
import { DatasetProvider } from "@/components/providers/DatasetProvider";
import { MotionProvider } from "@/components/providers/MotionProvider";
import { IdentityProvider } from "@/components/providers/IdentityProvider";
import { TripProvider } from "@/components/providers/TripProvider";
import TripBar from "@/components/trip/TripBar";
import TripDialogs from "@/components/trip/TripDialogs";
import { TEXT_SIZE_SCRIPT } from "@/lib/text-size-script";
import "./globals.css";

const overpass = Overpass({
  subsets: ["latin"],
  variable: "--font-overpass",
  display: "swap",
});

// Drawn from vertical street signs; used for titles and the jeepney's signboard.
const bungee = Bungee({ weight: "400", subsets: ["latin"], variable: "--font-bungee", display: "swap" });

export const metadata: Metadata = {
  title: "Komyut ta Bai",
  description:
    "Multimodal transit planner for Metro Cebu with commuter-reported, verified live conditions.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    title: "Komyut ta Bai",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f1f3f6" },
    { media: "(prefers-color-scheme: dark)", color: "#0c0f15" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${overpass.variable} ${bungee.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: TEXT_SIZE_SCRIPT }} />
      </head>
      <body className="flex min-h-dvh flex-col pb-[calc(5.5rem+env(safe-area-inset-bottom))] font-sans antialiased md:pb-0">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <MotionProvider>
          <IdentityProvider>
            <ConditionsProvider>
              <DatasetProvider>
                <TripProvider>
                  <OfflineIndicator />
                  <header className="sticky top-0 z-30 bg-background">
                    <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 px-4 md:px-6">
                      <Link href="/" className="inline-flex min-h-11 items-center font-sign text-lg">
                        Komyut ta Bai
                      </Link>
                      <div className="flex items-center gap-3">
                        <DesktopNav />
                        <LiveStatus />
                        <ThemeToggle />
                      </div>
                    </div>
                    <div className="pinstripe" aria-hidden="true" />
                    <TripBar />
                  </header>
                  {children}
                  <MobileTabBar />
                  <InstallPrompt />
                  <TripDialogs />
                  <WelcomeSheet />
                </TripProvider>
              </DatasetProvider>
            </ConditionsProvider>
          </IdentityProvider>
          </MotionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
