// @vitest-environment jsdom
// Whole-app smoke test: every screen renders and behaves with departments, against a fake database.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor, within } from "@testing-library/react";
import seafood from "./seafood.json";

const today = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
const B = (id, name, category, extra = {}) => ({ id, name, active: true, parent_id: null, sold_by: "each", label_mode: "default", category, short_name: null, tracked: false, ...extra });
const butcherLegacy = [
  B("be", "Bell & Evans Turkey - 14/16 lb", "Turkeys", { short_name: "B&E 14/16", tracked: true }),
  B("beo", "Bell & Evans Turkey OVEN READY - 14/16 lb", "Turkeys", { parent_id: "be", short_name: "Oven Ready" }),
  B("rib", "Rib Roast", "Rib Roast"), B("rib3", "3 Bone Rib Roast", "Rib Roast", { parent_id: "rib", short_name: "3 Bone" }),
  B("chuck", "Chop Meat - Ground Chuck", "Chop Meat", { sold_by: "lb" }),
];
const O = (id, loc, n, name) => ({ id, location_id: loc, customer_name: name, customer_phone: "(516) 555-0100", customer_email: "a@b.com", order_date: today, order_time: "09:00", pickup_date: today, pickup_time: "10:00", notes: "", status: "pending", daily_number: n, order_seq: n, invoice_number: 1000 + n, taken_by: "Mike B", created_at: new Date().toISOString(), stock_override: false });
const L = (order_id, item_id, quantity, note = null) => ({ id: `${order_id}_${item_id}`, order_id, item_id, quantity, note });

let db, writes;
function makeDb({ withDept }) {
  const butcher = withDept ? butcherLegacy.map(i => ({ ...i, department: "butcher", sort_order: null })) : butcherLegacy;
  const stores = ["nhp", "wantagh", "maspeth", "woodbury", "gardencity"].map(id => ({ location_id: id, printer_ip: null, paper_receipts_enabled: false, alert_email: null, ...(withDept ? { seafood_enabled: id === "woodbury" } : {}) }));
  return {
    staff: [{ id: "u1", name: "Mike B", username: "mike", role: "master_admin", location_id: "woodbury", has_pin: true }],
    items: withDept ? [...butcher, ...seafood] : butcher,
    printer_settings: stores,
    app_settings: [{ key: "session_timeout_minutes", value: "0" }],
    customers: [], inventory: [{ location_id: "woodbury", item_id: "be", stock: 10 }, { location_id: "wantagh", item_id: "be", stock: 10 }],
    orders: withDept
      ? [O("o1", "woodbury", 1, "Butcher Only"), O("o2", "woodbury", 2, "Mixed Order"), O("o3", "woodbury", 3, "Seafood Only"), O("o4", "wantagh", 1, "Wantagh Customer")]
      : [O("o1", "woodbury", 1, "Butcher Only"), O("o4", "wantagh", 1, "Wantagh Customer")],
    order_items: withDept
      ? [L("o1", "beo", 2), L("o2", "rib3", 1), L("o2", "sf_jumbo_shrimp__cleaned", 3, "tails off"), L("o2", "sf_jumbo_lump_crab_cakes", 24), L("o3", "sf_little_neck_clams_dozen__unshucked", 4), L("o4", "beo", 1)]
      : [L("o1", "beo", 2), L("o4", "beo", 1)],
  };
}
vi.mock("../src/supabase", () => {
  const chain = (table) => {
    const res = () => Promise.resolve({ data: db[table] || [], error: null });
    const c = {
      select: () => c, eq: () => c, range: () => c, order: () => c, limit: () => c, gt: () => c, maybeSingle: () => Promise.resolve({ data: null, error: null }), single: () => Promise.resolve({ data: null, error: null }),
      insert: (row) => { writes.push({ table, op: "insert", row }); return c; },
      update: (row) => { writes.push({ table, op: "update", row }); return c; },
      upsert: (row) => { writes.push({ table, op: "upsert", row }); return c; },
      delete: () => c,
      then: (ok, bad) => res().then(ok, bad),
    };
    return c;
  };
  return {
    supabase: { from: chain, rpc: () => Promise.resolve({ data: { ok: true, stock: {} }, error: null }) },
    setToken: () => {}, getToken: () => "t",
    tokenClaims: () => ({ sub: "u1", name: "Mike B", app_role: "master_admin", location_id: "woodbury", exp: Date.now() / 1000 + 86400 }),
    api: () => Promise.resolve({}),
  };
});
import App from "../src/App";

const start = async (view, withDept = true, activeLoc = "woodbury", tweak = null) => {
  db = makeDb({ withDept }); writes = []; if (tweak) tweak(db);
  localStorage.setItem("ib_session_v1", JSON.stringify({ userId: "u1", activeLoc, view, last: Date.now() }));
  const r = render(<App />);
  await waitFor(() => expect(document.querySelector(".nav")).toBeTruthy());
  return r;
};
const pills = () => [...document.querySelectorAll(".pills .pill")].map(p => p.textContent);
const rows = () => [...document.querySelectorAll(".order-row")].map(r => r.querySelector(".order-name").textContent);
const labelBtn = () => [...document.querySelectorAll("button")].map(b => b.textContent).find(t => /label/i.test(t)) || "";

beforeEach(() => {
  localStorage.clear();
  globalThis.fetch = vi.fn(() => Promise.reject(new Error("offline")));
  window.confirm = vi.fn(() => true); window.alert = vi.fn();
});
afterEach(() => cleanup());

describe("Orders screen", () => {
  it("Seafood store: department pills filter the list and the labels; chips mark seafood orders", async () => {
    await start("orders");
    expect(pills()).toEqual(expect.arrayContaining(["All departments", "Butcher", "Seafood"]));
    expect(rows()).toHaveLength(3);
    expect(labelBtn()).toMatch(/Print all 6 labels/);                       // 2 turkeys + rib + shrimp + crab cakes(1) + clams(1)
    const chips = [...document.querySelectorAll(".chip-dept")].map(c => c.textContent);
    expect(chips).toEqual(["Butcher + Seafood", "Seafood"]);               // none on the butcher-only order
    fireEvent.click(screen.getByRole("button", { name: "Seafood" }));
    expect(rows().join("|")).toMatch(/Mixed Order/); expect(rows().join("|")).toMatch(/Seafood Only/); expect(rows()).toHaveLength(2);
    expect(labelBtn()).toMatch(/Print all 3 labels.*Seafood/);
    fireEvent.click(screen.getByRole("button", { name: "Butcher" }));
    expect(rows()).toHaveLength(2);
    expect(labelBtn()).toMatch(/Print all 3 labels.*Butcher/);
    // open the mixed order: detail shows every line
    fireEvent.click(screen.getByRole("button", { name: "All departments" }));
    fireEvent.click([...document.querySelectorAll(".order-row")][1]);
    expect(document.body.textContent).toMatch(/Jumbo Shrimp - Cleaned/);
    expect(document.body.textContent).toMatch(/3 Bone Rib Roast/);
  });

  it("store with Seafood off (Wantagh): no pills, no chips, same as today", async () => {
    await start("orders", true, "wantagh");
    expect(pills()).not.toContain("All departments");
    expect(document.querySelector(".chip-dept")).toBeNull();
    expect(rows()).toHaveLength(1);
    expect(labelBtn()).toMatch(/Print all 1 label /);
  });

  it("database without the new columns: nothing about departments appears anywhere", async () => {
    await start("orders", false);
    expect(pills()).not.toContain("All departments");
    expect(document.body.textContent).not.toMatch(/Seafood/);
    expect(labelBtn()).toMatch(/Print all 2 labels/);
  });
});

describe("Orders screen — This Month pill", () => {
  it("shows every pickup this calendar month (past days included), nothing from other months", async () => {
    const ym = today.slice(0, 7);
    const [y, m] = ym.split("-").map(Number);
    const next = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-05`;
    const prev = `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, "0")}-20`;
    await start("orders", false, "woodbury", (d) => {
      d.orders.push({ ...d.orders[0], id: "m1", customer_name: "First Of Month", pickup_date: `${ym}-01`, order_seq: 11, daily_number: 11 });
      d.orders.push({ ...d.orders[0], id: "m2", customer_name: "Next Month", pickup_date: next, order_seq: 12, daily_number: 12 });
      d.orders.push({ ...d.orders[0], id: "m3", customer_name: "Last Month", pickup_date: prev, order_seq: 13, daily_number: 13 });
    });
    expect(pills().slice(0, 5)).toEqual(["Today", "Tomorrow", "Upcoming", "This Month", "All"]);
    fireEvent.click(screen.getByRole("button", { name: "This Month" }));
    const names = rows().join("|");
    expect(names).toMatch(/First Of Month/); expect(names).toMatch(/Butcher Only/);
    expect(names).not.toMatch(/Next Month|Last Month/);
    expect(document.body.textContent).toMatch(/orders? this month/);
  });
});

describe("New order screen", () => {
  it("Seafood store shows the switch; Wantagh does not", async () => {
    await start("new_order");
    expect([...document.querySelectorAll(".dept-tab")].map(t => t.textContent)).toEqual(["Butcher", "Seafood"]);
    cleanup();
    await start("new_order", true, "wantagh");
    expect(document.querySelector(".dept-switch")).toBeNull();
    expect(document.body.textContent).not.toMatch(/Shrimp/);
  });
});

describe("Reports screen", () => {
  it("department filter narrows popularity and production", async () => {
    await start("reports");
    expect(pills()).toEqual(expect.arrayContaining(["All departments", "Butcher", "Seafood"]));
    expect(document.body.textContent).toMatch(/3 orders/);
    fireEvent.click(screen.getByRole("button", { name: "Seafood" }));
    expect(document.body.textContent).toMatch(/2 orders · pickup .* · Seafood/);
    expect(document.body.textContent).toMatch(/Jumbo Lump Crab Cakes/);
    expect(document.body.textContent).not.toMatch(/Rib Roast|Bell & Evans/);
    fireEvent.click(screen.getByRole("button", { name: "Production" }));
    expect(document.body.textContent).toMatch(/3 lb Jumbo Shrimp - Cleaned/);
    expect(document.body.textContent).not.toMatch(/3 Bone Rib Roast/);
    fireEvent.click(screen.getByRole("button", { name: "Butcher" }));
    expect(document.body.textContent).toMatch(/3 Bone Rib Roast/);
    expect(document.body.textContent).not.toMatch(/Jumbo Shrimp/);
  });
});

describe("Admin", () => {
  it("Items: department filter and counts; Store settings: Seafood switch saves per store", async () => {
    await start("admin");
    fireEvent.click(screen.getByRole("button", { name: "Items" }));
    const p = pills();
    expect(p).toEqual(expect.arrayContaining(["All departments", "Butcher3", "Seafood57"]));
    fireEvent.click(screen.getByRole("button", { name: /^Butcher/ }));
    const list = () => document.body.textContent.split("All departments")[1];   // the item cards under the filter
    expect(list()).not.toMatch(/Extra Large Shrimp/); expect(list()).toMatch(/Rib Roast/);
    fireEvent.click(screen.getByRole("button", { name: /^Seafood/ }));
    expect(list()).toMatch(/Extra Large Shrimp/); expect(list()).toMatch(/Seafood · Shrimp · 3 choices/); expect(list()).not.toMatch(/Rib Roast/);
    fireEvent.click(screen.getByRole("button", { name: "Store settings" }));
    const toggles = screen.getAllByRole("switch").map(t => t.textContent);
    expect(toggles.filter(t => /Seafood department on/.test(t))).toHaveLength(1);    // Woodbury
    expect(toggles.filter(t => /Seafood department off/.test(t))).toHaveLength(4);
    const wantaghCard = [...document.querySelectorAll(".card")].find(c => /^Wantagh/.test(c.textContent));
    fireEvent.click(within(wantaghCard).getByText(/Seafood department off/).closest("[role=switch]"));
    expect(window.confirm).toHaveBeenCalled();
    await waitFor(() => expect(writes).toContainEqual({ table: "printer_settings", op: "upsert", row: { location_id: "wantagh", seafood_enabled: true } }));
  });

  it("database without the new columns: no Seafood switch, and saving an item sends no department", async () => {
    await start("admin", false);
    fireEvent.click(screen.getByRole("button", { name: "Items" }));
    expect(pills()).not.toContain("All departments");
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes.some(w => w.table === "items" && w.op === "update")).toBe(true));
    expect(writes.find(w => w.table === "items").row).not.toHaveProperty("department");
    fireEvent.click(screen.getByRole("button", { name: "Store settings" }));
    expect(screen.getAllByRole("switch").map(t => t.textContent).join("|")).not.toMatch(/Seafood/);
  });
});
