/**
 * The plan's mark: a metal squircle -- bronze for Free, silver for Delta, gold
 * for Sigma -- with the tier's glyph cut into it (a ring, Δ, Σ), drawn as
 * paths so it looks the same everywhere. Purely decorative; pair it with the
 * plan's name in text.
 */
import { useId } from "react";

import { cn } from "@/lib/utils";

import { type PlanCode } from "./plans";

const METALS: Record<PlanCode, { stops: [string, string, string]; ink: string; rim: string }> = {
  free: { stops: ["#F2C9A0", "#C1824F", "#8A5530"], ink: "#4A2812", rim: "#6E4222" },
  delta: { stops: ["#FBFCFD", "#C9CFD7", "#8F98A5"], ink: "#2C333D", rim: "#79828F" },
  sigma: { stops: ["#FFF1B8", "#E8B93E", "#A8761A"], ink: "#4A3204", rim: "#8A6212" },
};

/** A 24-unit squircle (continuous-curvature rounded square). */
const SQUIRCLE = "M12 .5C20.6.5 23.5 3.4 23.5 12S20.6 23.5 12 23.5.5 20.6.5 12 3.4.5 12 .5Z";

function Glyph({ code, ink }: { code: PlanCode; ink: string }) {
  const common = {
    fill: "none",
    stroke: ink,
    strokeWidth: 2.1,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  if (code === "sigma") return <path d="M16.2 7.2H8.4l4.3 4.8-4.3 4.8h7.8" {...common} />;
  if (code === "delta") return <path d="M12 7 17 16.6H7Z" {...common} />;
  return <circle cx="12" cy="12" r="4.2" {...common} />;
}

export function TierBadge({
  code,
  size = 20,
  className,
}: {
  code: PlanCode;
  size?: number;
  className?: string;
}) {
  const id = useId().replace(/:/g, "");
  const m = METALS[code] ?? METALS.free;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden
      className={cn("shrink-0 drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.25)]", className)}
    >
      <defs>
        <linearGradient id={`m${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={m.stops[0]} />
          <stop offset=".55" stopColor={m.stops[1]} />
          <stop offset="1" stopColor={m.stops[2]} />
        </linearGradient>
        <linearGradient id={`h${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".55" />
          <stop offset=".5" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={SQUIRCLE} fill={`url(#m${id})`} stroke={m.rim} strokeWidth=".75" />
      <path d={SQUIRCLE} fill={`url(#h${id})`} />
      <Glyph code={code} ink={m.ink} />
    </svg>
  );
}
