import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import { solveChallenge, type Challenge } from "./challenge";

const make = (salt: string, n: number, max = 5000): Challenge => ({
  salt,
  challenge: createHash("sha256")
    .update(salt + n)
    .digest("hex"),
  signature: "s".repeat(64),
  maxnumber: max,
});

describe("solveChallenge", () => {
  it("finds the hidden number and echoes the signed fields back", async () => {
    const c = make("0123456789abcdef01234567.1900000000", 3217);
    const r = await solveChallenge(c);
    expect(r).toEqual({
      salt: c.salt,
      challenge: c.challenge,
      signature: c.signature,
      number: 3217,
    });
  });
  it("finds 0 and the maximum", async () => {
    expect((await solveChallenge(make("aa.1", 0)))?.number).toBe(0);
    expect((await solveChallenge(make("bb.1", 5000)))?.number).toBe(5000);
  });
  it("gives up (null) when the number is out of range", async () => {
    expect(await solveChallenge(make("cc.1", 9000, 100))).toBeNull();
  });
  it("stops when aborted", async () => {
    const ctl = new AbortController();
    ctl.abort();
    expect(await solveChallenge(make("dd.1", 4000), { signal: ctl.signal })).toBeNull();
  });
});
