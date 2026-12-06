/**
 * End-to-end simulation of the GST flow with WAGMI GAMING's REAL settings and
 * REAL rate cards (read from the database on 2026-09-21), over 300 random
 * sessions each. Compares what the checkout screen shows (client code:
 * mapRateCardRow -> tenantToProfile -> billing.ts -> the SessionDetails tax
 * arithmetic) with what the server stores (supabase/functions/stop-session:
 * billing.ts + its inline tax lines, copied verbatim).
 *
 *   npx vitest run src/lib/gst-flow.simulation.test.ts --reporter verbose
 */
import { describe, expect, it } from "vitest";

import { DEFAULT_CAFE_PROFILE } from "@/features/settings/settings-tabs";
import { mapRateCardRow, tenantToProfile } from "@/features/settings/api";
import * as client from "./billing";
import * as edge from "../../supabase/functions/stop-session/billing";

// --- WAGMI GAMING (aa2fbdfc...) as stored in the database ---------------
const WAGMI_TENANT_ROW = {
  tax_enabled: false,
  tax_rate: "18.00",
  tax_label: "GST",
  grace_period_minutes: 3,
};
const day = (o: Record<string, number>) =>
  Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), o]));
const CARD_ROWS = [
  {
    label: "Happy Hour",
    unit: "per hour",
    price_per_unit: "100.00",
    multiplayer_enabled: false,
    max_players: 1,
    extra_player_price: null,
    day_player_pricing: null,
  },
  {
    label: "Regular 30",
    unit: "per hour",
    price_per_unit: "50.00",
    multiplayer_enabled: false,
    max_players: 4,
    extra_player_price: null,
    day_player_pricing: day({}),
  },
  {
    label: "Regular 30",
    unit: "per 30 min",
    price_per_unit: "80.00",
    multiplayer_enabled: true,
    max_players: 4,
    extra_player_price: "50",
    day_player_pricing: day({ "2": 150, "3": 200, "4": 220 }),
  },
  {
    label: "Regular 60",
    unit: "per hour",
    price_per_unit: "150.00",
    multiplayer_enabled: true,
    max_players: 4,
    extra_player_price: "50",
    day_player_pricing: day({ "2": 250, "3": 300, "4": 350 }),
  },
  {
    label: "Regular 60",
    unit: "per hour",
    price_per_unit: "80.00",
    multiplayer_enabled: false,
    max_players: 4,
    extra_player_price: null,
    day_player_pricing: day({}),
  },
  {
    label: "Rig 1 hr",
    unit: "fixed",
    price_per_unit: "250.00",
    multiplayer_enabled: false,
    max_players: 1,
    extra_player_price: null,
    day_player_pricing: null,
  },
  {
    label: "Rig 2 hr",
    unit: "fixed",
    price_per_unit: "500.00",
    multiplayer_enabled: false,
    max_players: 1,
    extra_player_price: null,
    day_player_pricing: null,
  },
];

// Deterministic PRNG so a failure is reproducible.
function rng(seed: number) {
  return () => (seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32;
}
const r2 = (n: number) => Math.round(n * 100) / 100;

interface Sim {
  card: string;
  players: number;
  minutes: number;
  fnb: number;
  discount: number;
  subtotal: number;
  screen: { tax: number; total: number };
  server: { tax: number; total: number };
}

function simulate(
  screenProfileTaxEnabled: boolean,
  screenProfileRate: number,
  serverRow: { tax_enabled: boolean; tax_rate: string },
  n = 300,
): Sim[] {
  const rand = rng(42);
  const out: Sim[] = [];
  for (let i = 0; i < n; i++) {
    const row = CARD_ROWS[Math.floor(rand() * CARD_ROWS.length)];
    const players = 1 + Math.floor(rand() * 4);
    const minutes = 1 + Math.floor(rand() * 239);
    const fnb = Math.floor(rand() * 7) * 100;
    const discountPct = [0, 0, 10, 20, 30][Math.floor(rand() * 5)];
    const dow = Math.floor(rand() * 7);
    const grace = WAGMI_TENANT_ROW.grace_period_minutes;

    // ---- what the checkout SCREEN computes (client code) ----
    const cCard = mapRateCardRow(row as never);
    const unitC = client.resolveCardPrice(cCard, dow, players);
    const timeC = row.label.startsWith("Rig ")
      ? unitC
      : client.blocksWithGrace(minutes, row.label.includes("30") ? 30 : 60, grace) * unitC;
    const subtotal = timeC + fnb;
    const discount = r2((subtotal * discountPct) / 100);
    const net = Math.max(0, subtotal - discount); // SessionDetails: netAmount
    const taxRateScreen = screenProfileTaxEnabled ? Number(screenProfileRate) || 0 : 0; // index.tsx: taxRate prop
    const taxScreen = Math.round(((net * Math.max(0, taxRateScreen)) / 100) * 100) / 100;
    const totalScreen = Math.round((net + taxScreen) * 100) / 100;

    // ---- what the SERVER stores (stop-session, edge code) ----
    const eCard = row as unknown as edge.RateCardRow;
    const unitE = edge.resolveCardPrice(
      {
        ...eCard,
        price_per_unit: Number(row.price_per_unit),
        extra_player_price: row.extra_player_price == null ? null : Number(row.extra_player_price),
      } as edge.RateCardRow,
      dow,
      players,
    );
    const timeE = row.label.startsWith("Rig ")
      ? unitE
      : edge.blocksWithGrace(minutes, row.label.includes("30") ? 30 : 60, grace) * unitE;
    const subtotalE = timeE + fnb;
    const discountAmt = Math.max(0, Math.min(discount, subtotalE));
    const taxable = subtotalE - discountAmt;
    const taxRate = serverRow.tax_enabled === false ? 0 : Number(serverRow.tax_rate ?? 0); // verbatim rule
    const taxE = Math.round(taxable * (taxRate / 100) * 100) / 100;
    const totalE = taxable + taxE;

    out.push({
      card: `${row.label}/${row.unit}`,
      players,
      minutes,
      fnb,
      discount: discountPct,
      subtotal: subtotalE,
      screen: { tax: taxScreen, total: totalScreen },
      server: { tax: taxE, total: r2(totalE) },
    });
  }
  return out;
}

const show = (title: string, sims: Sim[]) => {
  const rows = sims.slice(0, 8).map((s) => ({
    session: `${s.card} ${s.players}p ${s.minutes}min +fnb${s.fnb} -${s.discount}%`,
    subtotal: s.subtotal,
    screen_tax: s.screen.tax,
    screen_total: s.screen.total,
    server_tax: s.server.tax,
    server_total: s.server.total,
    match: s.screen.total === s.server.total ? "OK" : "DIFF",
  }));
  console.log(`\n${title}\n`);
  console.table(rows);
};

describe("GST flow simulation, WAGMI GAMING real settings", () => {
  const profile = tenantToProfile(WAGMI_TENANT_ROW, DEFAULT_CAFE_PROFILE);

  it("A. GST OFF (WAGMI today), fixed screen: no GST anywhere, screen == server", () => {
    const sims = simulate(profile.taxEnabled, profile.taxRate, WAGMI_TENANT_ROW);
    show("A. GST OFF - fixed screen (300 random sessions; first 8 shown)", sims);
    expect(profile.taxEnabled).toBe(false);
    expect(sims.every((s) => s.screen.tax === 0 && s.server.tax === 0)).toBe(true);
    expect(sims.every((s) => s.screen.total === s.server.total)).toBe(true);
  });

  it("B. GST ON at 18%: screen == server on every session", () => {
    const row = { ...WAGMI_TENANT_ROW, tax_enabled: true };
    const p = tenantToProfile(row, DEFAULT_CAFE_PROFILE);
    const sims = simulate(p.taxEnabled, p.taxRate, row);
    show("B. GST ON 18% (first 8 shown)", sims);
    expect(sims.every((s) => s.server.tax > 0 || s.subtotal === 0)).toBe(true);
    expect(sims.every((s) => s.screen.total === s.server.total)).toBe(true);
    expect(
      sims.every(
        (s) =>
          Math.abs(s.server.tax - r2(((s.subtotal * (100 - s.discount)) / 100) * 0.18)) <= 0.02,
      ),
    ).toBe(true);
  });

  it("C. GST ON at a custom 5% rate: screen == server", () => {
    const row = { ...WAGMI_TENANT_ROW, tax_enabled: true, tax_rate: "5.00" };
    const p = tenantToProfile(row, DEFAULT_CAFE_PROFILE);
    const sims = simulate(p.taxEnabled, p.taxRate, row);
    expect(sims.every((s) => s.screen.total === s.server.total)).toBe(true);
  });

  it("D. THE OLD BUG (screen still on the built-in default, DB says OFF): every bill differs by 18%", () => {
    const sims = simulate(
      DEFAULT_CAFE_PROFILE.taxEnabled,
      DEFAULT_CAFE_PROFILE.taxRate,
      WAGMI_TENANT_ROW,
    );
    show("D. OLD BEHAVIOUR reproduced: screen used default GST ON, database says OFF", sims);
    const billable = sims.filter((s) => s.subtotal > 0);
    expect(billable.every((s) => s.screen.total > s.server.total)).toBe(true);
    const over = billable.reduce((a, s) => a + (s.screen.total - s.server.total), 0);
    console.log(
      `Old behaviour over-quoted ${billable.length} bills by ${r2(over)} rupees in total.`,
    );
  });
});
