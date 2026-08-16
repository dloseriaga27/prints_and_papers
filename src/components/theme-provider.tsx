"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

/**
 * Theme provider.
 *
 * `attribute="class"` matches the `.dark` selector the CSS variables are keyed
 * on, and `disableTransitionOnChange` stops every coloured surface animating at
 * once when the theme flips, which reads as a flash rather than a transition.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  );
}
