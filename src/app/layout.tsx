import type { Metadata, Viewport } from "next";
import { Archivo, Instrument_Serif } from "next/font/google";
import { Suspense } from "react";
import { Account } from "@/components/account";
import { CurrentHeader, CurrentTabBar, Header, TabBar } from "@/components/nav";
import "./globals.css";

// Archivo's width axis gives the narrow numerals used for distances and dates.
const sans = Archivo({ variable: "--font-archivo", subsets: ["latin", "latin-ext"], axes: ["wdth"] });
const serif = Instrument_Serif({ variable: "--font-instrument", subsets: ["latin", "latin-ext"], weight: "400", style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: { default: "Artify: what am I looking at?", template: "%s | Artify" },
  description:
    "Point your camera at a landmark or artwork and learn its story. UNESCO World Heritage Sites and thousands of famous buildings, paintings and sculptures.",
  applicationName: "Artify",
  appleWebApp: { capable: true, title: "Artify", statusBarStyle: "default" },
  icons: { icon: [{ url: "/icons/icon-32.png", sizes: "32x32" }, { url: "/icons/icon-96.png", sizes: "96x96" }], apple: "/icons/apple-icon-180.png" },
};

export const viewport: Viewport = {
  themeColor: "#ecedea",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const account = (
    <Suspense fallback={<span className="h-9 w-16" />}>
      <Account />
    </Suspense>
  );
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-paper focus:px-3 focus:py-2">
          Skip to content
        </a>
        <Suspense fallback={<Header account={account} pathname={null} />}>
          <CurrentHeader account={account} />
        </Suspense>
        <main id="main" className="flex-1 pb-24 md:pb-12">
          {children}
        </main>
        <footer className="hidden border-t border-line py-6 text-center text-label text-muted md:block">
          Descriptions from Wikipedia and photos from Wikimedia Commons, under their authors&apos; licenses. Data from Wikidata.
        </footer>
        <Suspense fallback={<TabBar pathname={null} />}>
          <CurrentTabBar />
        </Suspense>
      </body>
    </html>
  );
}
