import { FileCheck2, History, ShieldCheck } from "lucide-react";

import { InkSwatches } from "@/components/brand/ink-swatches";
import { PaperGrain, PrintTexture } from "@/components/brand/print-texture";
import { Showcase } from "@/components/brand/showcase";
import { ThemeToggle } from "@/components/layout/theme-toggle";

/**
 * Auth shell — a split screen: the brand panel on the left, the form on the
 * right.
 *
 * Nested rather than a root layout, so moving between the auth screens and the
 * dashboard stays a client-side transition instead of a full page reload.
 *
 * The brand panel is hidden below `lg`. On a phone it would push the form
 * below the fold, and the point of this screen is the form.
 */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-svh flex-1 lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden p-10 text-[#2E3F47] lg:flex lg:flex-col">
        {/*
          A pastel wash, tinted from the mark's magenta rather than saturated
          with it. The error ink is the *saturated* #F40057 — at this lightness
          the panel reads as brand colour, not as a page-sized error, and no
          alert or status anywhere else uses anything this pale.
        */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(150deg, #FFF1F5 0%, #FBD9E5 42%, #F6C7DA 72%, #EFD7E8 100%)",
          }}
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -top-24 -left-20 size-72 rounded-full blur-3xl"
          style={{ background: "rgba(244,0,87,0.10)" }}
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -right-24 -bottom-28 size-96 rounded-full blur-3xl"
          style={{ background: "rgba(251,203,85,0.28)" }}
          aria-hidden="true"
        />

        {/* Photographs first, then the ink screen over them, so the halftone
            reads as printed *onto* the picture rather than floating beside it.
            Both layers sit under the copy. */}
        <Showcase />
        <PrintTexture className="opacity-[0.32]" />
        <PaperGrain className="opacity-[0.12]" />

        {/* A soft light bed under the copy. The halftone is deliberately
            full-bleed, but text sitting directly on a dot screen loses
            crispness — this lifts the reading area without flattening the
            texture at the edges, where it does the work. */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(58% 50% at 32% 54%, rgba(255,255,255,0.62), transparent 72%)",
          }}
          aria-hidden="true"
        />

        {/* The mark lives with the form now, so this panel is message and
            texture only: copy centred, footer pinned bottom. */}
        <div className="relative flex flex-1 flex-col">
          <div className="flex max-w-lg flex-1 flex-col justify-center py-10">
            <InkSwatches />

            <h2 className="mt-6 text-[2.6rem] leading-[1.08] font-bold tracking-tight text-balance">
              Every sale, every peso, accounted for.
            </h2>
            <p className="mt-4 max-w-md text-[0.95rem] leading-relaxed text-[#2E3F47]/70">
              Quotes priced from the catalogue, invoices numbered from your BIR
              booklets, and a tax figure you can trace back to the transactions
              behind it.
            </p>

            {/*
              One icon per point rather than three identical ticks: the icon
              should say which promise it is, and each wears the ink whose job
              it maps to — cyan for the engine, yellow for the audit trail, key
              for the paperwork.
            */}
            <ul className="mt-10 flex flex-col gap-4">
              {[
                {
                  icon: ShieldCheck,
                  tint: "bg-[#2195F2]/15 text-[#0065B5]",
                  text: "Prices calculated on the server, never in the browser",
                },
                {
                  icon: History,
                  tint: "bg-[#FBCB55]/30 text-[#8A6200]",
                  text: "Every price and tax change dated, audited, reversible",
                },
                {
                  icon: FileCheck2,
                  tint: "bg-[#2E3F47]/12 text-[#2E3F47]",
                  text: "BIR-ready records, built for non-VAT filing",
                },
              ].map((point) => (
                <li key={point.text} className="flex items-center gap-3">
                  <span
                    className={`flex size-8 shrink-0 items-center justify-center rounded-[10px] ${point.tint}`}
                    aria-hidden="true"
                  >
                    <point.icon className="size-4" />
                  </span>
                  <span className="text-[0.85rem] text-[#2E3F47]/80">
                    {point.text}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <p className="text-xs text-[#2E3F47]/50">
            Daraga, Albay · Non-VAT, percentage tax
          </p>
        </div>
      </aside>

      <main className="relative flex flex-col items-center justify-center bg-background p-6">
        <div className="absolute top-5 right-5">
          <ThemeToggle />
        </div>

        <div className="w-full max-w-[25rem]">{children}</div>

        <p className="absolute bottom-5 text-xs text-muted-foreground">
          Authorised users only. Activity is recorded.
        </p>
      </main>
    </div>
  );
}
