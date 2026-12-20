// Loading every row past the API's 1,000-row cap (Dec 20, 2026).
import { describe, it, expect, vi } from "vitest";
import { fetchAll } from "../src/fetchAll";

// Fake table behind an API that never returns more than `cap` rows per request, like the real one.
function fakeApi(rows, { cap = 1000, withCount = true, onRequest } = {}) {
  let requests = 0;
  const from = () => {
    let lo = 0, hi = Infinity, byId = false, after = null, lim = Infinity;
    const c = {
      select: () => c,
      range: (a, b) => { lo = a; hi = b; return c; },
      order: () => { byId = true; return c; }, limit: (n) => { lim = n; return c; }, gt: (_k, v) => { after = v; return c; },
      then: (ok, bad) => {
        requests++; if (onRequest) onRequest(requests, rows);
        let page;
        if (byId) page = [...rows].sort((x, y) => (x.id < y.id ? -1 : 1)).filter(r => after == null || r.id > after).slice(0, Math.min(lim, cap));
        else page = rows.slice(lo, Math.min(hi + 1, lo + cap));
        return Promise.resolve({ data: page, error: null, count: withCount ? rows.length : null }).then(ok, bad);
      },
    };
    return c;
  };
  return { supabase: { from }, requests: () => requests };
}
const make = (n) => Array.from({ length: n }, (_, i) => ({ id: `r${i}`, n: i }));

describe("fetchAll", () => {
  it("small table: one request, same rows in the same order as before", async () => {
    const api = fakeApi(make(840));
    const { data, error } = await fetchAll(api.supabase, "order_items");
    expect(error).toBeNull(); expect(data).toHaveLength(840); expect(api.requests()).toBe(1);
    expect(data.map(r => r.n)).toEqual(make(840).map(r => r.n));
  });

  it("the bug: a plain select stops at 1,000; fetchAll returns all 1,203", async () => {
    const api = fakeApi(make(1203));
    const { data } = await fetchAll(api.supabase, "order_items");
    expect(data).toHaveLength(1203); expect(new Set(data.map(r => r.id)).size).toBe(1203);
    expect(data.map(r => r.n)).toEqual(make(1203).map(r => r.n));       // order kept
  });

  it("exactly 1,000 and 2,000 rows", async () => {
    expect((await fetchAll(fakeApi(make(1000)).supabase, "t")).data).toHaveLength(1000);
    expect((await fetchAll(fakeApi(make(2000)).supabase, "t")).data).toHaveLength(2000);
  });

  it("works if the project's cap is lower than 1,000", async () => {
    expect((await fetchAll(fakeApi(make(1203), { cap: 500 }).supabase, "t")).data).toHaveLength(1203);
  });

  it("a row deleted between two pages: notices the shift, re-reads, returns exactly the current rows", async () => {
    const rows = make(1500);
    const api = fakeApi(rows, { onRequest: (n, r) => { if (n === 2) r.splice(10, 1); } });   // shifts page 2 by one
    const { data } = await fetchAll(api.supabase, "t");
    expect(data.map(r => r.id)).toEqual(rows.map(r => r.id));          // r10 gone, r1000 not skipped
    expect(data).toHaveLength(1499);
  });

  it("a row added between two pages: nothing skipped or doubled", async () => {
    const rows = make(1500);
    const api = fakeApi(rows, { onRequest: (n, r) => { if (n === 2) r.splice(5, 0, { id: "new", n: -1 }); } });
    const { data } = await fetchAll(api.supabase, "t");
    expect(data.map(r => r.id)).toEqual(rows.map(r => r.id)); expect(data).toHaveLength(1501);
  });

  it("table changing on every single request: falls back to reading by id and still returns every row", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const rows = make(1500); let extra = 0;
    const api = fakeApi(rows, { onRequest: (n, r) => { if (n <= 6) r.splice(3, 0, { id: `x${extra++}`, n: -1 }); } });
    const { data } = await fetchAll(api.supabase, "t");
    expect(new Set(data.map(r => r.id))).toEqual(new Set(rows.map(r => r.id)));
    err.mockRestore();
  });

  it("empty table and an API without counts still work", async () => {
    expect((await fetchAll(fakeApi([]).supabase, "t")).data).toEqual([]);
    expect((await fetchAll(fakeApi(make(1203), { withCount: false }).supabase, "t")).data).toHaveLength(1203);
  });

  it("a failed read returns the error and no rows (the caller keeps what it has)", async () => {
    const bad = { from: () => { const c = { select: () => c, range: () => c, order: () => c, limit: () => c, gt: () => c, then: (ok) => Promise.resolve({ data: null, error: { message: "down" } }).then(ok) }; return c; } };
    const r = await fetchAll(bad, "t"); expect(r.data).toBeNull(); expect(r.error.message).toBe("down");
  });
});
