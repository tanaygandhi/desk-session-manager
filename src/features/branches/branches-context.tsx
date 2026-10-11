import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import { useAuth } from "@/features/auth/auth-provider";
import { listMyBranches, type Branch } from "./api";
import { setActiveBranch, useActiveBranchId } from "./active-branch";

interface BranchesValue {
  /** null while loading the first time. Empty for PIN staff. */
  branches: Branch[] | null;
  /** The branch this tab is in (home branch when none chosen). */
  current: Branch | null;
  switchTo: (branchId: string) => void;
  refresh: () => Promise<void>;
  addingBranch: boolean;
  openAddBranch: () => void;
  closeAddBranch: () => void;
}

const BranchesCtx = createContext<BranchesValue>({
  branches: [],
  current: null,
  switchTo: () => {},
  refresh: async () => {},
  addingBranch: false,
  openAddBranch: () => {},
  closeAddBranch: () => {},
});

/** Loaded once the dashboard is reachable (signed in, 2FA passed). */
export function BranchesProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const activeId = useActiveBranchId();
  const [branches, setBranches] = useState<Branch[] | null>(null);
  const [addingBranch, setAddingBranch] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setBranches(await listMyBranches());
    } catch (err) {
      console.warn("[Branches] Branch list failed:", (err as Error)?.message);
      setBranches((prev) => prev ?? []);
    }
  }, []);

  useEffect(() => {
    setBranches(null);
    if (userId) void refresh();
  }, [userId, refresh]);

  // A remembered branch the user no longer has (or never had) → home branch.
  // The database would ignore it anyway; this keeps the screen in step.
  // Not while adding a branch: the wizard moves into the new branch itself.
  useEffect(() => {
    if (addingBranch) return;
    if (branches && activeId && !branches.some((b) => b.id === activeId)) setActiveBranch(null);
  }, [branches, activeId, addingBranch]);

  const current =
    branches?.find((b) => (activeId ? b.id === activeId : b.isHome)) ??
    branches?.find((b) => b.isHome) ??
    null;

  const switchTo = useCallback(
    (branchId: string) => {
      const target = branches?.find((b) => b.id === branchId);
      if (!target) return;
      // The home branch needs no header (works exactly as before branches).
      setActiveBranch(target.isHome ? null : target.id);
    },
    [branches],
  );

  return (
    <BranchesCtx.Provider
      value={{
        branches,
        current,
        switchTo,
        refresh,
        addingBranch,
        openAddBranch: () => setAddingBranch(true),
        closeAddBranch: () => {
          setAddingBranch(false);
          void refresh();
        },
      }}
    >
      {children}
    </BranchesCtx.Provider>
  );
}

export const useBranches = () => useContext(BranchesCtx);
