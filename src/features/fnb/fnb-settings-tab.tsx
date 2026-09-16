import { useEffect, useMemo, useState } from "react";
import { ListSkeleton, RefreshingBadge } from "@/components/settings-skeletons";
import { Minus, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { useDiscardConfirm } from "@/hooks/use-discard-confirm";
import * as fnbApi from "./api";
import type { DbFnbItem } from "./api";
import { loadFnbMenu } from "./menu-store";

interface Draft {
  id?: string;
  name: string;
  price: string;
  category: string;
  stock: string;
}

const blankDraft = (category = "General"): Draft => ({
  name: "",
  price: "",
  category,
  stock: "0",
});

export function FnbSettingsTab() {
  const [items, setItems] = useState<DbFnbItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DbFnbItem | null>(null);
  const discard = useDiscardConfirm<Draft>();

  const refetch = async (initial = false) => {
    if (initial) setLoading(true);
    else setRefreshing(true);
    try {
      const rows = await fnbApi.fetchAllFnbItems();
      setItems(rows);
    } catch (err) {
      console.warn("[Supabase] fnb_items fetch failed:", (err as Error)?.message);
      toast.error("Could not load menu items");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void refetch(true);
  }, []);

  const categories = useMemo(
    () => Array.from(new Set(items.map((i) => i.category || "General"))).sort(),
    [items],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => {
      if (!showInactive && !i.active) return false;
      if (categoryFilter !== "all" && i.category !== categoryFilter) return false;
      if (q && !i.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, search, categoryFilter, showInactive]);

  const openNew = () => {
    const draft = blankDraft(categories[0] ?? "General");
    setEditing(draft);
    discard.markSnapshot(draft);
    setError(null);
  };

  const openEdit = (item: DbFnbItem) => {
    const draft: Draft = {
      id: item.id,
      name: item.name,
      price: String(item.price),
      category: item.category || "General",
      stock: String(item.stock ?? 0),
    };
    setEditing(draft);
    discard.markSnapshot(draft);
    setError(null);
  };

  const requestCloseEditor = () => {
    if (editing && discard.isDirty(editing)) {
      discard.setConfirmOpen(true);
    } else {
      setEditing(null);
    }
  };

  const discardEditorChanges = () => {
    discard.setConfirmOpen(false);
    setEditing(null);
  };

  const save = async () => {
    if (!editing) return;
    const name = editing.name.trim();
    const price = Number(editing.price);
    const stock = Number(editing.stock);
    const category = editing.category.trim() || "General";
    if (!name) return setError("Item name is required");
    if (!Number.isFinite(price) || price < 0) return setError("Enter a valid price");
    if (!Number.isFinite(stock) || stock < 0) return setError("Enter a valid stock quantity");

    try {
      if (editing.id) {
        await fnbApi.updateFnbItem(editing.id, { name, price, category, stock });
        toast.success(`"${name}" updated`);
      } else {
        await fnbApi.createFnbItem({ name, price, category, stock });
        toast.success(`"${name}" added to the menu`);
      }
      setEditing(null);
      await refetch();
      await loadFnbMenu();
    } catch (err) {
      console.warn("[Supabase] fnb_items save failed:", (err as Error)?.message);
      setError((err as Error)?.message || "Could not save item");
    }
  };

  const adjustStock = async (item: DbFnbItem, delta: number) => {
    const next = Math.max(0, (item.stock ?? 0) + delta);
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, stock: next } : i)));
    try {
      await fnbApi.updateFnbItem(item.id, { stock: next });
      await loadFnbMenu();
    } catch (err) {
      console.warn("[Supabase] Stock update failed:", (err as Error)?.message);
      toast.error("Could not update stock");
      await refetch();
    }
  };

  const toggleActive = async (item: DbFnbItem, active: boolean) => {
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, active } : i)));
    try {
      await fnbApi.updateFnbItem(item.id, { active });
      await loadFnbMenu();
      toast.success(active ? `"${item.name}" restored to the menu` : `"${item.name}" archived`);
    } catch (err) {
      console.warn("[Supabase] Item toggle failed:", (err as Error)?.message);
      toast.error("Could not update item");
      await refetch();
    }
  };

  const confirmDelete = async () => {
    const item = deleteTarget;
    setDeleteTarget(null);
    if (!item) return;
    try {
      const result = await fnbApi.deleteFnbItem(item.id);
      await refetch();
      await loadFnbMenu();
      if (result === "archived") {
        toast.success(`"${item.name}" archived`, {
          description: "It has past orders, so it was archived instead of removed.",
        });
      } else {
        toast.success(`"${item.name}" deleted`);
      }
    } catch (err) {
      console.warn("[Supabase] Item delete failed:", (err as Error)?.message);
      toast.error("Could not remove item");
    }
  };

  return (
    <div className="space-y-4">
      <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Menu Items</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Add, price, and stock the food &amp; drink items sold alongside sessions.
          </p>
          <div className="mt-1">
            <RefreshingBadge show={refreshing} />
          </div>
        </div>
        <Button size="sm" onClick={openNew}>
          <Plus className="mr-1.5 h-4 w-4" />
          Add Item
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search items..."
          className="h-9 max-w-56"
        />
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="h-9 w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <Switch
            checked={showInactive}
            onCheckedChange={setShowInactive}
            aria-label="Show archived items"
          />
          Show archived
        </label>
      </div>

      {loading && <ListSkeleton count={5} />}

      {!loading && filtered.length === 0 && (
        <div className="rounded-xl border border-dashed border-border py-10 text-center">
          <p className="text-sm text-muted-foreground">
            {items.length === 0
              ? "No menu items yet. Add your first item."
              : "No items match your filters."}
          </p>
        </div>
      )}

      {!loading && filtered.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Price</TableHead>
                <TableHead>Stock</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((item) => (
                <TableRow key={item.id} className={cn(!item.active && "opacity-60")}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span className={cn("font-medium", !item.active && "line-through")}>
                        {item.name}
                      </span>
                      {!item.active && (
                        <Badge variant="secondary" className="rounded-full px-2 py-0 text-[10px]">
                          Archived
                        </Badge>
                      )}
                      {item.active && (item.stock ?? 0) <= 0 && (
                        <Badge variant="destructive" className="rounded-full px-2 py-0 text-[10px]">
                          Out of stock
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{item.category}</TableCell>
                  <TableCell className="tabular-nums">₹{item.price}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-7 w-7"
                        aria-label={`Decrease stock for ${item.name}`}
                        disabled={!item.active || (item.stock ?? 0) <= 0}
                        onClick={() => adjustStock(item, -1)}
                      >
                        <Minus className="h-3 w-3" />
                      </Button>
                      <span className="w-8 text-center tabular-nums">{item.stock ?? 0}</span>
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-7 w-7"
                        aria-label={`Increase stock for ${item.name}`}
                        disabled={!item.active}
                        onClick={() => adjustStock(item, 1)}
                      >
                        <Plus className="h-3 w-3" />
                      </Button>
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        aria-label={`Edit ${item.name}`}
                        onClick={() => openEdit(item)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      {item.active ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          aria-label={`Remove ${item.name}`}
                          onClick={() => setDeleteTarget(item)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          aria-label={`Restore ${item.name}`}
                          onClick={() => toggleActive(item, true)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(o) => !o && requestCloseEditor()}>
        <DialogContent className="sm:max-w-md">
          {editing && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {editing.id ? `Edit — ${editing.name || "item"}` : "Add Menu Item"}
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-2">
                <div className="space-y-1.5">
                  <Label htmlFor="fnb-name">
                    Name <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="fnb-name"
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    placeholder="e.g. Cold Coffee"
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="fnb-price">
                      Price (₹) <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="fnb-price"
                      type="number"
                      min={0}
                      value={editing.price}
                      onChange={(e) => setEditing({ ...editing, price: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="fnb-stock">
                      Stock <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="fnb-stock"
                      type="number"
                      min={0}
                      value={editing.stock}
                      onChange={(e) => setEditing({ ...editing, stock: e.target.value })}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="fnb-category">Category</Label>
                  <Input
                    id="fnb-category"
                    value={editing.category}
                    onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                    placeholder="e.g. Beverages"
                  />
                  {categories.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {categories.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setEditing({ ...editing, category: c })}
                          className={cn(
                            "rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                            editing.category === c
                              ? "bg-foreground text-background"
                              : "bg-muted text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {error && <p className="text-xs text-destructive">{error}</p>}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={requestCloseEditor}>
                  Cancel
                </Button>
                <Button onClick={save}>{editing.id ? "Save changes" : "Add item"}</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={discard.confirmOpen} onOpenChange={discard.setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>
              You have changes that haven't been saved. Closing now will lose them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction onClick={discardEditorChanges}>Discard</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {deleteTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              It won't be available for new orders. If it's never been sold, it's deleted for good;
              if it has past orders, it's archived instead so those records stay intact — and you
              can restore it later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
