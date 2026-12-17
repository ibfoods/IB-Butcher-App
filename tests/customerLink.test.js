// Customer link on new orders (fix for Wantagh #128/#129, Dec 15, 2026).
import { describe, it, expect, vi } from "vitest";
import { linkCustomer } from "../src/customerLink";

// Tiny fake of the customers table with the real unique rule on phone_digits.
function fakeDb(rows = []) {
  const table = [...rows]; const log = [];
  const from = () => {
    let op = "select", payload = null, filt = null;
    const run = () => {
      if (op === "insert") {
        if (table.some(r => r.phone_digits === payload.phone.replace(/\D/g, ""))) return { data: null, error: { code: "23505", message: "duplicate key customers_phone_digits_unique" } };
        const row = { id: `c${table.length + 1}`, phone_digits: payload.phone.replace(/\D/g, ""), ...payload }; table.push(row); log.push(["insert", row.id]); return { data: { id: row.id }, error: null };
      }
      if (op === "update") { const r = table.find(r => r.id === filt); Object.assign(r, payload); log.push(["update", filt]); return { data: null, error: null }; }
      return { data: table.find(r => r.phone_digits === filt) || null, error: null };
    };
    const c = {
      select: () => c, insert: (p) => { op = "insert"; payload = p; return c; }, update: (p) => { op = "update"; payload = p; return c; },
      eq: (_k, v) => { filt = v; return c; }, maybeSingle: async () => run(), single: async () => run(), then: (ok, bad) => Promise.resolve(run()).then(ok, bad),
    };
    return c;
  };
  return { supabase: { from }, table, log };
}
const diana = { phoneDigits: "5167027756", phone: "(516) 702-7756", firstName: "Diana", lastName: "Accordino", email: "d@x.com", locationId: "zz-test" };

describe("linkCustomer", () => {
  it("new customer: creates the record and returns its id", async () => {
    const f = fakeDb();
    expect(await linkCustomer(f.supabase, diana)).toBe("c1");
    expect(f.table).toHaveLength(1);
  });

  it("existing customer: links to them and updates name/email", async () => {
    const f = fakeDb([{ id: "c9", phone_digits: "5167027756", phone: "(516) 702-7756", name: "Diane Accordino", email: "old@x.com" }]);
    expect(await linkCustomer(f.supabase, diana)).toBe("c9");
    expect(f.table[0].name).toBe("Diana Accordino");
    expect(f.table).toHaveLength(1);
  });

  it("customer created on another counter a moment ago (the Dec 15 case): links to that record", async () => {
    const f = fakeDb();
    // Counter 1 (butcher) places the first order
    const a = await linkCustomer(f.supabase, diana);
    // Counter 2 (seafood) — under the old code its stale list wouldn't have her, the insert hit the
    // unique phone rule, and the order saved unlinked. Now it must find and use the same record.
    const b = await linkCustomer(f.supabase, diana);
    expect(a).toBe("c1"); expect(b).toBe("c1"); expect(f.table).toHaveLength(1);
  });

  it("race: lookup misses but insert collides (record created between the two) → looks again and links", async () => {
    const f = fakeDb();
    const realFrom = f.supabase.from; let first = true;
    f.supabase.from = (t) => { const c = realFrom(t); if (first) { first = false; c.maybeSingle = async () => { f.table.push({ id: "c7", phone_digits: "5167027756", phone: "(516) 702-7756" }); return { data: null, error: null }; }; } return c; };
    expect(await linkCustomer(f.supabase, diana)).toBe("c7");
  });

  it("database fails completely: returns null and does not throw (order still saves)", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = { from: () => { const c = { select: () => c, insert: () => c, update: () => c, eq: () => c, maybeSingle: async () => ({ data: null, error: { message: "down" } }), single: async () => ({ data: null, error: { message: "down" } }) }; return c; } };
    expect(await linkCustomer(broken, diana)).toBeNull();
    err.mockRestore();
  });
});
