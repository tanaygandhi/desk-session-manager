import { useEffect, useMemo, useRef, useState } from "react";
import { ListSkeleton, RefreshingBadge } from "@/components/settings-skeletons";
import { GripVertical, Minus, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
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
import type { DbFnbCategory, DbFnbItem } from "./api";
import { loadFnbMenu } from "./menu-store";
import { createStockSaver } from "./stock-saver";
import { priceText, useCurrency } from "@/lib/currency";

interface Draft {
  id?: string;
  name: string;
  price: string;
  categoryId: string;
  stock: string;
}

const blankDraft = (categoryId = ""): Draft => ({
  name: "",
  price: "",
  categoryId,
  stock: "0",
});

export function FnbSettingsTab() {
  const cur = useCurrency();
  const [items, setItems] = useState<DbFnbItem[]>([]);
  const [categories, setCategories] = useState<DbFnbCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DbFnbItem | null>(null);
  const [newCategory, setNewCategory] = useState("");
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [catName, setCatName] = useState("");
  const [dragCatId, setDragCatId] = useState<string | null>(null);
  const [overCatId, setOverCatId] = useState<string | null>(null);
  const [deleteCatTarget, setDeleteCatTarget] = useState<DbFnbCategory | null>(null);
  const discard = useDiscardConfirm<Draft>();

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => a.sort_order - b.sort_order),
    [categories],
  );

  const refetch = async (initial = false) => {
    if (initial) setLoading(true);
    else setRefreshing(true);
    try {
      const [rows, cats] = await Promise.all([
        fnbApi.fetchAllFnbItems(),
        fnbApi.fetchFnbCategories(),
      ]);
      setItems(rows);
      setCategories(cats);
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => {
      if (!showInactive && !i.active) return false;
      if (categoryFilter !== "all" && i.category_id !== categoryFilter) return false;
      if (q && !i.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, search, categoryFilter, showInactive]);

  /** "Drinks" and "drinks" used to sit side by side (QA M13). */
  const categoryTaken = (name: string, exceptId?: string) =>
    categories.find(
      (c) => c.id !== exceptId && c.name.trim().toLowerCase() === name.trim().toLowerCase(),
    );

  const addCategory = async () => {
    const name = newCategory.trim();
    if (!name) return;
    const taken = categoryTaken(name);
    if (taken) {
      toast.error(`"${taken.name}" already exists`);
      return;
    }
    setNewCategory("");
    try {
      await fnbApi.createFnbCategory(name, categories.length);
      toast.success(`Category "${name}" added`);
      await refetch();
    } catch (err) {
      console.warn("[Supabase] Category insert failed:", (err as Error)?.message);
      toast.error("Could not add category");
    }
  };

  const saveCategoryName = async (id: string) => {
    const name = catName.trim();
    setEditingCatId(null);
    if (!name) return;
    const taken = categoryTaken(name, id);
    if (taken) {
      toast.error(`"${taken.name}" already exists`);
      return;
    }
    setCategories((prev) => prev.map((c) => (c.id === id ? { ...c, name } : c)));
    try {
      await fnbApi.updateFnbCategory(id, name);
      await refetch();
    } catch (err) {
      console.warn("[Supabase] Category rename failed:", (err as Error)?.message);
      toast.error("Could not rename category");
    }
  };

  const confirmDeleteCategory = async () => {
    const cat = deleteCatTarget;
    setDeleteCatTarget(null);
    if (!cat) return;
    const inside = items.filter((i) => i.category_id === cat.id);
    try {
      for (const item of inside) {
        await fnbApi.deleteFnbItem(item.id);
      }
      await fnbApi.deleteFnbCategory(cat.id);
      toast.success(`Category "${cat.name}" deleted`);
      await refetch();
      await loadFnbMenu();
    } catch (err) {
      console.warn("[Supabase] Category delete failed:", (err as Error)?.message);
      toast.error("Could not delete category");
    }
  };

  const reorderCategory = async (fromId: string, toId: string) => {
    if (fromId === toId) return;
    const list = [...sortedCategories];
    const from = list.findIndex((c) => c.id === fromId);
    const to = list.findIndex((c) => c.id === toId);
    if (from < 0 || to < 0) return;
    const [moved] = list.splice(from, 1);
    list.splice(to, 0, moved);
    const reordered = list.map((c, i) => ({ ...c, sort_order: i }));
    setCategories(reordered);
    try {
      await Promise.all(reordered.map((c) => fnbApi.updateFnbCategory(c.id, c.name)));
    } catch (err) {
      console.warn("[Supabase] Category reorder failed:", (err as Error)?.message);
    }
  };

  const openNew = () => {
    const draft = blankDraft(sortedCategories[0]?.id ?? "");
    setEditing(draft);
    discard.markSnapshot(draft);
    setError(null);
  };

  const openEdit = (item: DbFnbItem) => {
    const draft: Draft = {
      id: item.id,
      name: item.name,
      price: String(item.price),
      categoryId: item.category_id,
      stock: item.stock == null ? "" : String(item.stock),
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
    // Blank stock = not counted: the item sells without a limit.
    const stock = editing.stock.trim() === "" ? null : Number(editing.stock);
    const categoryId = editing.categoryId;
    if (!name) return setError("Item name is required");
    if (!Number.isFinite(price) || price < 0) return setError("Enter a valid price");
    if (stock !== null && !(Number.isInteger(stock) && stock >= 0)) {
      return setError("Stock must be a whole number, 0 or more");
    }
    if (!categoryId) return setError("Add a category first, then pick it here");

    try {
      if (editing.id) {
        await fnbApi.updateFnbItem(editing.id, { name, price, categoryId, stock });
        toast.success(`"${name}" updated`);
      } else {
        await fnbApi.createFnbItem({ name, price, categoryId, stock });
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

  const stockSaver = useRef<ReturnType<typeof createStockSaver> | null>(null);
  stockSaver.current ??= createStockSaver({
    save: async (id, delta) => {
      const stock = await fnbApi.adjustFnbStock(id, delta);
      void loadFnbMenu();
      return stock;
    },
    // The server's count, which includes any sales made since the page loaded.
    onSaved: (id, stock) =>
      setItems((prev) => prev.map((i) => (i.id === id ? { ...i, stock } : i))),
    onError: (_id, err) => {
      console.warn("[Supabase] Stock update failed:", (err as Error)?.message);
      toast.error("Could not update stock");
      void refetch();
    },
  });
  // Leaving the tab mid-burst still saves the last count.
  useEffect(() => () => stockSaver.current?.flush(), []);

  const adjustStock = (item: DbFnbItem, delta: number) => {
    const next = stockSaver.current!.bump(item.id, item.stock ?? 0, delta);
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, stock: next } : i)));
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
        <Button size="sm" onClick={openNew} disabled={sortedCategories.length === 0}>
          <Plus className="mr-1.5 h-4 w-4" />
          Add Item
        </Button>
      </div>

      <div className="rounded-xl border border-border bg-card p-4">
        <div className="mb-3 text-sm font-medium">Categories</div>
        {sortedCategories.length === 0 && !loading && (
          <p className="mb-3 text-xs text-muted-foreground">
            Add a category first, then items go inside it.
          </p>
        )}
        <div className="space-y-2">
          {sortedCategories.map((c) => (
            <div
              key={c.id}
              draggable
              onDragStart={() => setDragCatId(c.id)}
              onDragOver={(e) => {
                if (!dragCatId) return;
                e.preventDefault();
                setOverCatId(c.id);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragCatId) void reorderCategory(dragCatId, c.id);
                setDragCatId(null);
                setOverCatId(null);
              }}
              onDragEnd={() => {
                setDragCatId(null);
                setOverCatId(null);
              }}
              className={cn(
                "flex items-center gap-3 rounded-lg border border-border px-3 py-2",
                dragCatId === c.id && "opacity-50",
                overCatId === c.id && dragCatId !== c.id && "border-primary ring-2 ring-primary/20",
              )}
            >
              <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-muted-foreground active:cursor-grabbing" />
              {editingCatId === c.id ? (
                <Input
                  autoFocus
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  onBlur={() => saveCategoryName(c.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") saveCategoryName(c.id);
                    if (e.key === "Escape") setEditingCatId(null);
                  }}
                  className="h-8 max-w-56"
                />
              ) : (
                <button
                  type="button"
                  className="flex-1 truncate text-left text-sm font-medium"
                  onClick={() => {
                    setEditingCatId(c.id);
                    setCatName(c.name);
                  }}
                >
                  {c.name}
                </button>
              )}
              <Badge variant="secondary" className="rounded-full px-2 py-0 text-[10px]">
                {items.filter((i) => i.category_id === c.id).length}
              </Badge>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                aria-label={`Delete ${c.name}`}
                onClick={() => setDeleteCatTarget(c)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <Input
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addCategory()}
            placeholder="New category name"
            className="h-9 max-w-64"
          />
          <Button type="button" size="sm" onClick={addCategory}>
            <Plus className="mr-1 h-3.5 w-3.5" />
            Add
          </Button>
        </div>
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
            {sortedCategories.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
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
              : !showInactive && items.every((i) => !i.active)
                ? "Every item is archived. Turn on Show archived to see them."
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
                      {item.active && item.stock !== null && item.stock <= 0 && (
                        <Badge variant="destructive" className="rounded-full px-2 py-0 text-[10px]">
                          Out of stock
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{item.category}</TableCell>
                  <TableCell className="tabular-nums">
                    {cur}
                    {priceText(item.price)}
                  </TableCell>
                  <TableCell>
                    {item.stock === null ? (
                      // Not counted: no stepper, so a stray tap can't start a
                      // count of 1. Set a number in Edit to start counting.
                      <span
                        className="text-xs text-muted-foreground"
                        title="Stock isn't counted for this item. Set a number in Edit to start counting."
                      >
                        No count
                      </span>
                    ) : (
                      <div className="flex items-center gap-1">
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-9 w-9"
                          aria-label={`Decrease stock for ${item.name}`}
                          disabled={!item.active || item.stock <= 0}
                          onClick={() => adjustStock(item, -1)}
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </Button>
                        <span className="w-10 text-center tabular-nums">{item.stock}</span>
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-9 w-9"
                          aria-label={`Increase stock for ${item.name}`}
                          disabled={!item.active}
                          onClick={() => adjustStock(item, 1)}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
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
                      Price ({cur}) <span className="text-destructive">*</span>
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
                    <Label htmlFor="fnb-stock">Stock</Label>
                    <Input
                      id="fnb-stock"
                      type="number"
                      min={0}
                      step={1}
                      placeholder="Not counted"
                      aria-describedby="fnb-stock-hint"
                      value={editing.stock}
                      onChange={(e) => setEditing({ ...editing, stock: e.target.value })}
                    />
                    <p id="fnb-stock-hint" className="text-xs text-muted-foreground">
                      Leave blank to sell without counting.
                    </p>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="fnb-category">Category</Label>
                  <Select
                    value={editing.categoryId}
                    onValueChange={(v) => setEditing({ ...editing, categoryId: v })}
                  >
                    <SelectTrigger id="fnb-category">
                      <SelectValue placeholder="Choose a category" />
                    </SelectTrigger>
                    <SelectContent>
                      {sortedCategories.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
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

      <AlertDialog open={!!deleteCatTarget} onOpenChange={(o) => !o && setDeleteCatTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete "{deleteCatTarget?.name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              {items.filter((i) => i.category_id === deleteCatTarget?.id).length > 0
                ? "Every item in this category will be removed too (archived instead of deleted if it has past orders)."
                : "This category has no items in it."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDeleteCategory}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
