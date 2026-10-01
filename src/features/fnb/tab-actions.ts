import { toast } from "sonner";
import { loadFnbMenu, menuItemId } from "@/features/fnb/menu-store";
import { fetchSessionOrders, removeSessionOrder } from "@/features/fnb/api";
import { takeOffTab, tabFromOrders } from "@/features/fnb/tab";
import { sessionActionError } from "@/features/sessions/session-flow";
import { type FnbItem } from "@/features/stations/model";

/**
 * Server first (audit H1): take F&B off a session's tab. The −/remove/Clear all
 * buttons used to change only the screen while checkout billed the stored
 * orders, so a drink taken off was still charged. Returns the new tab; on a
 * failure it says why and returns the tab as the server has it.
 */
export async function removeFromSessionTab(
  sessionId: string | undefined,
  items: FnbItem[],
  name: string,
  quantity: number | null,
): Promise<FnbItem[]> {
  const itemId = items.find((i) => i.name === name)?.itemId ?? menuItemId(name);
  if (!sessionId || !itemId) {
    toast.error(`Couldn't remove ${name}`, { description: "This session isn't saved yet." });
    return items;
  }
  try {
    await removeSessionOrder(sessionId, itemId, quantity);
    void loadFnbMenu(); // stock came back
    return takeOffTab(items, name, quantity);
  } catch (err) {
    console.error("[Supabase] remove_session_order failed:", err);
    toast.error(`Couldn't remove ${name}`, { description: sessionActionError(err) });
    try {
      return tabFromOrders(await fetchSessionOrders(sessionId));
    } catch {
      return items;
    }
  }
}

/** "Clear all": each item off in turn; stops at the first refusal. */
export async function clearSessionTab(
  sessionId: string | undefined,
  items: FnbItem[],
): Promise<FnbItem[]> {
  let tab = items;
  for (const line of items) {
    tab = await removeFromSessionTab(sessionId, tab, line.name, null);
    if (tab.some((l) => l.name === line.name)) break;
  }
  return tab;
}
