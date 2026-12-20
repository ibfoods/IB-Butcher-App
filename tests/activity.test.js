// Activity log helpers and the save-failure messages (Dec 20, 2026).
import { describe, it, expect } from "vitest";
import { editChanges, describeActivity } from "../src/activity";
import { isNetErr, placeOrderError } from "../src/netError";

const line = (li) => `${li.quantity}× ${li.item_id}${li.note ? ` (${li.note})` : ""}`;
const base = { customer_name: "Diana Accordino", customer_phone: "(516) 702-7756", customer_email: "d@x.com", pickup_date: "2026-12-23", pickup_time: "14:00", location_id: "wantagh", order_seq: 128, notes: "", lines: [{ item_id: "rib", quantity: 1 }] };

describe("what an edit changed", () => {
  it("nothing changed", () => { expect(editChanges(base, { ...base }, line)).toEqual([]); });
  it("pickup time and an item", () => {
    const after = { ...base, pickup_time: "16:00", lines: [{ item_id: "rib", quantity: 1, note: "boned" }] };
    const c = editChanges(base, after, line);
    expect(c).toEqual([{ field: "pickup time", from: "14:00", to: "16:00" }, { field: "items", from: "1× rib", to: "1× rib (boned)" }]);
    expect(describeActivity({ action: "edited", detail: { changes: c } })).toBe("pickup time: 14:00 → 16:00 · items: 1× rib → 1× rib (boned)");
  });
  it("item order doesn't count as a change", () => {
    const a = { ...base, lines: [{ item_id: "a", quantity: 1 }, { item_id: "b", quantity: 2 }] };
    expect(editChanges(a, { ...a, lines: [...a.lines].reverse() }, line)).toEqual([]);
  });
  it("receipt rows say where it went", () => {
    expect(describeActivity({ action: "receipt_sent", detail: { to: "chris@ibfoods.com" } })).toBe("to chris@ibfoods.com");
  });
});

describe("save-failure messages", () => {
  it("knows a dropped connection when it sees one", () => {
    expect(isNetErr("TypeError: Load failed")).toBe(true);
    expect(isNetErr("Failed to fetch")).toBe(true);
    expect(isNetErr("duplicate key value violates unique constraint")).toBe(false);
  });
  it("nothing saved yet + dropped connection: NOT saved, try again", () => {
    expect(placeOrderError({ stage: "before", raw: "TypeError: Load failed" })).toMatch(/^Order NOT saved — the internet connection dropped\.\nCheck the Wi-Fi and tap Place order again\.$/);
  });
  it("order already sent when the connection dropped: may or may not have saved — check first", () => {
    expect(placeOrderError({ stage: "sending", raw: "Load failed" })).toMatch(/MAY OR MAY NOT have saved/);
  });
  it("order sent and refused by the database: definitely NOT saved", () => {
    expect(placeOrderError({ stage: "sending", raw: "duplicate key value" })).toBe("Order NOT saved — duplicate key value.\nTap Place order again.");
  });
  it("order in but items not: says so, with the number", () => {
    expect(placeOrderError({ stage: "saved", raw: "Load failed", placedNo: 344 })).toMatch(/^Order #344 WAS saved, but its items did NOT/);
  });
  it("stock messages pass through unchanged", () => {
    expect(placeOrderError({ stage: "before", raw: "Not enough stock — ask a manager.\n• Turkey" })).toBe("Not enough stock — ask a manager.\n• Turkey");
  });
});
