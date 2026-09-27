import { describe, expect, it, vi } from "vitest";

import { transferErrorMessage, transferRpcArgs, transferSession } from "./transfer";

describe("transferRpcArgs", () => {
  it("sends exactly transfer_station's three named arguments (Incident #7)", () => {
    const args = transferRpcArgs({ sessionId: "s1", toStationId: "st2", reason: "  pad broke " });
    // An extra key (p_from_station_id) made PostgREST return 404 for every transfer.
    expect(Object.keys(args).sort()).toEqual(["p_reason", "p_session_id", "p_to_station_id"]);
    expect(args).toEqual({ p_session_id: "s1", p_to_station_id: "st2", p_reason: "pad broke" });
  });

  it("sends null for an empty reason", () => {
    expect(transferRpcArgs({ sessionId: "s1", toStationId: "st2", reason: "  " }).p_reason).toBe(
      null,
    );
    expect(transferRpcArgs({ sessionId: "s1", toStationId: "st2" }).p_reason).toBe(null);
  });
});

describe("transferSession", () => {
  it("reports success only after the server call resolves", async () => {
    const call = vi.fn().mockResolvedValue(undefined);
    await expect(transferSession({ sessionId: "s1", toStationId: "st2" }, call)).resolves.toEqual({
      ok: true,
    });
    expect(call).toHaveBeenCalledWith({ sessionId: "s1", toStationId: "st2" });
  });

  it("reports failure instead of pretending the move happened", async () => {
    const call = vi.fn().mockRejectedValue({ message: 'Target station "PC 1" is occupied' });
    await expect(transferSession({ sessionId: "s1", toStationId: "st2" }, call)).resolves.toEqual({
      ok: false,
      message: "PC 1 already has a session running. Pick another station.",
    });
  });
});

describe("transferErrorMessage", () => {
  it("translates the server's errors for staff", () => {
    expect(transferErrorMessage(new Error("Session is not active (status: completed)"))).toMatch(
      /already ended/,
    );
    expect(transferErrorMessage(new Error("Cannot transfer to the same station"))).toMatch(
      /different station/,
    );
    expect(transferErrorMessage(new TypeError("Failed to fetch"))).toMatch(/No connection/);
    expect(transferErrorMessage(new Error("Session not found"))).toBe(
      "Nothing was moved: Session not found",
    );
  });
});
