/**
 * The Prints and Papers colour system.
 *
 * The logo is a CMYK grid — one quadrant per process ink — so the interface uses
 * the same four inks, with the same meanings a press would give them:
 *
 *   C  cyan     the primary. Actions, links, the active nav item, series 1.
 *   M  magenta  **reserved for errors and unsuccessful transactions.** It is a
 *               status colour and is never used as a chart series or an accent,
 *               so that seeing magenta anywhere in the app means one thing.
 *   Y  yellow   warnings and things awaiting attention.
 *   K  key      ink. Text, axes, borders, and the dark surfaces.
 *
 * Green (success) and violet are mixes rather than imports — C+Y and C+M — which
 * is how a press would make them, and keeps the palette closed.
 *
 * Every chart colour below was checked with the dataviz validator against both
 * surfaces: lightness band, chroma floor, colour-blind separation, normal-vision
 * separation, and contrast. Do not hand-edit these without re-running it.
 */

/** The four process inks, as they appear in the logo. */
export const INK = {
  cyan: { base: "#2195F2", deep: "#0065B5" },
  magenta: { base: "#F40057", deep: "#8F0033" },
  yellow: { base: "#FBCB55", deep: "#D79903" },
  key: { base: "#455A64", deep: "#27353B" },
} as const;

/**
 * Chart series colours, in fixed assignment order. Magenta is absent by design.
 *
 * Order matters: it is chosen so adjacent slots stay separable under
 * deuteranopia and protanopia. Cyan and violet sit apart because they collide
 * even for full-colour vision.
 */
export const CHART_SERIES_LIGHT = [
  "#0079D6", // cyan
  "#1F7A45", // green  (C+Y)
  "#7B36C7", // violet (C+M)
  "#B07D00", // yellow
] as const;

export const CHART_SERIES_DARK = [
  "#2E96EC",
  "#2E9E63",
  "#9B6BE0",
  "#BC8A00",
] as const;

/** Anything beyond the four slots folds into this, never a generated hue. */
export const CHART_OTHER_LIGHT = "#94A3AC";
export const CHART_OTHER_DARK = "#6B7C85";

export type ChartSeriesIndex = 0 | 1 | 2 | 3;
