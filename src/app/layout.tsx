import type { Metadata, Viewport } from "next";
import { Bagel_Fat_One, Figtree } from "next/font/google";
import "./globals.css";
import { Splash } from "@/components/splash";

const figtree = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
  weight: ["400", "600", "700"],
});

const bagel = Bagel_Fat_One({
  variable: "--font-bagel",
  subsets: ["latin"],
  weight: "400",
});

export const metadata: Metadata = {
  title: "Squadle",
  description: "Shared schedule with the squad.",
  appleWebApp: { title: "Squadle", capable: true, statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1D2B53",
};

/**
 * Runs at the top of <body>, before anything paints: a later load in the same session hides the
 * splash at once (globals.css); the first one marks the session.
 */
const SPLASH_SCRIPT = `try{if(sessionStorage.getItem("sq-splash"))document.documentElement.dataset.splash="seen";else sessionStorage.setItem("sq-splash","1")}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: SPLASH_SCRIPT marks <html> before React takes over
    <html lang="en" className={`${figtree.variable} ${bagel.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full">
        <script dangerouslySetInnerHTML={{ __html: SPLASH_SCRIPT }} />
        <Splash />
        {children}
      </body>
    </html>
  );
}
