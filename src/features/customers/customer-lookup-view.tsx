import { useState } from "react";
import { Search, Download, ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { formatLastVisit, maskPhone } from "@/features/customers/format";
import { toCsv } from "@/lib/csv";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  filterCustomers,
  nextSort,
  sortCustomers,
  type SortKey,
  type SortState,
} from "@/features/customers/lookup";
import { track } from "@/lib/posthog";
import {
  type CustomerRecord,
  type MembershipPlan,
  planForCustomer,
} from "@/features/membership/model";
import { useCurrency } from "@/lib/currency";

export function CustomerLookupView({
  customers,
  plans,
  onAssignPlan,
  canExport = false,
}: {
  customers: CustomerRecord[];
  plans: MembershipPlan[];
  /** Resolves true once the server has saved the change. */
  onAssignPlan: (customerId: string, planId: string | null) => Promise<boolean>;
  /** Owners and managers only: the export has every customer's full phone number. */
  canExport?: boolean;
}) {
  const cur = useCurrency();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<CustomerRecord | null>(null);

  const [sort, setSort] = useState<SortState | null>(null);

  const filtered = sortCustomers(filterCustomers(customers, query), sort);

  /** A sortable column header: shows the active direction, click to sort/flip. */
  const SortHead = ({
    label,
    sortKey,
    align = "left",
  }: {
    label: string;
    sortKey: SortKey;
    align?: "left" | "right";
  }) => {
    const active = sort?.key === sortKey;
    const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
    return (
      <TableHead
        className={cn("h-9 px-3 text-xs", align === "right" && "text-right")}
        aria-sort={!active ? "none" : sort.dir === "asc" ? "ascending" : "descending"}
      >
        <button
          type="button"
          onClick={() => setSort((cur) => nextSort(cur, sortKey))}
          className={cn(
            "inline-flex items-center gap-1 font-medium uppercase tracking-wide hover:text-foreground",
            active ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {label}
          <Icon className={cn("h-3 w-3", !active && "opacity-40")} />
        </button>
      </TableHead>
    );
  };

  const downloadAllCustomersCsv = () => {
    const rows = customers.map((c) => {
      const plan = planForCustomer(c, plans);
      return [
        c.customer_name_enc,
        c.customer_phone_enc ?? "",
        c.total_sessions ?? 0,
        c.total_spent ?? 0,
        c.loyalty_points ?? 0,
        plan?.name ?? "",
        c.last_visit ?? "",
      ];
    });
    const header = [
      "Name",
      "Phone",
      "Total Visits",
      "Total Spent",
      "Loyalty Points",
      "Membership Plan",
      "Last Visit",
    ];
    // toCsv quotes every cell and neutralises spreadsheet formulas (names come
    // from the public booking page).
    const csv = toCsv([header, ...rows]);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `customers-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    track("customers_exported", { count: customers.length });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-100 dark:bg-indigo-500/15">
            <Search className="h-5 w-5 text-indigo-600 dark:text-indigo-300" />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Search User</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Look up any customer by name or mobile number
            </p>
          </div>
        </div>
        {canExport && (
          <Button
            variant="outline"
            size="sm"
            disabled={customers.length === 0}
            onClick={downloadAllCustomersCsv}
          >
            <Download className="mr-2 h-4 w-4" />
            Download all customers
          </Button>
        )}
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name or mobile number"
          className="pl-9"
        />
      </div>

      {filtered.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            {customers.length === 0 ? "No customers yet." : "No matching customers found."}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            {filtered.length === customers.length
              ? `${customers.length} customers`
              : `${filtered.length} of ${customers.length} customers`}
          </p>
          <Card>
            <CardContent className="p-0">
              <div className="max-h-[70vh] overflow-auto">
                <Table>
                  <TableHeader className="sticky top-0 z-10 bg-card shadow-[0_1px_0_0_var(--border)]">
                    <TableRow className="hover:bg-transparent">
                      <SortHead label="Name" sortKey="name" />
                      <TableHead className="h-9 px-3 text-xs font-medium uppercase tracking-wide">
                        Phone
                      </TableHead>
                      <TableHead className="h-9 px-3 text-xs font-medium uppercase tracking-wide">
                        Plan
                      </TableHead>
                      <SortHead label="Visits" sortKey="visits" align="right" />
                      <SortHead label="Spent" sortKey="spent" align="right" />
                      <SortHead label="Points" sortKey="points" align="right" />
                      <TableHead className="h-9 px-3 text-xs font-medium uppercase tracking-wide">
                        Last visit
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((c) => (
                      <TableRow
                        key={c.id}
                        tabIndex={0}
                        onClick={() => setSelected(c)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelected(c);
                          }
                        }}
                        className="cursor-pointer even:bg-muted/30 focus-visible:bg-muted focus-visible:outline-none"
                      >
                        <TableCell className="max-w-[16rem] truncate px-3 py-2 font-medium">
                          {c.customer_name_enc}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-2 tabular-nums text-muted-foreground">
                          {maskPhone(c.customer_phone_enc)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-2">
                          {c.plan_name ?? <span className="text-muted-foreground">—</span>}
                        </TableCell>
                        <TableCell className="px-3 py-2 text-right tabular-nums">
                          {c.total_sessions ?? 0}
                        </TableCell>
                        <TableCell className="px-3 py-2 text-right tabular-nums">
                          {cur}
                          {(c.total_spent ?? 0).toLocaleString("en-IN")}
                        </TableCell>
                        <TableCell className="px-3 py-2 text-right tabular-nums">
                          {c.loyalty_points ?? 0}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                          {formatLastVisit(c.last_visit)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="sm:max-w-lg">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>{selected.customer_name_enc}</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-1">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  {[
                    ["Phone", maskPhone(selected.customer_phone_enc)],
                    ["Last visit", formatLastVisit(selected.last_visit)],
                    ["Total visits", String(selected.total_sessions ?? 0)],
                    ["Total spent", `${cur}${selected.total_spent ?? 0}`],
                    ["Loyalty points", `${selected.loyalty_points ?? 0} pts`],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-lg border border-border bg-muted/40 p-3">
                      <div className="text-xs uppercase tracking-wider text-muted-foreground">
                        {k}
                      </div>
                      <div className="mt-0.5 font-medium tabular-nums">{v}</div>
                    </div>
                  ))}
                </div>
                <div className="space-y-1.5">
                  <Label>Membership plan</Label>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant={selected.active_membership_id ? "outline" : "default"}
                      onClick={async () => {
                        if (await onAssignPlan(selected.id, null))
                          setSelected({ ...selected, active_membership_id: null, plan_name: null });
                      }}
                    >
                      None
                    </Button>
                    {plans.map((p) => (
                      <Button
                        key={p.id}
                        size="sm"
                        variant={selected.plan_name === p.name ? "default" : "outline"}
                        onClick={async () => {
                          if (await onAssignPlan(selected.id, p.id))
                            setSelected({
                              ...selected,
                              active_membership_id: p.id,
                              plan_name: p.name,
                            });
                        }}
                      >
                        {p.name}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setSelected(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
