// The Kenyan flag, and its stripes in the flag's own proportions (6 : 1 : 6 : 1 : 6).
// Decoration only: HakiLens is not a government site, and the header strip and footer say so.
import clsx from "clsx";

export function FlagImage({ alt, className }: { alt: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/kenya-flag.svg" alt={alt} width={24} height={18} className={clsx("h-[18px] w-6 shrink-0 rounded-[2px]", className)} />;
}

export function FlagStripes({ className }: { className?: string }) {
  return (
    <div aria-hidden className={clsx("flex flex-col [print-color-adjust:exact] *:min-h-px", className)}>
      <span className="flex-[6] bg-flag-black" />
      <span className="flex-1 bg-white" />
      <span className="flex-[6] bg-flag-red" />
      <span className="flex-1 bg-white" />
      <span className="flex-[6] bg-flag-green" />
    </div>
  );
}
