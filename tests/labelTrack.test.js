// Label print tracking: what needs printing, what changed, what to pull (Dec 20, 2026).
import { describe, it, expect } from "vitest";
import { buildLabels } from "../src/zebraPrint";
import { foldLabelEvents, planLabels, describeChange, slimLabel, keyOf } from "../src/labelTrack";

const items = [
  { id: "rib", name: "Rib Roast", sold_by: "each", label_mode: "default", department: "butcher", parent_id: null },
  { id: "turkey", name: "Fresh Turkey 14-16 lb", sold_by: "each", label_mode: "default", department: "butcher", parent_id: null },
  { id: "chuck", name: "Ground Chuck", sold_by: "lb", label_mode: "default", department: "butcher", parent_id: null },
  { id: "shrimp", name: "Jumbo Shrimp - Cleaned", sold_by: "lb", label_mode: "line", department: "seafood", parent_id: null },
];
const locs = [{ id: "zz-test", name: "Test Store" }];
const fmt = { date: d => d, time: t => t };
const order = (over = {}) => ({ id: "o1", location_id: "zz-test", customer_name: "Diana Accordino", customer_phone: "(516) 555-0100", pickup_date: "2026-12-23", pickup_time: "14:00", daily_number: 128, notes: "", status: "pending", ...over });
// Every call makes brand-new line objects, the way an edit deletes and re-creates an order's lines
const L = (...lines) => lines.map(([item_id, quantity, note = ""]) => ({ id: Math.random().toString(36), item_id, quantity, note }));
const labels = (o, lines, opts = {}) => buildLabels([o], { [o.id]: lines }, items, locs, fmt, { multiDept: () => !!opts.seafoodStore, dept: opts.dept || "" });

let clock = Date.parse("2026-12-20T15:00:00Z");
const ev = (kind, labs, who = "Kenny") => {
  const by = new Map();
  for (const l of labs) { const k = keyOf(l.orderId, l.dept); if (!by.has(k)) by.set(k, { order_id: l.orderId, location_id: l.locationId, dept: l.dept, kind, pickup_date: l.pickupDate, printed_by: who, printed_at: new Date(clock += 60000).toISOString(), labels: [] }); by.get(k).labels.push(slimLabel(l)); }
  return [...by.values()];
};
const pulled = (entries) => entries.filter(e => e.toPull.length).map(e => ({ order_id: e.orderId, location_id: e.locationId, dept: e.dept, kind: "pulled", printed_at: new Date(clock += 60000).toISOString(), labels: e.toPull }));
const scope = (...ids) => ({ orderIds: new Set(ids) });
const one = (plan) => { expect(plan).toHaveLength(1); return plan[0]; };

describe("label tracking", () => {
  it("never printed: everything is to print", () => {
    const cur = labels(order(), L(["rib", 1], ["turkey", 2]));
    const e = one(planLabels(cur, foldLabelEvents([]), scope("o1")));
    expect(e.state).toBe("none"); expect(e.toPrint).toHaveLength(3); expect(e.toPull).toHaveLength(0);
  });

  it("printed, then nothing changed: up to date — even though an edit re-created every line", () => {
    const o = order();
    const base = foldLabelEvents(ev("printed", labels(o, L(["rib", 1], ["turkey", 2]))));
    const e = one(planLabels(labels(o, L(["rib", 1], ["turkey", 2])), base, scope("o1")));
    expect(e.state).toBe("ok"); expect(e.toPrint).toHaveLength(0); expect(e.toPull).toHaveLength(0);
    expect(e.lastBy).toBe("Kenny");
  });

  it("a phone number change is not a label change", () => {
    const base = foldLabelEvents(ev("printed", labels(order(), L(["rib", 1]))));
    expect(one(planLabels(labels(order({ customer_phone: "(516) 555-9999" }), L(["rib", 1])), base, scope("o1"))).state).toBe("ok");
  });

  it("add-on: only the new item's label is to print", () => {
    const o = order();
    const base = foldLabelEvents(ev("printed", labels(o, L(["rib", 1]))));
    const e = one(planLabels(labels(o, L(["rib", 1], ["chuck", 2.5])), base, scope("o1")));
    expect(e.state).toBe("add");
    expect(e.toPrint.map(l => l.itemName)).toEqual(["Ground Chuck"]);
    expect(describeChange(e)).toBe("added Ground Chuck");
  });

  it("quantity 3 → 4 on a per-piece item: all four reprint (1 of 4 … 4 of 4), the three old ones are pulled", () => {
    const o = order();
    const base = foldLabelEvents(ev("printed", labels(o, L(["turkey", 3]))));
    const e = one(planLabels(labels(o, L(["turkey", 4])), base, scope("o1")));
    expect(e.state).toBe("changed");
    expect(e.toPrint.map(l => l.tag)).toEqual(["1 of 4", "2 of 4", "3 of 4", "4 of 4"]);
    expect(e.toPull.map(l => l.tag)).toEqual(["1 of 3", "2 of 3", "3 of 3"]);
    expect(describeChange(e)).toBe("Fresh Turkey 14-16 lb: quantity changed");
  });

  it("an item note change reprints just that label", () => {
    const o = order();
    const base = foldLabelEvents(ev("printed", labels(o, L(["rib", 1], ["chuck", 2]))));
    const e = one(planLabels(labels(o, L(["rib", 1, "boned and tied"], ["chuck", 2])), base, scope("o1")));
    expect(e.toPrint).toHaveLength(1); expect(e.toPull).toHaveLength(1);
    expect(describeChange(e)).toBe("Rib Roast: note changed");
  });

  it("pickup time change: every label changed, and it says why", () => {
    const base = foldLabelEvents(ev("printed", labels(order(), L(["rib", 1], ["chuck", 2]))));
    const e = one(planLabels(labels(order({ pickup_time: "16:00" }), L(["rib", 1], ["chuck", 2])), base, scope("o1")));
    expect(e.state).toBe("changed"); expect(e.toPrint).toHaveLength(2); expect(e.toPull).toHaveLength(2);
    expect(describeChange(e)).toBe("pickup 2026-12-23 14:00 → 2026-12-23 16:00");
  });

  it("item removed: nothing to print, one old label to pull", () => {
    const o = order();
    const base = foldLabelEvents(ev("printed", labels(o, L(["rib", 1], ["chuck", 2]))));
    const e = one(planLabels(labels(o, L(["rib", 1])), base, scope("o1")));
    expect(e.state).toBe("pull"); expect(e.toPull.map(l => l.itemName)).toEqual(["Ground Chuck"]);
    expect(describeChange(e)).toBe("removed Ground Chuck");
  });

  it("cancelled order: all its printed labels are to pull", () => {
    const base = foldLabelEvents(ev("printed", labels(order(), L(["rib", 1], ["turkey", 2]))));
    const e = one(planLabels([], base, scope("o1")));          // cancelled: in view, but prints nothing
    expect(e.state).toBe("pull"); expect(e.toPull).toHaveLength(3);
    expect(planLabels([], base, scope("other"))).toHaveLength(0);   // not in view: not listed
  });

  it("deleted order: listed only where the view says it belongs", () => {
    const base = foldLabelEvents(ev("printed", labels(order(), L(["rib", 1]))));
    const day = (d) => ({ orderIds: new Set(), orphan: (b) => b.pickupDate === d && b.locationId === "zz-test" });
    expect(planLabels([], base, day("2026-12-23"))[0]).toMatchObject({ state: "pull", orphan: true });
    expect(planLabels([], base, day("2026-12-24"))).toHaveLength(0);
  });

  it("after printing the new labels the old ones stay on the pull list until someone confirms", () => {
    const o = order();
    let events = ev("printed", labels(o, L(["turkey", 3])));
    const now = labels(o, L(["turkey", 4]));
    let e = one(planLabels(now, foldLabelEvents(events), scope("o1")));
    events = events.concat(ev("printed", e.toPrint));
    e = one(planLabels(now, foldLabelEvents(events), scope("o1")));
    expect(e.toPrint).toHaveLength(0); expect(e.toPull).toHaveLength(3); expect(e.state).toBe("pull");
    events = events.concat(pulled([e]));
    expect(one(planLabels(now, foldLabelEvents(events), scope("o1"))).state).toBe("ok");
  });

  it("reprint all, or two computers printing the same run, does not double anything", () => {
    const o = order(); const cur = labels(o, L(["rib", 1], ["turkey", 2]));
    const events = [...ev("printed", cur), ...ev("printed", cur, "Andres"), ...ev("printed", cur)];
    const e = one(planLabels(cur, foldLabelEvents(events), scope("o1")));
    expect(e.state).toBe("ok"); expect(e.toPull).toHaveLength(0);
  });

  it("seafood added to a butcher order: the butcher label changes too (it now says ALSO SEAFOOD)", () => {
    const o = order(); const opts = { seafoodStore: true };
    const base = foldLabelEvents(ev("printed", labels(o, L(["rib", 1]), opts)));
    const plan = planLabels(labels(o, L(["rib", 1], ["shrimp", 3]), opts), base, scope("o1"));
    const b = plan.find(e => e.dept === "butcher"), s = plan.find(e => e.dept === "seafood");
    expect(b.state).toBe("changed"); expect(b.toPrint[0].caption).toBe("BUTCHER · ALSO SEAFOOD");
    expect(describeChange(b)).toBe("Rib Roast: counter changed");
    expect(s.state).toBe("none"); expect(s.toPrint).toHaveLength(1);
  });

  it("each counter is tracked on its own", () => {
    const o = order(); const opts = { seafoodStore: true }; const lines = () => L(["rib", 1], ["shrimp", 3]);
    const base = foldLabelEvents(ev("printed", labels(o, lines(), { ...opts, dept: "seafood" })));
    const sea = planLabels(labels(o, lines(), { ...opts, dept: "seafood" }), base, { ...scope("o1"), dept: "seafood" });
    expect(one(sea).state).toBe("ok");
    const but = planLabels(labels(o, lines(), { ...opts, dept: "butcher" }), base, { ...scope("o1"), dept: "butcher" });
    expect(one(but).state).toBe("none");
  });

  it("history is replayed in time order whatever order the rows arrive in", () => {
    const o = order();
    const a = ev("printed", labels(o, L(["rib", 1], ["chuck", 2])));
    const e1 = one(planLabels(labels(o, L(["rib", 1])), foldLabelEvents(a), scope("o1")));
    const b = pulled([e1]);
    expect(one(planLabels(labels(o, L(["rib", 1])), foldLabelEvents([...b, ...a]), scope("o1"))).state).toBe("ok");
  });
});
