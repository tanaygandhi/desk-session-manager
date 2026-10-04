import { beforeEach, describe, expect, it, vi } from "vitest";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

async function fresh(opts: { session?: Storage; local?: Storage } = {}) {
  vi.resetModules();
  vi.stubGlobal("window", {
    sessionStorage: opts.session ?? memoryStorage(),
    localStorage: opts.local ?? memoryStorage(),
  });
  return import("./active-branch");
}

describe("active branch", () => {
  beforeEach(() => vi.unstubAllGlobals());

  it("starts on the home branch and sends no header", async () => {
    const m = await fresh();
    m.loadActiveBranch(USER);
    expect(m.activeBranchId()).toBe(null);
    expect(m.branchHeaderFor("https://x.supabase.co/rest/v1/stations")).toEqual({});
  });

  it("sends the header on database calls only", async () => {
    const m = await fresh();
    m.loadActiveBranch(USER);
    m.setActiveBranch(A);
    expect(m.branchHeaderFor("https://x.supabase.co/rest/v1/rpc/list_my_branches")).toEqual({
      [m.BRANCH_HEADER]: A,
    });
    expect(m.branchHeaderFor("https://x.supabase.co/auth/v1/user")).toEqual({});
    expect(m.branchHeaderFor("https://x.supabase.co/functions/v1/stop-session")).toEqual({});
  });

  it("survives a refresh in the same tab, and seeds a new tab", async () => {
    const session = memoryStorage();
    const local = memoryStorage();
    let m = await fresh({ session, local });
    m.loadActiveBranch(USER);
    m.setActiveBranch(A);

    m = await fresh({ session, local }); // refresh
    m.loadActiveBranch(USER);
    expect(m.activeBranchId()).toBe(A);

    m = await fresh({ local }); // new tab: no session storage yet
    m.loadActiveBranch(USER);
    expect(m.activeBranchId()).toBe(A);
  });

  it("keeps each tab's own choice", async () => {
    const local = memoryStorage();
    const tab1 = memoryStorage();
    let m = await fresh({ session: tab1, local });
    m.loadActiveBranch(USER);
    m.setActiveBranch(A);
    m = await fresh({ session: memoryStorage(), local });
    m.loadActiveBranch(USER);
    m.setActiveBranch(B); // tab 2 switches; local now says B
    m = await fresh({ session: tab1, local }); // tab 1 refreshes
    m.loadActiveBranch(USER);
    expect(m.activeBranchId()).toBe(A);
  });

  it("never uses another user's choice, and clears on sign-out", async () => {
    const local = memoryStorage();
    let m = await fresh({ local });
    m.loadActiveBranch(USER);
    m.setActiveBranch(A);
    m = await fresh({ local });
    m.loadActiveBranch(OTHER);
    expect(m.activeBranchId()).toBe(null);
    m.loadActiveBranch(null);
    expect(m.activeBranchId()).toBe(null);
  });

  it("ignores values that aren't branch ids", async () => {
    const local = memoryStorage();
    local.setItem(`byob_branch_${USER}`, "not-a-branch");
    const m = await fresh({ local });
    m.loadActiveBranch(USER);
    expect(m.activeBranchId()).toBe(null);
    m.setActiveBranch("x");
    expect(m.activeBranchId()).toBe(null);
  });

  it("tells listeners about a switch", async () => {
    const m = await fresh();
    m.loadActiveBranch(USER);
    const seen: (string | null)[] = [];
    m.subscribeActiveBranch(() => seen.push(m.activeBranchId()));
    m.setActiveBranch(B);
    m.setActiveBranch(B);
    m.setActiveBranch(null);
    expect(seen).toEqual([B, null]);
  });
});
