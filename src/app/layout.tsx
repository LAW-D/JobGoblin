import { SITE_URL } from "@/lib/site";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { cookies } from "next/headers";
import "@/styles/tokens.css";
import "@/styles/base.css";
import "@/styles/controls.css";
import { Polish } from "@/components/ui/Polish";
import { LegacyLinks } from "@/components/LegacyLinks";
import { isAccent } from "@/lib/accents";

const gabarito = localFont({
  src: [{ path: "./fonts/gabarito-latin-500-normal.woff2", weight: "500" }, { path: "./fonts/gabarito-latin-700-normal.woff2", weight: "700" }, { path: "./fonts/gabarito-latin-800-normal.woff2", weight: "800" }],
  variable: "--font-gabarito", display: "swap",
});
const instrument = localFont({
  src: [{ path: "./fonts/instrument-sans-latin-400-normal.woff2", weight: "400" }, { path: "./fonts/instrument-sans-latin-500-normal.woff2", weight: "500" }, { path: "./fonts/instrument-sans-latin-600-normal.woff2", weight: "600" }, { path: "./fonts/instrument-sans-latin-700-normal.woff2", weight: "700" }],
  variable: "--font-instrument", display: "swap",
});

const SITE = SITE_URL;

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "JobGoblin: swipe right on your first job", template: "%s · JobGoblin" },
  description: "Swipe right on real part-time jobs, internships and summer work near you. JobGoblin matches high school and college students to jobs, and Gobby, an AI career coach, gets every application ready.",
  applicationName: "JobGoblin",
  openGraph: { type: "website", siteName: "JobGoblin", title: "JobGoblin: swipe right on your first job", description: "Real jobs near you, one card at a time. Save the ones you like and Gobby gets the application ready.", url: "/" },
  twitter: { card: "summary_large_image" },
};
export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#fbfaf6" }, { media: "(prefers-color-scheme: dark)", color: "#141613" }],
  width: "device-width", initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const jar = await cookies();
  const theme = jar.get("jg-theme")?.value, accent = jar.get("jg-accent")?.value;
  return (
    <html lang="en" data-theme={theme === "light" || theme === "dark" ? theme : undefined} data-accent={isAccent(accent) && accent !== "green" ? accent : undefined} className={`${gabarito.variable} ${instrument.variable}`}>
      <body>{children}<Polish /><LegacyLinks /></body>
    </html>
  );
}
