import { type CardPricing, type PlayerTable } from "./engine";

/**
 * An Updated Pricing System card's prices as staff read them on the price
 * board: one row per player count, regular then happy hours.
 */

function blocksText(blocks: Record<string, number>, currency: string): string {
  return Object.entries(blocks)
    .map(([m, p]) => ({ m: Number(m), p }))
    .sort((a, b) => b.m - a.m)
    .map(({ m, p }) => `${currency}${p}/${m === 60 ? "hr" : `${m} min`}`)
    .join(" · ");
}

function rows(table: PlayerTable | null | undefined): [string, Record<string, number>][] {
  return Object.entries(table ?? {}).sort(([a], [b]) => Number(a) - Number(b));
}

const playersLabel = (n: string, count: number) =>
  count <= 1 ? "" : n === "1" ? "1 player" : `${n} players`;

export function PriceTable({ pricing, currency }: { pricing: CardPricing; currency: string }) {
  if (pricing.flat) {
    return (
      <p className="text-sm">
        <span className="text-2xl font-semibold tracking-tight">
          {currency}
          {pricing.flat}
        </span>{" "}
        <span className="text-xs text-muted-foreground">per session</span>
      </p>
    );
  }
  const regular = rows(pricing.regular);
  const happy = rows(pricing.happy);
  return (
    <dl className="space-y-1 text-xs">
      {regular.map(([n, b]) => (
        <div key={`r${n}`} className="flex gap-2">
          <dt className="w-16 shrink-0 text-muted-foreground">
            {playersLabel(n, regular.length) || "Price"}
          </dt>
          <dd className="font-medium tabular-nums">{blocksText(b, currency)}</dd>
        </div>
      ))}
      {happy.length > 0 && (
        <div className="pt-1 text-emerald-800 dark:text-emerald-300">
          <div className="font-semibold">Happy hours</div>
          {happy.map(([n, b]) => (
            <div key={`h${n}`} className="flex gap-2">
              <dt className="w-16 shrink-0 opacity-80">
                {playersLabel(n, happy.length) || "Price"}
              </dt>
              <dd className="font-medium tabular-nums">{blocksText(b, currency)}</dd>
            </div>
          ))}
        </div>
      )}
      {pricing.minMinutes ? (
        <p className="pt-1 text-muted-foreground">At least {pricing.minMinutes} min is charged.</p>
      ) : null}
    </dl>
  );
}
