import { useMemo, useState } from "react";
import { Search, Download, ArrowDown, ArrowUp, ArrowUpDown, Users } from "lucide-react";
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
import { downloadCsv, toCsv } from "@/lib/csv";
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
import {
  duplicateIds,
  duplicatePhoneCount,
  phoneKey,
  sharingPhone,
} from "@/features/customers/duplicates";
import { track } from "@/lib/posthog";
import {
  type CustomerRecord,
  type MembershipPlan,
  planForCustomer,
} from "@/features/membership/model";
import { formatMoney, useCurrency } from "@/lib/currency";

export function CustomerLookupView({
  customers,
  plans,
  onAssignPlan,
  canExport = false,
  onMerge,
}: {
  customers: CustomerRecord[];
  plans: MembershipPlan[];
  /** Resolves true once the server has saved the change. */
  onAssignPlan: (customerId: string, planId: string | null) => Promise<boolean>;
  /** Owners and managers only: the export has every customer's full phone number. */
  canExport?: boolean;
  /**
   * Owners and managers: merge the second customer into the first (same phone
   * number). Resolves true once the server has done it. Absent = no merging.
   */
  onMerge?: (keepId: string, mergeId: string) => Promise<boolean>;
}) {
  const cur = useCurrency();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<CustomerRecord | null>(null);

  const [sort, setSort] = useState<SortState | null>(null);
  const [onlyDuplicates, setOnlyDuplicates] = useState(false);
  /** The customer about to be merged into `selected` (second, confirming step). */
  const [mergeTarget, setMergeTarget] = useState<CustomerRecord | null>(null);
  const [merging, setMerging] = useState(false);

  const dupIds = useMemo(() => duplicateIds(customers), [customers]);
  const dupPhones = useMemo(() => duplicatePhoneCount(customers), [customers]);
  const showOnlyDuplicates = onlyDuplicates && dupPhones > 0;

  const matching = filterCustomers(
    showOnlyDuplicates ? customers.filter((c) => dupIds.has(c.id)) : customers,
    query,
  );
  // Duplicates read best side by side: grouped by phone, in the chosen order within.
  const filtered = showOnlyDuplicates
    ? [...sortCustomers(matching, sort ?? { key: "name", dir: "asc" })].sort((a, b) =>
        (phoneKey(a.customer_phone_enc) ?? "").localeCompare(phoneKey(b.customer_phone_enc) ?? ""),
      )
    : sortCustomers(matching, sort);
  const samePhone = selected ? sharingPhone(customers, selected) : [];

  const closeDetails = () => {
    setSelected(null);
    setMergeTarget(null);
  };

  const confirmMerge = async () => {
    if (!selected || !mergeTarget || !onMerge) return;
    setMerging(true);
    const ok = await onMerge(selected.id, mergeTarget.id);
    setMerging(false);
    if (!ok) return;
    setSelected({
      ...selected,
      total_sessions: (selected.total_sessions ?? 0) + (mergeTarget.total_sessions ?? 0),
      total_spent: Number(selected.total_spent ?? 0) + Number(mergeTarget.total_spent ?? 0),
      loyalty_points: (selected.loyalty_points ?? 0) + (mergeTarget.loyalty_points ?? 0),
    });
    setMergeTarget(null);
  };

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
    downloadCsv(`customers-${new Date().toISOString().slice(0, 10)}.csv`, toCsv([header, ...rows]));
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
            <h1 className="text-2xl font-semibold tracking-tight">Customers</h1>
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

      {onMerge && dupPhones > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100">
          <Users className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">
            {dupPhones === 1
              ? "1 phone number is on more than one customer."
              : `${dupPhones} phone numbers are on more than one customer.`}{" "}
            Open a customer to merge their visits and points into one.
          </span>
          <Button
            size="sm"
            variant="outline"
            className="bg-background"
            onClick={() => setOnlyDuplicates((v) => !v)}
          >
            {showOnlyDuplicates ? "Show everyone" : "Show only these"}
          </Button>
        </div>
      )}

      {filtered.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            {customers.length === 0 ? "No customers yet." : "No matching customers found."}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            {showOnlyDuplicates
              ? `${filtered.length} customers sharing ${dupPhones} phone number${dupPhones === 1 ? "" : "s"}`
              : filtered.length === customers.length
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
                          {formatMoney(c.total_spent ?? 0, cur)}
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

      <Dialog open={!!selected} onOpenChange={(o) => !o && closeDetails()}>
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
                    ["Total spent", formatMoney(Number(selected.total_spent ?? 0), cur)],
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

                {onMerge && samePhone.length > 0 && (
                  <div className="space-y-2 rounded-lg border border-amber-300 p-3 dark:border-amber-500/40">
                    <Label>Same phone number</Label>
                    {mergeTarget ? (
                      <div className="space-y-3 text-sm">
                        <p>
                          Merge <strong>{mergeTarget.customer_name_enc}</strong> into{" "}
                          <strong>{selected.customer_name_enc}</strong>? Their{" "}
                          {mergeTarget.total_sessions ?? 0} visits,{" "}
                          {formatMoney(Number(mergeTarget.total_spent ?? 0), cur)} spent and{" "}
                          {mergeTarget.loyalty_points ?? 0} points move to{" "}
                          {selected.customer_name_enc}, with their bills and bookings, and{" "}
                          {mergeTarget.customer_name_enc} is removed from the list. This can't be
                          undone here.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Button size="sm" onClick={confirmMerge} disabled={merging}>
                            {merging ? "Merging…" : "Merge"}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setMergeTarget(null)}
                            disabled={merging}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <ul className="space-y-2">
                        {samePhone.map((o) => (
                          <li key={o.id} className="flex flex-wrap items-center gap-2 text-sm">
                            <span className="min-w-0 flex-1">
                              <span className="font-medium">{o.customer_name_enc}</span>
                              <span className="ml-2 text-xs text-muted-foreground">
                                {o.total_sessions ?? 0} visits ·{" "}
                                {formatMoney(Number(o.total_spent ?? 0), cur)} ·{" "}
                                {o.loyalty_points ?? 0} pts
                              </span>
                            </span>
                            <Button size="sm" variant="outline" onClick={() => setMergeTarget(o)}>
                              Merge into {selected.customer_name_enc}
                            </Button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={closeDetails}>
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
