import { useEffect, useMemo, useState } from "react";
import { CardGridSkeleton, RefreshingBadge } from "@/components/settings-skeletons";
import { GripVertical, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import * as api from "@/features/settings/api";
import type { Service, ServiceCategory } from "./types";
import { serviceTaxRateError } from "./addon-quote";
import { formatMoney, useCurrency } from "@/lib/currency";

interface Draft {
  id?: string;
  name: string;
  price: string;
  description: string;
  taxRate: string;
  estimatedMinutes: string;
  applicableDeviceTypes: string[];
}

const blankDraft = (): Draft => ({
  name: "",
  price: "",
  description: "",
  taxRate: "",
  estimatedMinutes: "",
  applicableDeviceTypes: [],
});

export function ServicesTab({
  categories,
  setCategories,
  services,
  setServices,
}: {
  categories: ServiceCategory[];
  setCategories: (fn: (prev: ServiceCategory[]) => ServiceCategory[]) => void;
  services: Service[];
  setServices: (fn: (prev: Service[]) => Service[]) => void;
}) {
  const cur = useCurrency();
  const [newCategory, setNewCategory] = useState("");
  const [editingCat, setEditingCat] = useState<string | null>(null);
  const [catName, setCatName] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [formFor, setFormFor] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(blankDraft());
  const [deviceTypeNames, setDeviceTypeNames] = useState<string[]>([]);

  const sortedCats = useMemo(
    () => [...categories].sort((a, b) => a.sortOrder - b.sortOrder),
    [categories],
  );

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const refetch = async (initial = false) => {
    if (initial) setLoading(true);
    else setRefreshing(true);
    try {
      const [cats, svcs] = await Promise.all([api.fetchServiceCategories(), api.fetchServices()]);
      setCategories(() => cats);
      setServices(() => svcs);
    } catch (err) {
      console.warn("[Supabase] Services fetch failed:", (err as Error)?.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void refetch(true);
    api
      .fetchDeviceTypeOptions()
      .then((opts) => setDeviceTypeNames(opts.map((o) => o.name)))
      .catch(() => setDeviceTypeNames([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addCategory = async () => {
    const name = newCategory.trim();
    if (!name) return;
    setCategories((prev) => [...prev, { id: `cat-${Date.now()}`, name, sortOrder: prev.length }]);
    setNewCategory("");
    toast.success(`Category "${name}" added`);
    try {
      await api.createServiceCategory(name, categories.length + 1);
      await refetch();
    } catch (err) {
      console.warn("[Supabase] Category insert failed:", (err as Error)?.message);
      toast.error("Saved locally only", { description: "Could not reach the server" });
    }
  };

  const saveCategoryName = async (id: string) => {
    const name = catName.trim();
    setEditingCat(null);
    if (!name) return;
    setCategories((prev) => prev.map((c) => (c.id === id ? { ...c, name } : c)));
    try {
      await api.updateServiceCategory(id, name);
      await refetch();
    } catch (err) {
      console.warn("[Supabase] Category rename failed:", (err as Error)?.message);
    }
  };

  const deleteCategory = async (cat: ServiceCategory) => {
    const inside = services.filter((s) => s.categoryId === cat.id);
    if (inside.length > 0) {
      const ok =
        typeof window === "undefined" ||
        window.confirm(
          `"${cat.name}" has ${inside.length} service(s). Delete the category and its services?`,
        );
      if (!ok) return;
      setServices((prev) => prev.filter((s) => s.categoryId !== cat.id));
      for (const s of inside) {
        try {
          await api.deleteServiceRow(s.id);
        } catch (err) {
          console.warn("[Supabase] Service delete failed:", (err as Error)?.message);
        }
      }
    }
    setCategories((prev) => prev.filter((c) => c.id !== cat.id));
    toast.success(`Category "${cat.name}" deleted`);
    try {
      await api.deleteServiceCategory(cat.id);
      await refetch();
    } catch (err) {
      console.warn("[Supabase] Category delete failed:", (err as Error)?.message);
      toast.error("Deleted locally only", { description: "Could not reach the server" });
    }
  };

  const reorderCategory = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    setCategories((prev) => {
      const list = [...prev].sort((a, b) => a.sortOrder - b.sortOrder);
      const from = list.findIndex((c) => c.id === fromId);
      const to = list.findIndex((c) => c.id === toId);
      if (from < 0 || to < 0) return prev;
      const [moved] = list.splice(from, 1);
      list.splice(to, 0, moved);
      return list.map((c, i) => ({ ...c, sortOrder: i }));
    });
  };

  const openAdd = (categoryId: string) => {
    setFormFor(categoryId);
    setDraft(blankDraft());
  };

  const openEdit = (svc: Service) => {
    setFormFor(svc.categoryId);
    setDraft({
      id: svc.id,
      name: svc.name,
      price: String(svc.price),
      description: svc.description ?? "",
      taxRate: svc.taxRate != null ? String(svc.taxRate) : "",
      estimatedMinutes: svc.estimatedMinutes != null ? String(svc.estimatedMinutes) : "",
      applicableDeviceTypes: svc.applicableDeviceTypes ?? [],
    });
  };

  const saveDraft = async (categoryId: string) => {
    const name = draft.name.trim();
    const price = Number(draft.price);
    if (!name) {
      toast.error("Service name is required");
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      toast.error("Enter a valid price");
      return;
    }
    const taxError = serviceTaxRateError(draft.taxRate.trim() ? Number(draft.taxRate) : null);
    if (taxError) {
      toast.error(taxError);
      return;
    }
    const patch = {
      name,
      price,
      description: draft.description.trim() || undefined,
      taxRate: draft.taxRate.trim() ? Number(draft.taxRate) : undefined,
      estimatedMinutes: draft.estimatedMinutes.trim() ? Number(draft.estimatedMinutes) : undefined,
      applicableDeviceTypes: draft.applicableDeviceTypes.length
        ? draft.applicableDeviceTypes
        : undefined,
    };
    const editId = draft.id;
    setFormFor(null);
    setDraft(blankDraft());
    if (editId) {
      const existing = services.find((s) => s.id === editId);
      const next = { ...(existing as Service), ...patch };
      setServices((prev) => prev.map((s) => (s.id === editId ? { ...s, ...patch } : s)));
      toast.success("Service updated");
      try {
        await api.updateService(next);
        await refetch();
      } catch (err) {
        console.warn("[Supabase] Service update failed:", (err as Error)?.message);
        toast.error("Saved locally only", { description: "Could not reach the server" });
      }
    } else {
      const created: Service = {
        id: `svc-${Date.now()}`,
        categoryId,
        active: true,
        sortOrder: services.filter((s) => s.categoryId === categoryId).length,
        ...patch,
      };
      setServices((prev) => [...prev, created]);
      toast.success(`"${name}" added`);
      try {
        await api.createService(created);
        await refetch();
      } catch (err) {
        console.warn("[Supabase] Service insert failed:", (err as Error)?.message);
        toast.error("Saved locally only", { description: "Could not reach the server" });
      }
    }
  };

  const toggleActive = (id: string, active: boolean) => {
    setServices((prev) => prev.map((s) => (s.id === id ? { ...s, active } : s)));
    api.setServiceActive(id, active).catch((err) => {
      console.warn("[Supabase] Service toggle failed:", (err as Error)?.message);
    });
  };

  const softDelete = async (svc: Service) => {
    if (!svc.active) {
      setServices((prev) => prev.filter((s) => s.id !== svc.id));
      toast.success(`"${svc.name}" removed`);
      try {
        await api.deleteServiceRow(svc.id);
        await refetch();
      } catch (err) {
        console.warn("[Supabase] Service delete failed:", (err as Error)?.message);
      }
      return;
    }
    toggleActive(svc.id, false);
    toast("Service marked inactive", {
      description: "Existing sessions keep it; it's hidden from new sessions.",
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Services</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage categories and the services billed on service-based stations.
        </p>
        <div className="mt-1">
          <RefreshingBadge show={refreshing} />
        </div>
      </div>

      {loading && <CardGridSkeleton count={3} />}
      {!loading && (
        <>
          {/* Categories */}
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="mb-3 text-sm font-medium">Categories</div>
            <div className="space-y-2">
              {sortedCats.map((c) => (
                <div
                  key={c.id}
                  draggable
                  onDragStart={() => setDragId(c.id)}
                  onDragOver={(e) => {
                    if (!dragId) return;
                    e.preventDefault();
                    setOverId(c.id);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragId) reorderCategory(dragId, c.id);
                    setDragId(null);
                    setOverId(null);
                  }}
                  onDragEnd={() => {
                    setDragId(null);
                    setOverId(null);
                  }}
                  className={cn(
                    "flex items-center gap-3 rounded-lg border border-border px-3 py-2",
                    dragId === c.id && "opacity-50",
                    overId === c.id && dragId !== c.id && "border-primary ring-2 ring-primary/20",
                  )}
                >
                  <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-muted-foreground active:cursor-grabbing" />
                  {editingCat === c.id ? (
                    <Input
                      autoFocus
                      value={catName}
                      onChange={(e) => setCatName(e.target.value)}
                      onBlur={() => saveCategoryName(c.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") saveCategoryName(c.id);
                        if (e.key === "Escape") setEditingCat(null);
                      }}
                      className="h-8 max-w-56"
                    />
                  ) : (
                    <button
                      type="button"
                      className="flex-1 truncate text-left text-sm font-medium"
                      onClick={() => {
                        setEditingCat(c.id);
                        setCatName(c.name);
                      }}
                    >
                      {c.name}
                    </button>
                  )}
                  <Badge variant="secondary" className="rounded-full px-2 py-0 text-[10px]">
                    {services.filter((s) => s.categoryId === c.id).length}
                  </Badge>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-destructive"
                    aria-label={`Delete ${c.name}`}
                    onClick={() => deleteCategory(c)}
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

          {/* Services grouped by category */}
          {sortedCats.map((c) => {
            const rows = services
              .filter((s) => s.categoryId === c.id)
              .sort((a, b) => a.sortOrder - b.sortOrder);
            return (
              <div key={c.id} className="rounded-xl border border-border bg-card p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="text-sm font-semibold">{c.name}</div>
                  <Button type="button" size="sm" variant="outline" onClick={() => openAdd(c.id)}>
                    <Plus className="mr-1 h-3.5 w-3.5" />
                    Add Service
                  </Button>
                </div>

                <div className="space-y-2">
                  {rows.length === 0 && (
                    <div className="rounded-lg border border-dashed border-border py-5 text-center text-sm text-muted-foreground">
                      No services in this category
                    </div>
                  )}
                  {rows.map((s) => (
                    <div
                      key={s.id}
                      className="flex flex-wrap items-center gap-3 rounded-lg border border-border px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              "truncate text-sm font-medium",
                              !s.active && "text-muted-foreground line-through",
                            )}
                          >
                            {s.name}
                          </span>
                          {!s.active && (
                            <Badge
                              variant="secondary"
                              className="rounded-full px-2 py-0 text-[10px]"
                            >
                              Inactive
                            </Badge>
                          )}
                        </div>
                        <div className="truncate text-xs text-muted-foreground">
                          {formatMoney(Number(s.price) || 0, cur)}
                          {s.estimatedMinutes ? ` · ${s.estimatedMinutes} min` : ""}
                          {s.taxRate != null ? ` · ${s.taxRate}% tax` : ""}
                          {s.description ? ` · ${s.description}` : ""}
                        </div>
                      </div>
                      <Switch
                        checked={s.active}
                        onCheckedChange={(v) => toggleActive(s.id, v)}
                        aria-label={`Toggle ${s.name}`}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        aria-label={`Edit ${s.name}`}
                        onClick={() => openEdit(s)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        aria-label={`Delete ${s.name}`}
                        onClick={() => softDelete(s)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>

                {formFor === c.id && (
                  <div className="mt-3 space-y-3 rounded-lg border border-border bg-muted/30 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">
                        {draft.id ? "Edit service" : "New service"}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        aria-label="Close service form"
                        onClick={() => setFormFor(null)}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label>
                          Name <span className="text-destructive">*</span>
                        </Label>
                        <Input
                          value={draft.name}
                          onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                          placeholder="Service name"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>
                          Price ({cur}) <span className="text-destructive">*</span>
                        </Label>
                        <Input
                          type="number"
                          min={0}
                          inputMode="numeric"
                          value={draft.price}
                          onChange={(e) => setDraft((d) => ({ ...d, price: e.target.value }))}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Tax rate % (optional)</Label>
                        <Input
                          type="number"
                          min={0}
                          inputMode="numeric"
                          max={100}
                          value={draft.taxRate}
                          onChange={(e) => setDraft((d) => ({ ...d, taxRate: e.target.value }))}
                          placeholder="Business rate"
                        />
                        <p className="text-xs text-muted-foreground">
                          Used for add-on sales. Leave blank to use your business rate.
                        </p>
                      </div>
                      <div className="space-y-1.5">
                        <Label>Estimated minutes (optional)</Label>
                        <Input
                          type="number"
                          min={0}
                          inputMode="numeric"
                          value={draft.estimatedMinutes}
                          onChange={(e) =>
                            setDraft((d) => ({ ...d, estimatedMinutes: e.target.value }))
                          }
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Description (optional)</Label>
                      <Textarea
                        rows={2}
                        value={draft.description}
                        onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                      />
                    </div>
                    {deviceTypeNames.length > 1 && (
                      <div className="space-y-1.5">
                        <Label>Applicable device types (blank = all)</Label>
                        <div className="flex flex-wrap gap-1.5">
                          {deviceTypeNames.map((t) => {
                            const on = draft.applicableDeviceTypes.includes(t);
                            return (
                              <button
                                key={t}
                                type="button"
                                onClick={() =>
                                  setDraft((d) => ({
                                    ...d,
                                    applicableDeviceTypes: on
                                      ? d.applicableDeviceTypes.filter((x) => x !== t)
                                      : [...d.applicableDeviceTypes, t],
                                  }))
                                }
                                className={cn(
                                  "min-h-8 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                                  on
                                    ? "bg-foreground text-background"
                                    : "bg-muted text-muted-foreground hover:text-foreground",
                                )}
                              >
                                {t}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    <div className="flex justify-end gap-2">
                      <Button type="button" variant="ghost" onClick={() => setFormFor(null)}>
                        Cancel
                      </Button>
                      <Button type="button" onClick={() => saveDraft(c.id)}>
                        {draft.id ? "Save changes" : "Add service"}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
