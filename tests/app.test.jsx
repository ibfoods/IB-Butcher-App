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
    // label_prints only exists when a test adds it — like the real database before sql/2026-12-20_label_prints.sql
    const missing = table === "label_prints" && !db.label_prints;
    let failed = false;
    const res = () => Promise.resolve(failed ? { data: null, error: { message: "TypeError: Load failed" } } : missing ? { data: null, error: { code: "PGRST205", message: "Could not find the table 'public.label_prints' in the schema cache" } } : { data: db[table] || [], error: null });
    const c = {
      select: () => c, eq: () => c, range: () => c, order: () => c, limit: () => c, gt: () => c, gte: () => c, not: () => c, maybeSingle: () => Promise.resolve({ data: null, error: null }), single: () => Promise.resolve({ data: null, error: null }),
      insert: (row) => {
        if (db.failInsert?.[table]) { db.failInsert[table]--; writes.push({ table, op: "insert-failed", row }); failed = true; return c; }
        writes.push({ table, op: "insert", row });
        if (table === "label_prints" && db.label_prints) for (const r of [].concat(row)) db.label_prints.push({ ...r, id: `lp${db.label_prints.length}`, printed_at: new Date(Date.now() + db.label_prints.length).toISOString() });
        return c;
      },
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
    tokenClaims: () => ({ sub: "u1", name: "Mike B", app_role: globalThis.__testRole || "master_admin", location_id: "woodbury", exp: Date.now() / 1000 + 86400 }),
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

describe("Orders screen — search", () => {
  const ym = today.slice(0, 7); const [y, m] = ym.split("-").map(Number);
  const next = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-05`;
  const prev = `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, "0")}-20`;
  const type = (v) => fireEvent.change(screen.getByPlaceholderText(/Search/), { target: { value: v } });
  const isOn = (name) => /\bon\b/.test(screen.getByRole("button", { name }).className);
  const heads = () => [...document.querySelectorAll(".date-head .eyebrow")].map(e => e.textContent);

  it("This Month + an order number: the pill stays on, this month's order shows, last month's is folded", async () => {
    await start("orders", false, "woodbury", (d) => {
      d.orders.push({ ...d.orders[0], id: "p1", customer_name: "Last Month", pickup_date: prev, order_seq: 1, daily_number: 1 });
    });
    fireEvent.click(screen.getByRole("button", { name: "This Month" }));
    type("1");
    expect(isOn("This Month")).toBe(true);
    expect(rows()).toHaveLength(1); expect(rows()[0]).toMatch(/^Butcher Only/);
    expect(document.body.textContent).toMatch(/1 match this month/);
    fireEvent.click(screen.getByRole("button", { name: "1 past order matches — show" }));
    expect(rows()).toHaveLength(2); expect(rows()[1]).toMatch(/^Last Month/);
    expect(heads()).toContain("Past orders");
    expect(isOn("This Month")).toBe(true);
  });

  it("Today + a customer picking up another day: shown under 'Also upcoming', not 'no match'", async () => {
    await start("orders", false, "woodbury", (d) => {
      d.orders.push({ ...d.orders[0], id: "t1", customer_name: "Lee Later", pickup_date: next, order_seq: 21, daily_number: 21 });
    });
    type("later");
    expect(isOn("Today")).toBe(true);
    expect(rows()).toHaveLength(1); expect(rows()[0]).toMatch(/^Lee Later/);
    expect(heads()).toEqual(["Also upcoming"]);
    expect(document.body.textContent).toMatch(/0 matches today · 1 also upcoming/);
  });

  it("searches both counters even with the Butcher pill on; changing the pill keeps the search text", async () => {
    await start("orders");
    fireEvent.click(screen.getByRole("button", { name: "Butcher" }));
    expect(rows()).toHaveLength(2);
    type("seafood only");
    expect(rows()).toHaveLength(1); expect(rows()[0]).toMatch(/^Seafood Only/);
    fireEvent.click(screen.getByRole("button", { name: "Tomorrow" }));
    expect(screen.getByPlaceholderText(/Search/).value).toBe("seafood only");
    expect(heads()).toEqual(["Also upcoming"]);           // today's order is "another day" once Tomorrow is picked
  });

  it("only old orders match: says so and offers them", async () => {
    await start("orders", false, "woodbury", (d) => {
      d.orders.push({ ...d.orders[0], id: "p1", customer_name: "Long Ago", pickup_date: prev, order_seq: 44, daily_number: 44 });
    });
    type("long ago");
    expect(rows()).toHaveLength(0);
    expect(document.body.textContent).toMatch(/No upcoming orders match\./);
    fireEvent.click(screen.getByRole("button", { name: "1 past order matches — show" }));
    expect(rows()).toHaveLength(1);
  });
});

describe("Order activity log", () => {
  const openRow = (i) => fireEvent.click([...document.querySelectorAll(".order-row")][i]);
  const logged = (action) => writes.filter(w => w.table === "order_activity" && w.op === "insert" && w.row.action === action).map(w => w.row);

  it("cancel and delete are recorded; a deleted order keeps a full copy", async () => {
    await start("orders", false);
    openRow(0);
    fireEvent.click(screen.getByRole("button", { name: "Cancel order" }));
    await waitFor(() => expect(logged("cancelled")).toHaveLength(1));
    expect(logged("cancelled")[0]).toMatchObject({ order_id: "o1", order_number: 1, customer_name: "Butcher Only", by_name: "Mike B", location_id: "woodbury" });
    openRow(0);
    fireEvent.click(screen.getByRole("button", { name: /Delete order/ }));
    await waitFor(() => expect(logged("deleted")).toHaveLength(1));
    const d = logged("deleted")[0];
    expect(d.detail.order.id).toBe("o1"); expect(d.detail.order.customer_phone).toBe("(516) 555-0100");
    expect(d.detail.lines).toEqual([{ order_id: "o1", item_id: "beo", quantity: 2, note: null }]);
  });

  const realEmail = (d) => { d.orders.forEach(o => { o.customer_email = "pat.test@gmail.com"; }); };
  it("an edit is recorded with what changed", async () => {
    await start("orders", false, "woodbury", realEmail);
    openRow(0);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const time = [...document.querySelectorAll("input")].find(i => i.value === "10:00 AM");
    fireEvent.change(time, { target: { value: "3:30 PM" } }); fireEvent.blur(time);
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(logged("edited")).toHaveLength(1));
    expect(logged("edited")[0].detail.changes).toEqual([{ field: "pickup time", from: "10:00", to: "15:30" }]);
  });

  it("if the new items don't save, the old ones are put back and the edit stays open", async () => {
    await start("orders", false, "woodbury", (d) => { realEmail(d); d.failInsert = { order_items: 1 }; });
    openRow(0);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(document.body.textContent).toMatch(/item changes did NOT save — the order still has its old items/));
    const back = writes.filter(w => w.table === "order_items" && w.op === "insert");
    expect(back).toHaveLength(1); expect(back[0].row).toEqual([{ order_id: "o1", item_id: "beo", quantity: 2, note: null }]);
    expect(screen.getByRole("button", { name: "Save changes" })).toBeTruthy();   // still editing
    expect(logged("edited")).toHaveLength(0);
  });

  it("the order window shows the history under Details", async () => {
    await start("orders", false, "woodbury", (d) => { d.order_activity = [
      { id: "a1", order_id: "o1", action: "created", by_name: "Kenny Moscato", at: "2026-12-17T20:29:53Z", detail: {} },
      { id: "a2", order_id: "o1", action: "edited", by_name: "Chris Iavarone", at: "2026-12-18T15:00:00Z", detail: { changes: [{ field: "pickup time", from: "10:00", to: "15:30" }] } },
      { id: "a3", order_id: "o1", action: "receipt_sent", by_name: "Chris Iavarone", at: "2026-12-18T15:01:00Z", detail: { to: "chris@ibfoods.com" } },
    ]; });
    openRow(0);
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    await waitFor(() => expect(document.body.textContent).toMatch(/History/));
    expect(document.body.textContent).toMatch(/Kenny Moscato · Placed/);
    expect(document.body.textContent).toMatch(/Chris Iavarone · Edited — pickup time: 10:00 → 15:30/);
    expect(document.body.textContent).toMatch(/Receipt emailed — to chris@ibfoods\.com/);
  });

  it("managers can cancel but not delete; admins can delete", async () => {
    globalThis.__testRole = "manager";
    try {
      await start("orders", false);
      openRow(0);
      expect(screen.getByRole("button", { name: "Cancel order" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: /Delete order/ })).toBeNull();
      cleanup();
      globalThis.__testRole = "admin";
      await start("orders", false);
      openRow(0);
      expect(screen.getByRole("button", { name: /Delete order \(admins only\)/ })).toBeTruthy();
    } finally { delete globalThis.__testRole; }
  });

  it("no table yet: cancelling works exactly as before", async () => {
    await start("orders", false, "woodbury", (d) => { d.failInsert = { order_activity: 5 }; });
    openRow(0);
    fireEvent.click(screen.getByRole("button", { name: "Cancel order" }));
    await waitFor(() => expect(writes.some(w => w.table === "orders" && w.op === "update" && w.row.status === "cancelled")).toBe(true));
  });
});

describe("Label print tracking", () => {
  const withTracking = (d) => { d.label_prints = []; };
  const settle = () => new Promise(r => setTimeout(r, 30));   // let the print history finish loading
  const printWindow = () => { window.open = vi.fn(() => ({ document: { write() {}, close() {} } })); };
  const chips = () => [...document.querySelectorAll(".order-row")].map(r => [...r.querySelectorAll(".chip:not(.chip-dept)")].map(c => c.textContent).join(","));
  const refreshNow = async () => { document.dispatchEvent(new Event("visibilitychange")); await new Promise(r => setTimeout(r, 30)); };
  const printAllAndConfirm = async () => {
    fireEvent.click(screen.getByRole("button", { name: /Print all 6 labels/ }));
    expect(document.body.textContent).toMatch(/Did all 6 labels print\?/);
    fireEvent.click(screen.getByRole("button", { name: "Yes, mark printed" }));
    await waitFor(() => expect(document.body.textContent).toMatch(/All 6 labels are printed/));
  };

  it("database without the table: no chips, same print button, nothing recorded", async () => {
    printWindow();
    await start("orders"); await settle();
    expect(labelBtn()).toMatch(/Print all 6 labels/);
    fireEvent.click(screen.getByRole("button", { name: /Print all 6 labels/ }));
    expect(document.body.textContent).not.toMatch(/Did all/);
    expect(chips().join("")).toBe("");
    expect(writes.filter(w => w.table === "label_prints")).toHaveLength(0);
  });

  it("table there, nothing printed yet: the screen looks the same as before", async () => {
    await start("orders", true, "woodbury", withTracking); await settle();
    await waitFor(() => expect(labelBtn()).toMatch(/Print all 6 labels/));
    expect(chips().join("")).toBe("");
    expect(document.body.textContent).not.toMatch(/Reprint|to pull/);
  });

  it("print the day, then an add-on, a change and a cancellation show up as work to do", async () => {
    printWindow();
    await start("orders", true, "woodbury", withTracking); await settle();
    await waitFor(() => expect(labelBtn()).toMatch(/Print all 6 labels/));
    await printAllAndConfirm();
    // one row per order + counter: o1 butcher, o2 butcher, o2 seafood, o3 seafood
    const saved = writes.filter(w => w.table === "label_prints").flatMap(w => w.row);
    expect(saved.map(r => `${r.order_id}/${r.dept}/${r.labels.length}`).sort()).toEqual(["o1/butcher/2", "o2/butcher/1", "o2/seafood/2", "o3/seafood/1"]);
    expect(saved.every(r => r.kind === "printed" && r.method === "dialog" && r.printed_by === "Mike B" && r.location_id === "woodbury")).toBe(true);
    expect(JSON.stringify(saved)).not.toMatch(/555-0100/);                    // phone is not part of a label's record
    expect(chips()).toEqual(["Printed", "Printed", "Printed"]);
    expect(document.body.textContent).toMatch(/Reprint all 6 labels/);

    // Another device: a new order for today, a note added to o1's turkey, and o3 cancelled
    db.orders.push({ ...db.orders[0], id: "o9", customer_name: "Add On", order_seq: 9, daily_number: 9 });
    db.order_items = db.order_items.filter(l => l.order_id !== "o1").concat([L("o1", "beo", 2, "butterflied"), L("o9", "rib3", 1)]);
    db.orders.find(o => o.id === "o3").status = "cancelled";
    await refreshNow();
    await waitFor(() => expect(labelBtn()).toMatch(/Print 3 new or changed labels/));   // 2 changed turkeys + the add-on
    expect(chips()).toEqual(["Labels changed", "Printed", "Not printed"]);              // o1, o2, o9 (o3 is hidden: cancelled)
    expect(document.body.textContent).toMatch(/Old labels to pull \(3\)/);              // o1's two old turkey labels + o3's clams
    expect(document.body.textContent).toMatch(/order cancelled/);
    expect(document.body.textContent).toMatch(/replaced by a new label/);

    // Print just the new and changed ones
    fireEvent.click(screen.getByRole("button", { name: /Print 3 new or changed labels/ }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, mark printed" }));
    await waitFor(() => expect(document.body.textContent).toMatch(/All 6 labels are printed/));   // 2 + 3 + 1; the cancelled order no longer counts
    expect(chips()).toEqual(["Pull 2", "Printed", "Printed"]);
    // Confirm the old ones were pulled
    for (const b of screen.getAllByRole("button", { name: "Pulled" })) fireEvent.click(b);
    await waitFor(() => expect(document.body.textContent).not.toMatch(/to pull/));
    expect(chips()).toEqual(["Printed", "Printed", "Printed"]);
    expect(writes.filter(w => w.table === "label_prints").flatMap(w => w.row).filter(r => r.kind === "pulled")).toHaveLength(2);
    // Nothing about any order was written
    expect(writes.filter(w => w.table === "orders" || w.table === "order_items")).toHaveLength(0);
  });

  it("each counter's stack is tracked separately; the order window says when and what changed", async () => {
    printWindow();
    await start("orders", true, "woodbury", withTracking); await settle();
    await waitFor(() => expect(labelBtn()).toMatch(/Print all 6 labels/));
    fireEvent.click(screen.getByRole("button", { name: "Seafood" }));
    fireEvent.click(screen.getByRole("button", { name: /Print all 3 labels.*Seafood/ }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, mark printed" }));
    await waitFor(() => expect(document.body.textContent).toMatch(/All 3 labels are printed/));
    fireEvent.click(screen.getByRole("button", { name: "Butcher" }));
    expect(labelBtn()).toMatch(/Print all 3 labels.*Butcher/);                 // butcher stack untouched
    fireEvent.click(screen.getByRole("button", { name: "All departments" }));
    expect(labelBtn()).toMatch(/Print 3 new or changed labels/);
    expect(chips()).toEqual(["Not printed", "1 to print", "Printed"]);         // butcher-only, mixed, seafood-only
    fireEvent.click([...document.querySelectorAll(".order-row")][1]);          // the mixed order
    expect(document.body.textContent).toMatch(/Seafood: labels printed .* by Mike B/);
    expect([...document.querySelectorAll("button")].some(b => /^Print 1 new or changed label$/.test(b.textContent))).toBe(true);
  });

  it("popup blocked: nothing is asked or recorded", async () => {
    window.open = vi.fn(() => null);
    await start("orders", true, "woodbury", withTracking); await settle();
    await waitFor(() => expect(labelBtn()).toMatch(/Print all 6 labels/));
    fireEvent.click(screen.getByRole("button", { name: /Print all 6 labels/ }));
    expect(document.body.textContent).not.toMatch(/Did all/);
    expect(writes.filter(w => w.table === "label_prints")).toHaveLength(0);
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
