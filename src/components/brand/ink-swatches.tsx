/** The four process inks as swatches — the palette, stated plainly. */
export function InkSwatches() {
  const inks: { name: string; hex: string }[] = [
    { name: "Cyan", hex: "#2195F2" },
    { name: "Magenta", hex: "#F40057" },
    { name: "Yellow", hex: "#FBCB55" },
    { name: "Key", hex: "#27353B" },
  ];

  return (
    <div className="flex items-center gap-2" aria-hidden="true">
      {inks.map((ink) => (
        <span
          key={ink.name}
          title={ink.name}
          className="size-4 rounded-[5px] ring-1 ring-white/60"
          style={{ backgroundColor: ink.hex }}
        />
      ))}
      <span className="ml-1 text-[0.65rem] font-medium tracking-wide text-[#2E3F47]/50">
        Four inks, one system
      </span>
    </div>
  );
}
