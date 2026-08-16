"use client";

import { useId } from "react";

import { cn } from "@/lib/utils";

/**
 * The Prints and Papers mark.
 *
 * Four separated tiles, one per process ink — P (magenta), P (cyan), B (key),
 * K (yellow) — which is where the whole colour system comes from. See
 * `src/config/brand.ts`.
 *
 * The gap between the tiles is part of the mark, so nothing here fills the
 * middle: on a coloured surface the panel shows through, exactly as it does in
 * the supplied artwork.
 *
 * Gradient ids come from `useId` rather than being hard-coded. Two marks on one
 * page would otherwise declare the same ids, and every instance would paint
 * from the first one — which, if that first mark sits inside a `display: none`
 * container, renders the others with no colour at all. That is a client hook,
 * hence the directive; the component is otherwise static.
 */

/** Tile geometry: four 86-unit squares with an 11-unit gutter, in a 183 box. */
const TILE = 86;
const FAR = 97;
const RADIUS = 24;

/**
 * The letters were drawn for 90-unit quadrants at the old origins, so each is
 * mapped onto its new 86-unit tile rather than redrawn.
 */
const SCALE = TILE / 90;

const PLACE = {
  topLeft: `scale(${SCALE})`,
  topRight: `translate(${FAR} 0) scale(${SCALE}) translate(-93 0)`,
  bottomLeft: `translate(0 ${FAR}) scale(${SCALE}) translate(0 -93)`,
  bottomRight: `translate(${FAR} ${FAR}) scale(${SCALE}) translate(-93 -93)`,
} as const;

export function LogoMark({ className }: { className?: string }) {
  const id = useId();
  const magenta = `pnp-m-${id}`;
  const cyan = `pnp-c-${id}`;
  const key = `pnp-k-${id}`;
  const yellow = `pnp-y-${id}`;

  return (
    <svg
      viewBox="0 0 183 183"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("size-8 shrink-0", className)}
      role="img"
      aria-label="Prints and Papers"
    >
      {/* P — magenta */}
      <rect width={TILE} height={TILE} rx={RADIUS} fill={`url(#${magenta})`} />
      <path
        transform={PLACE.topLeft}
        d="M44.7011 30C52.3025 30 57 34.2353 57 40.9853C57 48 52.0463 52.3676 44.1459 52.3676H40.2171V58C40.2171 59.1046 39.3217 60 38.2171 60H35C33.8954 60 33 59.1046 33 58V32C33 30.8954 33.8954 30 35 30H44.7011ZM44.573 45.8382C47.7331 45.8382 49.8256 43.9412 49.8256 40.9853C49.8256 38.2941 47.7331 36.5294 44.573 36.5294H40.2171V45.8382H44.573Z"
        fill="white"
      />

      {/* P — cyan */}
      <rect
        x={FAR}
        width={TILE}
        height={TILE}
        rx={RADIUS}
        fill={`url(#${cyan})`}
      />
      <path
        transform={PLACE.topRight}
        d="M137.701 30C145.302 30 150 34.2353 150 40.9853C150 48 145.046 52.3676 137.146 52.3676H133.217V58C133.217 59.1046 132.322 60 131.217 60H128C126.895 60 126 59.1046 126 58V32C126 30.8954 126.895 30 128 30H137.701ZM137.573 45.8382C140.733 45.8382 142.826 43.9412 142.826 40.9853C142.826 38.2941 140.733 36.5294 137.573 36.5294H133.217V45.8382H137.573Z"
        fill="white"
      />

      {/* B — key */}
      <rect
        y={FAR}
        width={TILE}
        height={TILE}
        rx={RADIUS}
        fill={`url(#${key})`}
      />
      <path
        transform={PLACE.bottomLeft}
        d="M52.4983 137.559C56.1809 138.353 58 141.441 58 144.662C58 149.647 53.9625 153 47.1741 153H34C32.8954 153 32 152.105 32 151V125C32 123.895 32.8954 123 34 123H46.2867C52.8532 123 56.6689 126.088 56.6689 130.985C56.6689 133.765 55.116 136.632 52.4983 137.559ZM45.1331 129.088H39.4983V135.353H45.1331C47.9727 135.353 49.5256 133.941 49.5256 132C49.5256 130.103 48.0171 129.088 45.1331 129.088ZM46.198 146.824C49.3038 146.824 50.6792 145.456 50.6792 143.691C50.6792 141.838 49.1263 140.779 46.3311 140.779H39.4983V146.824H46.198Z"
        fill="white"
      />

      {/* K — yellow */}
      <rect
        x={FAR}
        y={FAR}
        width={TILE}
        height={TILE}
        rx={RADIUS}
        fill={`url(#${yellow})`}
      />
      <path
        transform={PLACE.bottomRight}
        d="M145.836 153C144.218 153 142.7 152.217 141.762 150.899L135.284 141.794L130.903 146.912V151C130.903 152.105 130.008 153 128.903 153H125.5C124.395 153 123.5 152.105 123.5 151V125C123.5 123.895 124.395 123 125.5 123H128.903C130.008 123 130.903 123.895 130.903 125V136.765L141.279 124.734C142.229 123.633 143.611 123 145.065 123H147.168C148.88 123 149.801 125.011 148.683 126.307L140.19 136.147L150.178 149.82C151.143 151.142 150.199 153 148.562 153H145.836Z"
        fill="white"
      />

      {/*
        Gradients are in objectBoundingBox units, so each one is relative to its
        own tile. With user-space coordinates they would have to be re-derived
        every time the geometry moved.
      */}
      <defs>
        <linearGradient id={magenta} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0.1875" stopColor="#F40057" />
          <stop offset="1" stopColor="#8F0033" />
        </linearGradient>
        <linearGradient id={cyan} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0.1875" stopColor="#2195F2" />
          <stop offset="1" stopColor="#0065B5" />
        </linearGradient>
        <linearGradient id={key} x1="1" y1="0" x2="0" y2="1">
          <stop stopColor="#455A64" />
          <stop offset="1" stopColor="#27353B" />
        </linearGradient>
        <linearGradient id={yellow} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#D79903" />
          <stop offset="0.783654" stopColor="#FBCB55" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/** Mark plus wordmark, for the sidebar header and the login page. */
export function Logo({
  className,
  markClassName,
}: {
  className?: string;
  markClassName?: string;
}) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <LogoMark className={markClassName} />
      <span className="flex min-w-0 flex-col leading-none">
        <span className="truncate text-[0.95rem] font-semibold tracking-tight">
          Prints <span className="text-muted-foreground">and</span> Papers
        </span>
        <span className="truncate text-[0.68rem] tracking-wide text-muted-foreground">
          P&amp;P by K
        </span>
      </span>
    </span>
  );
}
