import type { Metadata, Viewport } from "next";
import { Overpass } from "next/font/google";
import Link from "next/link";
import { DesktopNav, MobileTabBar } from "@/components/layout/AppNav";
import InstallPrompt from "@/components/layout/InstallPrompt";
import LiveStatusPill from "@/components/layout/LiveStatusPill";
import OfflineIndicator from "@/components/layout/OfflineIndicator";
import ThemeToggle from "@/components/layout/ThemeToggle";
import WelcomeSheet from "@/components/layout/WelcomeSheet";
import { ThemeProvider } from "@/components/layout/theme-provider";
import { ConditionsProvider } from "@/components/providers/ConditionsProvider";
import { DatasetProvider } from "@/components/providers/DatasetProvider";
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
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#121417" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={overpass.variable}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: TEXT_SIZE_SCRIPT }} />
      </head>
      <body className="flex min-h-dvh flex-col pb-[calc(3.75rem+env(safe-area-inset-bottom))] font-sans antialiased md:pb-0">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <IdentityProvider>
            <ConditionsProvider>
              <DatasetProvider>
                <TripProvider>
                  <OfflineIndicator />
                  <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
                    <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-4 px-4">
                      <Link href="/" className="inline-flex min-h-11 items-center text-lg font-extrabold tracking-tight">
                        Komyut ta Bai
                      </Link>
                      <div className="flex items-center gap-3">
                        <DesktopNav />
                        <LiveStatusPill />
                        <ThemeToggle />
                      </div>
                    </div>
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
        </ThemeProvider>
      </body>
    </html>
  );
}
