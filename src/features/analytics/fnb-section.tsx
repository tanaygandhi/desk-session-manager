/**
 * The Analytics F&B view: what food and drink earned, how many sessions
 * bought any, what sold most and which categories carry the menu.
 */
import { AlertTriangle, Coffee } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { formatMoney, useCurrency } from "@/lib/currency";
import { fnbStat, type AnalyticsTotals, type FnbAnalytics } from "./api";
import {
  BarRows,
  RevenueTrendCard,
  StatCardTile,
  StateCard,
  type StatCard,
} from "./analytics-parts";
import { UNCATEGORISED, type FnbCategoryTotal, type FnbItemTotal } from "./fnb";

/** a as a whole percentage of b, capped at 100; null when b is 0. */
const pctOf = (a: number, b: number) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : null);

export function FnbSection({
  fnb,
  error,
  totals,
  when,
  trendTitle,
  onRetry,
}: {
  fnb: FnbAnalytics | null;
  error: string | null;
  /** The overview's figures for the same period, for F&B's share. */
  totals: AnalyticsTotals | null;
  /** "this month", "in the last 7 days", "9 Oct". */
  when: string;
  trendTitle: string;
  onRetry: () => void;
}) {
  const cur = useCurrency();
  if (error || !fnb) {
    return (
      <StateCard icon={AlertTriangle} title="Couldn't load F&B sales" onRetry={onRetry}>
        {error ?? "Something went wrong."}
      </StateCard>
    );
  }
  if (fnb.isEmpty) {
    return (
      <StateCard icon={Coffee} title={`No food or drink sold ${when}`}>
        Sales show here once a counter sale, or a session with items on its tab, is billed.
      </StateCard>
    );
  }
  // Capped: the overview's figures come from the 5-minute rollup, so right
  // after a sale they can briefly trail the order lines.
  const share = pctOf(fnb.revenue, totals?.revenue ?? 0);
  const sessions = totals?.sessions ?? 0;
  const attach = pctOf(fnb.sessionsWithFnb, sessions);
  const tiles: StatCard[] = [
    fnbStat(fnb),
    {
      label: "Items Sold",
      value: fnb.itemsSold.toLocaleString("en-IN"),
      change: fnb.itemsChange,
    },
    {
      label: "Share of Revenue",
      value: share == null ? "—" : `${share}%`,
      change: null,
      hint: totals ? `of ${formatMoney(totals.revenue, cur)} total` : undefined,
    },
    {
      label: "Sessions with F&B",
      value: attach == null ? "—" : `${attach}%`,
      change: null,
      hint: sessions > 0 ? `${Math.min(fnb.sessionsWithFnb, sessions)} of ${sessions}` : undefined,
    },
    {
      label: "Avg F&B per Session",
      value:
        fnb.sessionsWithFnb > 0
          ? formatMoney(Math.round(fnb.tabRevenue / fnb.sessionsWithFnb), cur)
          : "—",
      change: null,
      hint: "Sessions that ordered",
    },
    {
      label: "Counter Sales",
      value: formatMoney(fnb.counterRevenue, cur),
      change: fnb.counterChange,
      hint: "Sold without a session",
    },
  ];
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((stat) => (
          <StatCardTile key={stat.label} stat={stat} />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <TopItemsCard items={fnb.topItems} />
        <CategoryCard categories={fnb.categories} total={fnb.revenue} />
      </div>
      <RevenueTrendCard id="byob-fnb" title={`F&B Revenue — ${trendTitle}`} data={fnb.trend} />
    </>
  );
}

export function TopItemsCard({
  items,
  title = "Top 5 Items",
}: {
  items: FnbItemTotal[];
  title?: string;
}) {
  const cur = useCurrency();
  return (
    <Card>
      <CardContent className="p-6">
        <div className="mb-4">
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="text-xs text-muted-foreground">By quantity sold</p>
        </div>
        {items.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No items sold.</p>
        ) : (
          <BarRows
            rows={items.map((item, i) => ({
              key: `${item.name}-${i}`,
              name: item.name,
              value: item.quantity,
              detail: (
                <>
                  <span className="font-medium text-foreground">{item.quantity}</span> sold ·{" "}
                  {formatMoney(item.revenue, cur)}
                </>
              ),
            }))}
          />
        )}
      </CardContent>
    </Card>
  );
}

/** Up to 6 rows: past that, the smallest fold into "Other categories". */
function topCategories(categories: FnbCategoryTotal[]): FnbCategoryTotal[] {
  if (categories.length <= 6) return categories;
  const rest = categories.slice(5);
  return [
    ...categories.slice(0, 5),
    {
      name: "Other categories",
      revenue: rest.reduce((a, c) => a + c.revenue, 0),
      quantity: rest.reduce((a, c) => a + c.quantity, 0),
    },
  ];
}

function CategoryCard({ categories, total }: { categories: FnbCategoryTotal[]; total: number }) {
  const cur = useCurrency();
  const onlyUncategorised = categories.every((c) => c.name === UNCATEGORISED);
  return (
    <Card>
      <CardContent className="p-6">
        <div className="mb-4">
          <h2 className="text-base font-semibold">Sales by Category</h2>
          <p className="text-xs text-muted-foreground">By revenue · share of F&B</p>
        </div>
        {onlyUncategorised ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Give menu items a category in Settings &gt; Menu Items to see sales by category.
          </p>
        ) : (
          <BarRows
            ranked={false}
            rows={topCategories(categories).map((c) => ({
              key: c.name,
              name: c.name,
              value: c.revenue,
              detail: (
                <>
                  <span className="font-medium text-foreground">{formatMoney(c.revenue, cur)}</span>{" "}
                  · {pctOf(c.revenue, total) ?? 0}%
                </>
              ),
            }))}
          />
        )}
      </CardContent>
    </Card>
  );
}
