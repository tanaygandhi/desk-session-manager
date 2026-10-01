import { describe, expect, it } from "vitest";

import { friendlyWriteError } from "./errors";

describe("friendlyWriteError", () => {
  it("explains a duplicate name instead of the raw constraint error", () => {
    const err = {
      code: "23505",
      message: 'duplicate key value violates unique constraint "stations_tenant_id_name_key"',
    };
    expect(friendlyWriteError(err, { thing: "station", name: "PS5 1" }).message).toBe(
      "A station named “PS5 1” already exists. Pick a different name.",
    );
    expect(friendlyWriteError(err, { thing: "type" }).message).toBe(
      "A type already exists. Pick a different name.",
    );
  });

  it("explains in-use, permission and network failures", () => {
    expect(
      friendlyWriteError({ code: "23503", message: "fk" }, { thing: "station" }).message,
    ).toMatch(/still in use/);
    expect(
      friendlyWriteError({ code: "42501", message: "permission denied" }, { thing: "station" })
        .message,
    ).toMatch(/permission/);
    expect(
      friendlyWriteError(new TypeError("Failed to fetch"), { thing: "station" }).message,
    ).toMatch(/No connection/);
  });

  it("passes other messages through", () => {
    expect(
      friendlyWriteError({ message: "Station limit reached" }, { thing: "station" }).message,
    ).toBe("Station limit reached");
  });
});
