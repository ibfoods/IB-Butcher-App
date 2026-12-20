// Order search: live orders first, old ones folded, short numbers mean order numbers (Dec 20, 2026).
import { describe, it, expect } from "vitest";
import { makeMatcher, searchTiers } from "../src/orderSearch";

const today = "2026-12-20";
const O = (id, seq, name, date, phone = "(516) 555-0100", time = "10:00") => ({ id, order_seq: seq, customer_name: name, customer_phone: phone, pickup_date: date, pickup_time: time });
const orders = [
  O("nov126", 126, "Old November", "2026-11-25"),
  O("dec126", 126, "Cindy Vanacore", "2026-12-23"),
  O("dec128", 128, "Diana Accordino", "2026-12-23", "(516) 702-7756"),
  O("dec129", 129, "Diana Accordino", "2026-12-24", "(516) 702-7756"),
  O("dec9", 9, "Table 22", "2026-12-10"),
  O("today5", 5, "Pat Smith", "2026-12-20", "(516) 126-5400"),
  O("jan3", 3, "Pat Smith", "2027-01-02", "(516) 126-5400"),
];
const seqOf = (o) => o.order_seq;
const ranges = {
  today: (o) => o.pickup_date === today,
  month: (o) => o.pickup_date.slice(0, 7) === "2026-12",
  upcoming: (o) => o.pickup_date >= today,
  all: () => true,
};
const run = (query, range) => { const t = searchTiers(orders, { query, inRange: ranges[range], today, seqOf }); return { inView: t.inView.map(o => o.id), upcoming: t.upcoming.map(o => o.id), past: t.past.map(o => o.id) }; };

describe("what a search matches", () => {
  const hit = (q, o) => makeMatcher(q).match(o, o.order_seq);
  it("a short number is an order number, not a piece of a phone number", () => {
    expect(hit("126", orders[1])).toBe(true);
    expect(hit("126", orders[5])).toBe(false);          // phone (516) 126-5400 contains 126
    expect(hit("#126", orders[1])).toBe(true);
    expect(hit("12", orders[1])).toBe(false);           // exact number, not "starts with"
  });
  it("four or more digits also search phones; # never does", () => {
    expect(hit("5400", orders[5])).toBe(true);
    expect(hit("7756", orders[2])).toBe(true);
    expect(hit("#5400", orders[5])).toBe(false);
  });
  it("typed like a phone number, three digits are enough", () => {
    expect(hit("702-7756", orders[2])).toBe(true);
    expect(hit("(516) 702", orders[2])).toBe(true);
  });
  it("names, any case, including names with digits in them", () => {
    expect(hit("accord", orders[2])).toBe(true);
    expect(hit("TABLE 22", orders[4])).toBe(true);
    expect(hit("zzz", orders[2])).toBe(false);
  });
});

describe("how results are laid out", () => {
  it("This Month + 126: December's order only; November's is folded away", () => {
    expect(run("126", "month")).toEqual({ inView: ["dec126"], upcoming: [], past: ["nov126"] });
  });
  it("Today + 126 when the pickup is Wednesday: shown under 'also upcoming', never a dead end", () => {
    expect(run("126", "today")).toEqual({ inView: [], upcoming: ["dec126"], past: ["nov126"] });
  });
  it("a customer with orders on two days: selected day first, the other right below", () => {
    expect(run("smith", "today")).toEqual({ inView: ["today5"], upcoming: ["jan3"], past: [] });
    expect(run("accordino", "today")).toEqual({ inView: [], upcoming: ["dec128", "dec129"], past: [] });   // soonest first
  });
  it("This Month includes days already gone by in the month, after the upcoming ones", () => {
    expect(run("table", "month")).toEqual({ inView: ["dec9"], upcoming: [], past: [] });
    expect(run("#9", "today")).toEqual({ inView: [], upcoming: [], past: ["dec9"] });
  });
  it("Upcoming: everything live is in view; All: nothing is folded", () => {
    expect(run("126", "upcoming")).toEqual({ inView: ["dec126"], upcoming: [], past: ["nov126"] });
    expect(run("126", "all")).toEqual({ inView: ["dec126", "nov126"], upcoming: [], past: [] });
  });
});
