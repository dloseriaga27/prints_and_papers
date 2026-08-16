/**
 * A process-colour halftone, generated rather than loaded.
 *
 * Real four-colour printing lays each ink down as a dot screen, and rotates
 * every screen to a different angle so the dots form a rosette instead of
 * moiré. Those are the actual trade angles: yellow 0°, magenta 15°, cyan 75°,
 * black 45°. It is the most on-brand texture this business could have, and it
 * costs no image request, no bundle weight and no layout shift.
 *
 * All four inks appear here because the motif *is* the four-ink process — the
 * same reason the logo carries magenta. It stays a status colour everywhere
 * else in the app.
 */

type Screen = {
  ink: string;
  /** Trade screen angle, in degrees. */
  angle: number;
  /** Dot pitch in px. */
  pitch: number;
  /** Dot radius as a percentage of the pitch. */
  radius: number;
};

const SCREENS: Screen[] = [
  { ink: "rgba(251,203,85,0.55)", angle: 0, pitch: 13, radius: 26 },
  { ink: "rgba(244,0,87,0.28)", angle: 15, pitch: 13, radius: 22 },
  { ink: "rgba(33,149,242,0.30)", angle: 75, pitch: 13, radius: 22 },
  { ink: "rgba(39,53,59,0.16)", angle: 45, pitch: 13, radius: 16 },
];

export function PrintTexture({ className }: { className?: string }) {
  return (
    <div
      className={className}
      aria-hidden="true"
      style={{ position: "absolute", inset: 0, overflow: "hidden" }}
    >
      {SCREENS.map((screen) => (
        <div
          key={screen.angle}
          style={{
            position: "absolute",
            // Oversized and centred so the rotation cannot expose a bare
            // corner; the parent clips the overhang.
            inset: "-50%",
            backgroundImage: `radial-gradient(circle, ${screen.ink} ${screen.radius}%, transparent ${screen.radius + 1}%)`,
            backgroundSize: `${screen.pitch}px ${screen.pitch}px`,
            transform: `rotate(${screen.angle}deg)`,
            mixBlendMode: "multiply",
          }}
        />
      ))}
    </div>
  );
}

/**
 * Paper grain — a fine noise wash, so the panel reads as stock rather than as
 * flat screen colour. An inline SVG turbulence: no file, no request.
 */
export function PaperGrain({ className }: { className?: string }) {
  const noise = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3"/></filter><rect width="160" height="160" filter="url(#n)" opacity="0.55"/></svg>`;

  return (
    <div
      className={className}
      aria-hidden="true"
      style={{
        position: "absolute",
        inset: 0,
        backgroundImage: `url("data:image/svg+xml;utf8,${encodeURIComponent(noise)}")`,
        backgroundSize: "160px 160px",
        mixBlendMode: "multiply",
      }}
    />
  );
}
