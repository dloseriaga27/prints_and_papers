import Image from "next/image";

/**
 * Photographs of the shop's work, behind the login panel.
 *
 * **To add your own:** drop the files into `public/brand/` and list them below.
 * Until then the array is empty and only the gradient and halftone show — the
 * panel is designed to look finished either way, so there is never a broken
 * image or a grey placeholder box on the sign-in screen.
 *
 * Guidance for the files:
 *   - landscape, roughly 1200×900 or larger
 *   - photos of finished work — tarpaulins, mugs, shirts, ID cards
 *   - `.jpg` is fine; Next.js re-encodes and sizes them
 */
const SHOWCASE: { src: string; alt: string }[] = [
  // { src: "/brand/tarpaulin.jpg", alt: "" },
  // { src: "/brand/mugs.jpg", alt: "" },
  // { src: "/brand/shirts.jpg", alt: "" },
];

export function Showcase() {
  if (SHOWCASE.length === 0) {
    return null;
  }

  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      <div className="grid h-full grid-cols-2 gap-3 p-3 opacity-[0.18]">
        {SHOWCASE.slice(0, 4).map((photo, index) => (
          <div
            key={photo.src}
            className={
              // The first photo spans both columns, so the collage does not
              // read as a uniform grid of thumbnails.
              index === 0
                ? "relative col-span-2 overflow-hidden rounded-card"
                : "relative overflow-hidden rounded-card"
            }
          >
            <Image
              src={photo.src}
              alt=""
              fill
              // Decorative and behind a wash, so quality can drop for weight.
              quality={60}
              sizes="(min-width: 1024px) 50vw, 100vw"
              className="object-cover"
              priority={false}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
