import type { NavAccent } from "@/config/navigation";

/**
 * The sidebar's inks, straight off the press.
 *
 * The logo is a four-quadrant CMYK grid and the interface uses the same four
 * process inks, so the navigation is coloured from them rather than from a
 * decorative palette:
 *
 * | Accent   | Ink       | Mix                        |
 * | -------- | --------- | -------------------------- |
 * | `cyan`   | **C**     | cyan                       |
 * | `violet` | **C + M** | cyan over magenta          |
 * | `green`  | **C + Y** | cyan over yellow           |
 * | `key`    | **K**     | key (black)                |
 *
 * **Magenta and yellow are not spent here, and that is deliberate.** In this
 * system magenta means an error and yellow means something needs attention. A
 * permanently magenta sidebar entry would teach people to ignore the one colour
 * that must never be ignored, and a yellow one would cry wolf on every page
 * load. So the sidebar uses cyan, both of its press mixes, and key — every
 * colour CMYK can make without borrowing the two that carry a meaning.
 *
 * Class strings are written out in full because Tailwind resolves them at build
 * time; a template literal would produce a class that does not exist.
 */

export type AccentClasses = {
  /** Icon tile when the item is not active. */
  idle: string;
  /** Icon tile when it is. */
  active: string;
  /** Row background and text for the active item. */
  row: string;
  /** The section heading above the group. */
  heading: string;
};

export const NAV_ACCENTS: Record<NavAccent, AccentClasses> = {
  cyan: {
    idle: "bg-ink-cyan-soft text-ink-cyan group-hover:bg-ink-cyan group-hover:text-white",
    active: "bg-ink-cyan text-white shadow-accent",
    row: "bg-ink-cyan-soft/70 text-ink-cyan",
    heading: "text-ink-cyan/70",
  },
  violet: {
    idle: "bg-violet-soft text-violet group-hover:bg-violet group-hover:text-white",
    active: "bg-violet text-white",
    row: "bg-violet-soft/70 text-violet",
    heading: "text-violet/70",
  },
  green: {
    idle: "bg-success-soft text-success group-hover:bg-success group-hover:text-white",
    active: "bg-success text-white",
    row: "bg-success-soft/70 text-success",
    heading: "text-success/70",
  },
  key: {
    idle: "bg-ink-key-soft text-ink-key group-hover:bg-ink-key group-hover:text-background",
    active: "bg-ink-key text-background",
    row: "bg-ink-key-soft/70 text-foreground",
    heading: "text-ink-key/70",
  },
};
