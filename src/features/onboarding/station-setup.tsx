/**
 * Onboarding "Your Stations" step + reusable Add Station form/modal and the
 * dashboard empty state. All Supabase calls go through the settings API layer.
 */
import { useCallback, useEffect, useState } from "react";
import { AlertCircle, LayoutGrid, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  createDeviceType,
  createStation,
  deleteStationRow,
  fetchDeviceTypeOptions,
  fetchSettingsStations,
  updateStationRow,
  type DeviceTypeOption,
} from "@/features/settings/api";
import type { SettingsStation } from "@/features/settings/settings-tabs";
import { track } from "@/lib/posthog";

/* ---------------------------------------------------------- add station form */

export function AddStationForm({
  types,
  onTypesChange,
  onCreated,
  onCancel,
  nextOrder,
}: {
  types: DeviceTypeOption[];
  onTypesChange: (types: DeviceTypeOption[]) => void;
  onCreated: () => Promise<void> | void;
  onCancel?: () => void;
  nextOrder: number;
}) {
  const [name, setName] = useState("");
  const [typeId, setTypeId] = useState<string>(types[0]?.id ?? "");
  const [newType, setNewType] = useState("");
  const [showNewType, setShowNewType] = useState(types.length === 0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!typeId && types[0]) setTypeId(types[0].id);
  }, [types, typeId]);

  const addType = async () => {
    const label = newType.trim();
    if (!label) return;
    // Already there (e.g. "Racing Rig" is a default): just pick it.
    const existing = types.find((t) => t.name.trim().toLowerCase() === label.toLowerCase());
    if (existing) {
      setTypeId(existing.id);
      setNewType("");
      setShowNewType(false);
      toast.info(`"${existing.name}" already exists, so it's selected`);
      return;
    }
    try {
      const created = await createDeviceType(label);
      onTypesChange([...types, created]);
      setTypeId(created.id);
      setNewType("");
      setShowNewType(false);
      toast.success(`Added type "${created.name}"`);
    } catch (err) {
      toast.error("Couldn't add type", { description: (err as Error)?.message });
    }
  };

  const submit = async () => {
    const label = name.trim();
    if (!label) {
      toast.error("Station name is required");
      return;
    }
    setBusy(true);
    try {
      const type = types.find((t) => t.id === typeId);
      await createStation({
        name: label,
        type: (type?.name ?? "PC") as SettingsStation["type"],
        sortOrder: nextOrder,
        deviceTypeId: typeId || null,
      });
      track("station_added", { device_type: type?.name });
      setName("");
      await onCreated();
      toast.success(`${label} added`);
    } catch (err) {
      toast.error("Couldn't add station", { description: (err as Error)?.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="new-station-name">Station name</Label>
        <Input
          id="new-station-name"
          value={name}
          maxLength={40}
          placeholder={`e.g. ${types.find((t) => t.id === typeId)?.name ?? "Station"} 1`}
          className="h-10"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void submit();
          }}
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label>Type</Label>
          <button
            type="button"
            className="text-xs font-medium text-primary hover:underline"
            onClick={() => setShowNewType((v) => !v)}
          >
            {showNewType && types.length > 0 ? "Choose existing type" : "+ Add type"}
          </button>
        </div>
        {showNewType ? (
          <div className="flex items-center gap-2">
            <Input
              value={newType}
              placeholder="New type name"
              maxLength={30}
              className="h-10"
              onChange={(e) => setNewType(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void addType();
              }}
            />
            <Button type="button" variant="outline" size="sm" onClick={() => void addType()}>
              Save
            </Button>
          </div>
        ) : (
          <Select value={typeId} onValueChange={setTypeId}>
            <SelectTrigger className="h-10">
              <SelectValue placeholder="Select a type" />
            </SelectTrigger>
            <SelectContent>
              {types.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      <div className="flex items-center gap-2 pt-1">
        <Button size="sm" onClick={() => void submit()} disabled={busy}>
          {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
          Add station
        </Button>
        {onCancel && (
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ station list */

function StationRow({
  station,
  canDelete,
  onRename,
  onDelete,
}: {
  station: SettingsStation;
  canDelete: boolean;
  /** Resolves false when the rename was refused (the field goes back). */
  onRename: (name: string) => Promise<boolean>;
  onDelete: () => Promise<void>;
}) {
  const [value, setValue] = useState(station.name);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => setValue(station.name), [station.name]);

  const commit = async () => {
    const next = value.trim();
    if (!next || next === station.name) {
      setValue(station.name);
      return;
    }
    if (!(await onRename(next))) setValue(station.name);
  };

  return (
    <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-3">
      <Input
        value={value}
        maxLength={40}
        className="h-9 flex-1 border-transparent bg-transparent px-2 font-medium hover:border-input focus-visible:border-input"
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") setValue(station.name);
        }}
        aria-label={`Rename ${station.name}`}
      />
      <Badge variant="secondary" className="shrink-0">
        {station.type}
      </Badge>
      {confirming ? (
        <div className="flex shrink-0 items-center gap-1">
          <Button size="sm" variant="destructive" className="h-8" onClick={() => void onDelete()}>
            Remove?
          </Button>
          <Button size="sm" variant="ghost" className="h-8" onClick={() => setConfirming(false)}>
            No
          </Button>
        </div>
      ) : (
        <Button
          size="icon"
          variant="ghost"
          className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
          disabled={!canDelete}
          title={canDelete ? "Remove station" : "At least one station is required"}
          onClick={() => setConfirming(true)}
          aria-label={`Remove ${station.name}`}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}

/* ------------------------------------------------- onboarding step wrapper */

export function StationSetupStep({ onContinue }: { onContinue: () => void }) {
  const [stations, setStations] = useState<SettingsStation[]>([]);
  const [types, setTypes] = useState<DeviceTypeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      const [rows, opts] = await Promise.all([
        fetchSettingsStations(),
        fetchDeviceTypeOptions().catch(() => [] as DeviceTypeOption[]),
      ]);
      setStations(rows);
      setTypes(opts);
      setFailed(false);
    } catch (err) {
      console.error("[Onboarding] Station load failed:", err);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rename = async (id: string, name: string): Promise<boolean> => {
    try {
      await updateStationRow(id, { name });
      setStations((prev) => prev.map((s) => (s.id === id ? { ...s, name } : s)));
      toast.success("Station renamed");
      return true;
    } catch (err) {
      toast.error("Couldn't rename station", { description: (err as Error)?.message });
      void load();
      return false;
    }
  };

  const remove = async (id: string) => {
    try {
      await deleteStationRow(id);
      setStations((prev) => prev.filter((s) => s.id !== id));
      toast.success("Station removed");
    } catch (err) {
      toast.error("Couldn't remove station", { description: (err as Error)?.message });
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Set up your stations</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Add the stations you want to track — you can always add, rename, or remove them later in
        Settings.
      </p>

      <div className="mt-8 space-y-3">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full rounded-lg" />
          ))
        ) : failed ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-card p-8 text-center">
            <AlertCircle className="h-7 w-7 text-muted-foreground" />
            <p className="max-w-sm text-sm text-muted-foreground">
              We created your defaults but couldn't load them. You can customize stations anytime in
              Settings.
            </p>
          </div>
        ) : (
          <>
            {stations.map((s) => (
              <StationRow
                key={s.id}
                station={s}
                canDelete={stations.length > 1}
                onRename={(name) => rename(s.id, name)}
                onDelete={() => remove(s.id)}
              />
            ))}
            {stations.length === 0 && (
              <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                No stations yet — add your first one below.
              </p>
            )}

            {adding ? (
              <div className="rounded-xl border border-border bg-card p-4">
                <AddStationForm
                  types={types}
                  onTypesChange={setTypes}
                  nextOrder={stations.length + 1}
                  onCancel={() => setAdding(false)}
                  onCreated={async () => {
                    setAdding(false);
                    await load();
                  }}
                />
              </div>
            ) : (
              <Button variant="outline" className="w-full" onClick={() => setAdding(true)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Add Station
              </Button>
            )}
          </>
        )}
      </div>

      <Button onClick={onContinue} className="mt-8 h-11 w-full">
        Continue to Dashboard
      </Button>
    </div>
  );
}

/* --------------------------------------------------- dashboard empty state */

export function AddStationModal({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => Promise<void> | void;
}) {
  const [types, setTypes] = useState<DeviceTypeOption[]>([]);
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!open) return;
    void (async () => {
      try {
        const [opts, rows] = await Promise.all([
          fetchDeviceTypeOptions(),
          fetchSettingsStations().catch(() => [] as SettingsStation[]),
        ]);
        setTypes(opts);
        setCount(rows.length);
      } catch (err) {
        console.warn("[Stations] Device type load failed:", (err as Error)?.message);
      }
    })();
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add station</DialogTitle>
        </DialogHeader>
        <AddStationForm
          types={types}
          onTypesChange={setTypes}
          nextOrder={count + 1}
          onCancel={() => onOpenChange(false)}
          onCreated={async () => {
            onOpenChange(false);
            await onCreated();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

export function EmptyStationsState({
  onRefresh,
  onGoToSettings,
}: {
  onRefresh: () => Promise<void> | void;
  onGoToSettings: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-12 flex flex-col items-center gap-3 text-center">
      <div className="grid h-14 w-14 place-items-center rounded-full bg-muted text-muted-foreground">
        <LayoutGrid className="h-7 w-7" />
      </div>
      <h3 className="text-lg font-semibold">No stations yet</h3>
      <p className="max-w-sm text-sm text-muted-foreground">
        Add your first station to start managing sessions.
      </p>
      <Button onClick={() => setOpen(true)}>
        <Plus className="mr-1.5 h-4 w-4" />
        Add Station
      </Button>
      <button
        type="button"
        onClick={onGoToSettings}
        className="text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        Or configure stations in Settings →
      </button>
      <AddStationModal open={open} onOpenChange={setOpen} onCreated={onRefresh} />
    </div>
  );
}
