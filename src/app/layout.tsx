import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import { Toaster } from "@/components/ui/sonner";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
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
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <Toaster richColors position="top-right" />
      </body>
    </html>
  );
}
