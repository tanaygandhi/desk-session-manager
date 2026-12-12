/**
 * DEV ONLY: an offline demo venue for design work (Impeccable live mode,
 * screenshots, critiques). Open the dev app with `?demo=1` to turn it on
 * (`?demo=0` turns it off); it then survives reloads. Every supabase.co
 * request is answered locally with fake data and a fake signed-in owner;
 * nothing reaches the real database. Called from src/lib/supabase.ts only when
 * `import.meta.env.DEV`, so production builds drop it entirely.
 *
 * `?demo=1&fresh=1` is a brand-new owner instead (2026-10-11, onboarding
 * work): no venue yet, so the onboarding wizard opens, and creating the
 * business, the starter setup, stations and price edits all happen in memory.
 * A reload starts over.
 */

const FLAG = "byob_demo_venue";
const UID = "00000000-0000-4000-8000-0000000000aa";
const HOME = "00000000-0000-4000-8000-0000000000bb";
const B2 = "00000000-0000-4000-8000-0000000000cc";

type Json = Record<string, unknown>;

function demoOn(): boolean {
  try {
    const q = new URLSearchParams(window.location.search).get("demo");
    if (q === "1") window.localStorage.setItem(FLAG, "1");
    if (q === "0") window.localStorage.removeItem(FLAG);
    return window.localStorage.getItem(FLAG) === "1";
  } catch {
    return false;
  }
}

const b64 = (o: Json) =>
  btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

function data() {
  const ago = (h: number) => new Date(Date.now() - h * 3600e3).toISOString();
  const dt = {
    ps5: { id: "d1", name: "PS5", icon: "Gamepad2", color: null },
    pc: { id: "d2", name: "PC", icon: "Monitor", color: null },
    rig: { id: "d3", name: "Racing Rig", icon: "Car", color: null },
  };
  const st = (id: string, name: string, type: Json, status: string, i: number) => ({
    id,
    name,
    status,
    sort_order: i,
    billing_mode: "time",
    device_type_id: type.id,
    device_type: type,
  });
  const stations = [
    st("s1", "PS5-1", dt.ps5, "occupied", 1),
    st("s2", "PS5-2", dt.ps5, "occupied", 2),
    st("s3", "PS5-3", dt.ps5, "available", 3),
    st("s4", "PS5-4", dt.ps5, "occupied", 4),
    st("s5", "PC-1", dt.pc, "occupied", 5),
    st("s6", "PC-2", dt.pc, "available", 6),
    st("s7", "PC-3", dt.pc, "available", 7),
    st("s8", "RIG-1", dt.rig, "occupied", 8),
  ];
  const sess = (
    id: string,
    station: string,
    h: number,
    name: string,
    label: string,
    price: number,
    extra: Json = {},
  ) => ({
    id,
    station_id: station,
    customer_name: name,
    started_at: ago(h),
    status: "active",
    billing_mode: "time",
    rate_label: label,
    rate_price: price,
    total_paused_seconds: 0,
    player_count: 1,
    session_players: [],
    session_pauses: [],
    session_orders: [],
    ...extra,
  });
  const sessions = [
    // At the 59th minute: shows the block-ending light (station-board).
    // TV timer (booked_minutes): 1 min left here, 6 min on s4, 30 min on s8 (TV offline).
    sess("x1", "s1", 0.985, "Rahul M", "Regular 60", 150, {
      booked_minutes: 60,
      session_orders: [{ item_id: "i1", item_name: "Cold Coffee", quantity: 2, line_total: 160 }],
    }),
    sess("x2", "s2", 7.2, "Priya S", "Regular 60", 150),
    sess("x3", "s4", 1.4, "Arjun K", "Regular 30", 80, {
      booked_minutes: 90,
      player_count: 2,
      session_players: [{ id: "p1", player_name: "Dev", player_phone: null }],
    }),
    sess("x4", "s5", 0.35, "Sneha D", "Regular 60", 150, {
      status: "paused",
      total_paused_seconds: 300,
      session_pauses: [{ paused_at: ago(0.1), resumed_at: null }],
    }),
    sess("x5", "s8", 0.5, "Vikram R", "Rig 1 hr", 250, { booked_minutes: 60 }),
  ];
  const rateCards = [
    {
      id: "r1",
      label: "Regular 60",
      description: "Standard hourly rate",
      price_per_unit: 150,
      unit: "per hour",
      applicable_device_types: ["PS5", "PC"],
      is_happy_hour: false,
      sort_order: 1,
      active: true,
      multiplayer_enabled: true,
      max_players: 4,
      extra_player_price: 50,
    },
    {
      id: "r2",
      label: "Regular 30",
      description: "Half-hour rate",
      price_per_unit: 80,
      unit: "per 30 min",
      applicable_device_types: ["PS5", "PC"],
      is_happy_hour: false,
      sort_order: 2,
      active: true,
      multiplayer_enabled: true,
      max_players: 4,
      extra_player_price: 30,
    },
    {
      id: "r3",
      label: "Happy Hour",
      description: "Weekday 10AM-1PM",
      price_per_unit: 100,
      unit: "per hour",
      applicable_device_types: ["PS5", "PC"],
      is_happy_hour: true,
      happy_hour_days: [1, 2, 3, 4, 5],
      happy_hour_start: 10,
      happy_hour_end: 13,
      sort_order: 3,
      active: true,
    },
    {
      id: "r4",
      label: "Rig 1 hr",
      description: "Racing Rig - 1 hour slot",
      price_per_unit: 250,
      unit: "fixed",
      applicable_device_types: ["Racing Rig"],
      sort_order: 4,
      active: true,
    },
  ];
  const fnbItems = [
    {
      id: "i1",
      name: "Cold Coffee",
      price: 80,
      category_id: "c1",
      stock: 18,
      active: true,
      sort_order: 1,
      fnb_categories: { name: "Drinks" },
    },
    {
      id: "i2",
      name: "Red Bull",
      price: 125,
      category_id: "c1",
      stock: 0,
      active: true,
      sort_order: 2,
      fnb_categories: { name: "Drinks" },
    },
    {
      id: "i3",
      name: "Maggi",
      price: 60,
      category_id: "c2",
      stock: null,
      active: true,
      sort_order: 3,
      fnb_categories: { name: "Snacks" },
    },
    {
      id: "i4",
      name: "Nachos",
      price: 140,
      category_id: "c2",
      stock: 6,
      active: true,
      sort_order: 4,
      fnb_categories: { name: "Snacks" },
    },
  ];
  const today = new Date(Date.now() + 5.5 * 3600e3);
  const isoDay = (d: number) => new Date(today.getTime() - d * 864e5).toISOString().slice(0, 10);
  const rev = [3200, 1390, 740, 1010, 2210, 2890, 1980, 2460, 1720, 900, 1500, 2600, 3100, 1200];
  const daily = rev.map((r, d) => ({
    tenant_id: HOME,
    metric_date: isoDay(d),
    total_revenue: r,
    total_sessions: Math.round(r / 230),
    avg_session_duration: 74,
    avg_occupancy_rate: 0.31,
    new_customers: d % 3,
    fnb_revenue: Math.round(r * 0.2),
    service_revenue: 0,
  }));
  const hourly: Json[] = [];
  for (let d = 0; d < 7; d++)
    for (let h = 0; h < 24; h++) {
      const t = new Date(
        Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - d, h) -
          5.5 * 3600e3,
      );
      if (t.getTime() > Date.now()) continue;
      const busy = h >= 15 && h <= 22 ? 3 : h >= 11 && h < 15 ? 1 : h <= 2 ? 1 : 0;
      hourly.push({
        tenant_id: HOME,
        metric_hour: t.toISOString(),
        day_of_week: new Date(t.getTime() + 5.5 * 3600e3).getUTCDay(),
        hour_of_day: h,
        session_count: busy,
        occupied_minutes: busy * 45,
        available_minutes: 480,
        revenue: busy * 150,
      });
    }
  // Analytics F&B view: two weeks of order lines, a third of them counter sales.
  const billed = {
    status: "completed",
    voided_at: null,
    payment_method: "upi",
    discount_reason: null,
  };
  const fnbOrders: Json[] = [];
  for (let d = 0; d < 14; d++)
    fnbItems.forEach((it, k) => {
      const qty = ((d + k) % 3) + (k === 0 ? 2 : 0);
      if (qty === 0) return;
      fnbOrders.push({
        item_id: it.id,
        item_name: it.name,
        item_category: it.fnb_categories.name,
        session_id: (d + k) % 3 === 0 ? null : `demo-s${d}-${k % 2}`,
        quantity: qty,
        line_total: qty * it.price,
        ordered_at: new Date(Date.now() - d * 864e5 - (k + 2) * 3600e3).toISOString(),
        sessions: (d + k) % 3 === 0 ? null : billed,
      });
    });
  const names = ["Kabir", "Ananya", "Rohit", "Meera", "Ishaan", "Zoya", "Neel", "Tara"];
  const invoices = names.map((n, i) => ({
    id: "inv" + i,
    invoice_number: "INV-" + String(212 - i).padStart(4, "0"),
    session_id: "old" + i,
    customer_name: n,
    business_name: "WAGMI Gaming",
    subtotal: 300 + i * 40,
    discount_amount: 0,
    tax_label: "GST",
    tax_rate: 18,
    tax_amount: Math.round((300 + i * 40) * 18) / 100,
    total: Math.round((300 + i * 40) * 118) / 100,
    payment_method: ["cash", "upi", "upi", "cash", "card", "upi", "cash", "upi"][i],
    status: "paid",
    issued_at: ago(i * 2 + 1),
    paid_at: ago(i * 2 + 1),
    created_at: ago(i * 2 + 1),
  }));
  const shift = {
    id: "sh1",
    staff_id: UID,
    staff_name: "Aarav Shah",
    status: "active",
    started_at: ago(5),
    ended_at: null,
    total_sessions: 0,
    total_revenue: 0,
  };
  const tables: Record<string, Json[]> = {
    profiles: [
      {
        id: UID,
        tenant_id: HOME,
        role: "owner",
        display_name: "Aarav Shah",
        created_at: "2026-08-01T00:00:00Z",
      },
    ],
    tenants: [
      {
        id: HOME,
        name: "WAGMI Gaming",
        branch_name: "Koramangala",
        slug: "wagmi-gaming",
        currency: "₹",
        business_type: "gaming",
        tax_rate: 18,
        tax_enabled: true,
        tax_label: "GST",
        gstin: "29ABCDE1234F1Z5",
        address: "80 Feet Rd, Koramangala, Bengaluru",
        contact_phone: "+91 98765 43210",
        open_time: "11:00",
        close_time: "02:00",
        grace_period_minutes: 3,
        invoice_prefix: "INV",
      },
    ],
    stations,
    rate_cards: rateCards,
    device_types: [dt.ps5, dt.pc, dt.rig].map((d, i) => ({ ...d, sort_order: i + 1 })),
    fnb_items: fnbItems,
    fnb_categories: [
      { id: "c1", name: "Drinks", sort_order: 1 },
      { id: "c2", name: "Snacks", sort_order: 2 },
    ],
    // Add-ons: one on the business rate, one with its own rate.
    service_categories: [{ id: "sc1", name: "Extras", sort_order: 1 }],
    services: [
      {
        id: "sv1",
        category_id: "sc1",
        name: "Controller rental",
        price: 50,
        tax_rate: null,
        active: true,
        sort_order: 1,
      },
      {
        id: "sv2",
        category_id: "sc1",
        name: "Headset rental",
        price: 100,
        tax_rate: 5,
        active: true,
        sort_order: 2,
      },
    ],
    invoices,
    // History for the roster's hours: Ravi's evenings, Aarav's afternoons.
    shifts: [
      shift,
      ...[1, 2, 3, 5, 6].map((d) => ({
        id: `shr${d}`,
        staff_id: "sp2",
        staff_name: "Ravi",
        status: "ended",
        started_at: ago(d * 24 + 6),
        ended_at: ago(d * 24 - 1),
      })),
      ...[1, 3].map((d) => ({
        id: `sha${d}`,
        staff_id: "sp1",
        staff_name: "Aarav Shah",
        status: "ended",
        started_at: ago(d * 24 + 9),
        ended_at: ago(d * 24 + 5),
      })),
    ],
    daily_metrics: daily,
    hourly_metrics: hourly,
    session_orders: fnbOrders,
    module_config: [
      {
        id: "mc",
        tenant_id: HOME,
        modules: ["stations", "sessions", "bookings", "fnb", "analytics", "invoices", "staff"].map(
          (k) => ({ key: k, enabled: true }),
        ),
      },
    ],
    staff_pins: [
      {
        id: "sp1",
        tenant_id: HOME,
        name: "Aarav Shah (Owner)",
        role: "owner",
        phone: null,
        active: true,
        week_off_days: [],
        last_login_at: ago(1),
        created_at: "2026-08-01T00:00:00Z",
      },
      {
        id: "sp2",
        tenant_id: HOME,
        name: "Ravi",
        role: "staff",
        phone: null,
        active: true,
        week_off_days: [2],
        last_login_at: ago(3),
        created_at: "2026-08-10T00:00:00Z",
      },
      {
        id: "sp3",
        tenant_id: HOME,
        name: "Meera",
        role: "staff",
        phone: null,
        active: true,
        week_off_days: [1],
        last_login_at: ago(30),
        created_at: "2026-09-02T00:00:00Z",
      },
    ],
    // Staff time off: Meera on leave from today, Ravi was off sick; Diwali closed.
    staff_time_off: [
      {
        id: "to1",
        staff_id: "sp3",
        kind: "leave",
        from_date: isoDay(0),
        to_date: isoDay(-2),
        note: "Family wedding",
      },
      {
        id: "to2",
        staff_id: "sp2",
        kind: "sick",
        from_date: isoDay(4),
        to_date: isoDay(4),
        note: null,
      },
    ],
    venue_closures: [{ id: "vc1", closed_on: isoDay(-14), reason: "Diwali" }],
    // BYOB TV: five stations with a TV; RIG-1's has been offline for 2 hours.
    station_tvs: [
      { station_id: "s1", countdown_seconds: 120, last_seen_at: ago(0) },
      { station_id: "s2", countdown_seconds: 120, last_seen_at: ago(0) },
      { station_id: "s4", countdown_seconds: 60, last_seen_at: ago(0) },
      { station_id: "s8", countdown_seconds: 120, last_seen_at: ago(2) },
      // Just linked, hasn't checked in yet.
      { station_id: "s3", countdown_seconds: 120, last_seen_at: null },
    ],
  };
  const rpc: Record<string, unknown> = {
    list_my_branches: [
      {
        id: HOME,
        name: "WAGMI Gaming",
        branch_name: "Koramangala",
        slug: "wagmi-gaming",
        color: "#22E5FF",
        business_type: "gaming",
        stations: 8,
        live_sessions: 5,
        is_home: true,
      },
      {
        id: B2,
        name: "WAGMI Gaming",
        branch_name: "Indiranagar",
        slug: "wagmi-gaming-indiranagar",
        color: "#FF4FD8",
        business_type: "gaming",
        stations: 6,
        live_sessions: 2,
        is_home: false,
      },
    ],
    // Made-up customers; two pairs share a phone so the Customers screen's
    // "same phone" notice and Merge can be designed and checked.
    list_customers: [
      demoCustomer("dc1", "Priya S", "9000000101", 14, 4210, 120, -1),
      demoCustomer("dc2", "Priya Sharma", "+91 90000 00101", 2, 460, 15, -20),
      demoCustomer("dc3", "Arjun K", "9000000102", 9, 2890, 60, -2),
      demoCustomer("dc4", "Rahul M", "9000000103", 6, 1540, 30, -5),
      demoCustomer("dc5", "Rahul", "9000000103", 1, 150, 0, -40),
      demoCustomer("dc6", "Vikram R", "9000000104", 3, 885, 10, -9),
    ],
    merge_customers: { ok: true, kept: "dc1", moved_sessions: 2, moved_invoices: 2 },
    extend_session_time: { booked_minutes: 90 },
    make_session_open: { ok: true },
    tv_pair_claim: { station_id: "s3", replaced: false },
    station_tv_remove: { ok: true },
    // ?plan=free|delta|sigma (default sigma) previews the plan tiers.
    my_plan: demoPlan(),
    shift_summary: {
      shift_id: "sh1",
      status: "active",
      staff_name: "Aarav Shah",
      started_at: shift.started_at,
      ended_at: null,
      total_sessions: 11,
      total_revenue: 3200,
      total_fnb_revenue: 690,
      total_discount: 120,
      cash_collected: 1460,
      upi_collected: 1540,
      card_collected: 200,
      other_collected: 0,
      free_sessions: 0,
      avg_session_duration_min: 74,
      peak_occupancy: 6,
    },
  };
  return { tables, rpc, sessions, shift };
}

const DEMO_PLANS = [
  {
    code: "free",
    name: "Free",
    rank: 1,
    max_stations: 6,
    max_branches: 1,
    extra_branch_price: null,
    features: ["stations", "sessions", "pricing", "services"],
  },
  {
    code: "delta",
    name: "Delta",
    rank: 2,
    max_stations: 10,
    max_branches: 1,
    extra_branch_price: null,
    features: [
      "stations",
      "sessions",
      "pricing",
      "services",
      "bookings",
      "fnb",
      "shifts",
      "staff",
      "analytics",
      "invoices",
      "customers",
      "addons",
    ],
  },
  {
    code: "sigma",
    name: "Sigma",
    rank: 3,
    max_stations: null,
    max_branches: null,
    extra_branch_price: 49,
    features: [
      "stations",
      "sessions",
      "pricing",
      "services",
      "bookings",
      "fnb",
      "shifts",
      "staff",
      "analytics",
      "invoices",
      "customers",
      "addons",
      "smart_pricing",
      "online_booking",
      "rewards",
      "branches",
    ],
  },
];

/** `&fresh=1`: a signed-up owner with no venue yet (not remembered across loads). */
function freshOn(): boolean {
  try {
    return new URLSearchParams(window.location.search).get("fresh") === "1";
  } catch {
    return false;
  }
}

/** What seed_tenant_defaults creates, for the business types the wizard offers. */
function freshSeed(type: string) {
  const dts: Record<string, string[]> = {
    gaming: ["PS5", "PC", "Racing Rig"],
    barber: ["Chair"],
    coworking: ["Desk", "Meeting Room"],
    spa: ["Treatment Room"],
    repair: ["Service Bay"],
  };
  const deviceTypes = (dts[type] ?? ["Station"]).map((name, i) => ({
    id: `fd${i + 1}`,
    name,
    icon: null,
    color: null,
    sort_order: i + 1,
  }));
  const card = (id: string, label: string, price: number, unit: string, types: string[]) => ({
    id,
    label,
    description: "",
    price_per_unit: price,
    unit,
    applicable_device_types: types,
    is_happy_hour: false,
    active: true,
    sort_order: Number(id.slice(2)),
  });
  const rateCards =
    type === "gaming"
      ? [
          card("fr1", "Regular 60", 150, "per hour", ["PS5", "PC"]),
          card("fr2", "Regular 30", 80, "per 30 min", ["PS5", "PC"]),
          card("fr4", "Rig 30 min", 150, "fixed", ["Racing Rig"]),
          card("fr5", "Rig 1 hr", 250, "fixed", ["Racing Rig"]),
        ]
      : type === "coworking"
        ? [
            card("fr1", "Hot Desk - Hourly", 100, "per hour", ["Desk"]),
            card("fr2", "Hot Desk - Day Pass", 500, "fixed", ["Desk"]),
            card("fr3", "Meeting Room", 400, "per hour", ["Meeting Room"]),
          ]
        : [];
  const svc = (id: string, name: string, price: number, types: string[]) => ({
    id,
    category_id: "fsc1",
    name,
    price,
    tax_rate: null,
    active: true,
    estimated_minutes: 30,
    applicable_device_types: types,
    sort_order: Number(id.slice(3)),
  });
  const services =
    type === "barber"
      ? [
          svc("fsv1", "Haircut", 150, ["Chair"]),
          svc("fsv2", "Hair + Wash", 250, ["Chair"]),
          svc("fsv3", "Beard Trim", 100, ["Chair"]),
        ]
      : type === "spa"
        ? [svc("fsv1", "Swedish Massage", 1500, ["Treatment Room"])]
        : type === "repair"
          ? [svc("fsv1", "Express Service", 500, ["Service Bay"])]
          : [];
  return { deviceTypes, rateCards, services };
}

function demoPlan() {
  let code = "sigma";
  try {
    code = new URLSearchParams(window.location.search).get("plan") ?? "sigma";
  } catch {
    /* not in a browser */
  }
  const p = DEMO_PLANS.find((x) => x.code === code) ?? DEMO_PLANS[2];
  return { ...p, stations_used: 8, branches_used: p.code === "sigma" ? 2 : 1, plans: DEMO_PLANS };
}

/** Installs the demo venue when `?demo=1` was used. Must run before the Supabase client is created. */
function demoCustomer(
  id: string,
  name: string,
  phone: string,
  visits: number,
  spent: number,
  points: number,
  lastVisitDaysAgo: number,
) {
  return {
    id,
    customer_name_enc: name,
    customer_phone_enc: phone,
    total_sessions: visits,
    total_spent: spent,
    loyalty_points: points,
    last_visit: new Date(Date.now() + lastVisitDaysAgo * 86_400_000).toISOString(),
    active_membership_id: null,
    plan_name: null,
  };
}

export function installDemoVenue(supabaseUrl: string): boolean {
  if (typeof window === "undefined" || !demoOn()) return false;
  const ref = new URL(supabaseUrl).hostname.split(".")[0];
  const now = Math.floor(Date.now() / 1000);
  const access_token = [
    b64({ alg: "HS256", typ: "JWT" }),
    b64({
      sub: UID,
      role: "authenticated",
      // The demo owner has 2FA on and signed in with it, so the owner 2FA
      // screen (required from OWNER_MFA_REQUIRED_FROM) doesn't block the demo.
      aal: "aal2",
      exp: now + 86400,
      iat: now,
      session_id: "demo",
      email: "owner@wagmi.example",
      amr: [
        { method: "totp", timestamp: now },
        { method: "password", timestamp: now },
      ],
    }),
    "sig",
  ].join(".");
  const user = {
    id: UID,
    aud: "authenticated",
    role: "authenticated",
    email: "owner@wagmi.example",
    app_metadata: { provider: "email" },
    user_metadata: { full_name: "Aarav Shah" },
    factors: [
      {
        id: "demo-totp",
        factor_type: "totp",
        status: "verified",
        friendly_name: "Demo",
        created_at: "2026-08-01T00:00:00Z",
        updated_at: "2026-08-01T00:00:00Z",
      },
    ],
    created_at: "2026-08-01T00:00:00Z",
  };
  try {
    const ls = window.localStorage;
    ls.setItem(
      `sb-${ref}-auth-token`,
      JSON.stringify({
        access_token,
        refresh_token: "demo",
        token_type: "bearer",
        expires_in: 86400,
        expires_at: now + 86400,
        user,
      }),
    );
    ls.setItem(`byob_mfa_snooze_${UID}`, String(Date.now() + 864e5));
    ls.setItem(`byob_onboarding_complete_${UID}`, "true");
    ls.setItem(`byob_comfort_checkin_answered_${UID}`, "1");
  } catch {
    return false;
  }

  const { tables, rpc, sessions: liveSessions, shift } = data();
  const fresh = freshOn();
  let sessions = liveSessions;
  if (fresh) {
    for (const t of [
      "profiles",
      "tenants",
      "stations",
      "rate_cards",
      "device_types",
      "services",
      "service_categories",
      "invoices",
      "staff_pins",
      "fnb_items",
      "daily_metrics",
      "hourly_metrics",
      "session_orders",
    ])
      tables[t] = [];
    sessions = [];
    rpc.list_my_branches = [];
    rpc.my_plan = {
      ...DEMO_PLANS[0],
      stations_used: 0,
      branches_used: 1,
      plans: DEMO_PLANS,
    };
    try {
      window.localStorage.removeItem(`byob_onboarding_complete_${UID}`);
    } catch {
      /* the wizard still opens: no profile */
    }
  }
  const bodyOf = (init: RequestInit): Json => {
    try {
      const b = JSON.parse(String(init.body ?? "{}"));
      return Array.isArray(b) ? (b[0] ?? {}) : b;
    } catch {
      return {};
    }
  };
  /** fresh=1: the few writes onboarding makes, applied to the in-memory tables. */
  const freshRpc = (name: string, body: Json): unknown => {
    if (name === "create_tenant_with_owner") {
      const bizName = String(body.p_business_name ?? "My venue");
      const slug = bizName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      tables.tenants = [
        {
          id: HOME,
          name: bizName,
          branch_name: null,
          slug,
          currency: "₹",
          business_type: body.p_business_type,
          billing_mode: body.p_billing_mode,
          tax_rate: 18,
          tax_enabled: true,
          tax_label: "GST",
          gstin: null,
          grace_period_minutes: 3,
          invoice_prefix: "INV",
        },
      ];
      tables.profiles = [
        { id: UID, tenant_id: HOME, role: "owner", display_name: "Aarav Shah", created_at: "" },
      ];
      rpc.list_my_branches = [
        {
          id: HOME,
          name: bizName,
          branch_name: null,
          slug,
          color: "#22E5FF",
          business_type: body.p_business_type,
          stations: 0,
          live_sessions: 0,
          is_home: true,
        },
      ];
      return HOME;
    }
    if (name === "seed_tenant_defaults") {
      const seed = freshSeed(String(body.p_business_type ?? "other"));
      tables.device_types = seed.deviceTypes;
      tables.rate_cards = seed.rateCards;
      tables.services = seed.services;
      tables.service_categories = seed.services.length
        ? [{ id: "fsc1", name: "Services", sort_order: 1 }]
        : [];
      return null;
    }
    return name in rpc ? rpc[name] : [];
  };
  const freshWrite = (table: string, method: string, u: URL, body: Json): unknown[] => {
    const rows = (tables[table] ??= []);
    const idEq = u.searchParams.get("id")?.replace(/^eq\./, "");
    if (method === "POST") {
      const row: Json = { id: `${table}-${rows.length + 1}-${Date.now()}`, ...body };
      if (table === "stations") {
        row.status = "available";
        row.device_type = tables.device_types.find((d) => d.id === body.device_type_id) ?? null;
      }
      rows.push(row);
      if (table === "stations") (rpc.my_plan as Json).stations_used = rows.length;
      return [row];
    }
    const hit = rows.filter((r) => !idEq || r.id === idEq);
    if (method === "PATCH") hit.forEach((r) => Object.assign(r, body));
    if (method === "DELETE") tables[table] = rows.filter((r) => !hit.includes(r));
    if (table === "stations") (rpc.my_plan as Json).stations_used = tables.stations.length;
    return hit;
  };
  const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
    new Response(body === undefined ? "" : JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json", ...headers },
    });
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.includes("supabase.co")) return realFetch(input, init);
    const u = new URL(url);
    const method = (init.method || "GET").toUpperCase();
    const headers = new Headers(init.headers || {});
    if (u.pathname.startsWith("/auth/v1/user")) return json(user);
    if (u.pathname.startsWith("/auth/v1/")) return json({});
    if (u.pathname.startsWith("/functions/v1/")) return json({ session: {} });
    if (u.pathname.startsWith("/rest/v1/rpc/")) {
      const name = u.pathname.split("/").pop() ?? "";
      if (fresh) return json(freshRpc(name, bodyOf(init)));
      return json(name in rpc ? rpc[name] : []);
    }
    if (u.pathname.startsWith("/rest/v1/")) {
      const table = u.pathname.split("/").pop() ?? "";
      if (fresh && method !== "GET" && method !== "HEAD") {
        const rows = freshWrite(table, method, u, bodyOf(init));
        return (headers.get("accept") || "").includes("vnd.pgrst.object")
          ? json(rows[0] ?? null)
          : json(rows, method === "POST" ? 201 : 200);
      }
      if (method !== "GET" && method !== "HEAD") return json([], 201);
      let rows: unknown[] = tables[table] ?? [];
      if (table === "sessions")
        rows = (u.searchParams.get("status") || "").includes("active") ? sessions : [];
      if (table === "shifts")
        rows = (u.searchParams.get("status") || "").includes("active") ? [shift] : tables.shifts;
      if ((headers.get("accept") || "").includes("vnd.pgrst.object"))
        return rows[0] ? json(rows[0]) : json(null, 406);
      return json(rows, 200, { "content-range": `0-${Math.max(0, rows.length - 1)}/*` });
    }
    return json({});
  };
  class FakeWS {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    readyState = 0;
    onopen: ((e: unknown) => void) | null = null;
    onclose: ((e: unknown) => void) | null = null;
    constructor() {
      setTimeout(() => {
        this.readyState = 1;
        this.onopen?.({});
      }, 10);
    }
    send() {}
    close() {
      this.readyState = 3;
      this.onclose?.({ code: 1000 });
    }
    addEventListener() {}
    removeEventListener() {}
  }
  (window as unknown as { WebSocket: unknown }).WebSocket = FakeWS;
  console.info("[BYOB] Demo venue on (dev only). Open with ?demo=0 to turn it off.");
  return true;
}
