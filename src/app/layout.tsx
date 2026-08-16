import type { Metadata } from "next";
import { Geist_Mono, Plus_Jakarta_Sans } from "next/font/google";

import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";

import "./globals.css";

/**
 * Plus Jakarta Sans, the reference shell's typeface. Loaded through
 * `next/font` so it is self-hosted and preloaded — no render-blocking request
 * to Google, and no flash of fallback text.
 */
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Prints and Papers",
    template: "%s | Prints and Papers",
  },
  description: "Business management system for Prints and Papers.",
};

/**
 * A single root layout is deliberate: giving `(auth)` and `(dashboard)` their
 * own root layouts would make every navigation between them a full page reload.
 *
 * No session is read here. Authentication checks belong next to the data (see
 * `src/lib/auth/dal.ts`) — a layout does not re-render on navigation and cannot
 * prevent nested segments from rendering.
 */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: next-themes sets the theme class on <html>
    // before React hydrates, so the server and client markup differ here by
    // design. It suppresses the warning for this element only.
    <html
      lang="en"
      suppressHydrationWarning
      className={`${jakarta.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider>
          {children}
          <Toaster richColors position="top-right" />
        </ThemeProvider>
      </body>
    </html>
  );
}
