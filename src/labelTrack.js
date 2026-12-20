// Label print tracking — which labels have been printed, which still need printing, and
// which printed labels no longer match the order.
//
// The app remembers what every printed label SAID (label_prints table, one row per print of
// one order at one counter). "What needs printing" is then a comparison of what the labels
// would say now with what is out there on packages. Nothing is stored on the order or its
// lines — editing an order deletes and re-creates its lines, so a tick stored on a line
// would be lost on every edit.
//
// A change to the phone number is deliberately NOT a change (Mike, Dec 20, 2026).
export const LABEL_FIELDS = ["customer", "month", "dailyNumber", "itemName", "caption", "note", "pickup", "location", "tag"];
const str = (v) => (v == null ? "" : String(v).trim());

// What gets stored for one label: just the words that print (no phone).
export const slimLabel = (l) => Object.fromEntries(LABEL_FIELDS.map(f => [f, str(l?.[f])]));
export const sigOf = (l) => LABEL_FIELDS.map(f => str(l?.[f])).join("\u0001");
const itemSig = (l) => ["itemName", "tag", "note", "caption"].map(f => str(l?.[f])).join("\u0001");
export const keyOf = (orderId, dept) => `${orderId}|${dept || "butcher"}`;

// a minus b, as bags of labels: each label in b cancels ONE identical label in a.
export function minusLabels(a, b, sig = sigOf) {
  const left = new Map();
  for (const l of b) left.set(sig(l), (left.get(sig(l)) || 0) + 1);
  const out = [];
  for (const l of a) { const s = sig(l); const n = left.get(s) || 0; if (n > 0) left.set(s, n - 1); else out.push(l); }
  return out;
}

// Replays the print history. Returns Map(key -> what is out there for that order + counter).
//   printed / marked : those labels now exist (a reprint replaces identical ones, it doesn't double them)
//   pulled           : those labels were taken off the packages
export function foldLabelEvents(events) {
  const sorted = [...(events || [])].map((e, i) => [e, i])
    .sort((x, y) => (Date.parse(x[0].printed_at) || 0) - (Date.parse(y[0].printed_at) || 0) || x[1] - y[1]).map(x => x[0]);
  const base = new Map();
  for (const e of sorted) {
    if (!e || !e.order_id) continue;
    const key = keyOf(e.order_id, e.dept);
    const b = base.get(key) || { key, orderId: e.order_id, dept: e.dept || "butcher", locationId: e.location_id || "", pickupDate: e.pickup_date || "", out: [], lastAt: null, lastBy: "" };
    const labels = Array.isArray(e.labels) ? e.labels : [];
    if (e.kind === "pulled") b.out = minusLabels(b.out, labels);
    else {
      b.out = minusLabels(b.out, labels).concat(labels);
      b.lastAt = e.printed_at || b.lastAt; b.lastBy = e.printed_by || "";
      if (e.pickup_date) b.pickupDate = e.pickup_date;
      if (e.location_id) b.locationId = e.location_id;
    }
    base.set(key, b);
  }
  return base;
}

// Compares the labels as they would print now with what is out there.
//   currentLabels : labels (from buildLabels, carrying orderId + dept) of the live orders in view
//   scope.orderIds: every order in view, INCLUDING cancelled ones (their labels need pulling)
//   scope.dept    : "" or one counter
//   scope.orphan  : (baseEntry) => true for a printed order that no longer exists but belongs in view
// One entry per order + counter:
//   state  none     never printed            -> toPrint = all its labels
//          ok       printed and up to date
//          add      printed, more to print   (add-on)
//          changed  printed, some labels differ now (print the new ones, pull the old ones)
//          pull     printed labels that should no longer exist (item removed, order cancelled/deleted)
export function planLabels(currentLabels, base, scope = {}) {
  const cur = new Map();
  for (const l of currentLabels || []) {
    if (!l.orderId) continue;
    const k = keyOf(l.orderId, l.dept);
    if (!cur.has(k)) cur.set(k, { orderId: l.orderId, dept: l.dept || "butcher", labels: [] });
    cur.get(k).labels.push(l);
  }
  const out = [];
  const seen = new Set();
  for (const [k, c] of cur) {
    seen.add(k);
    const b = base?.get(k);
    out.push(entry(k, c.orderId, c.dept, c.labels, b));
  }
  if (base) for (const [k, b] of base) {
    if (seen.has(k)) continue;
    if (scope.dept && b.dept !== scope.dept) continue;
    const inView = scope.orderIds ? scope.orderIds.has(b.orderId) : false;
    const orphan = !inView && scope.orphan ? !!scope.orphan(b) : false;
    if (!inView && !orphan) continue;
    out.push({ ...entry(k, b.orderId, b.dept, [], b), orphan });
  }
  return out;
}
function entry(key, orderId, dept, current, b) {
  const hasBase = !!b;
  const toPrint = hasBase ? minusLabels(current, b.out) : current;
  const toPull = hasBase ? minusLabels(b.out, current) : [];
  const state = !hasBase ? "none" : toPrint.length && toPull.length ? "changed" : toPrint.length ? "add" : toPull.length ? "pull" : "ok";
  return { key, orderId, dept, current, toPrint, toPull, hasBase, state, lastAt: b?.lastAt || null, lastBy: b?.lastBy || "", locationId: b?.locationId || "", pickupDate: b?.pickupDate || "" };
}

// One line of plain English for why an order's labels need attention, e.g.
// "pickup 12/23/26 2:00 PM → 12/23/26 4:00 PM" or "added Jumbo Shrimp - Cleaned; Rib Roast: note changed".
const uniq = (a) => [...new Set(a)];
export function describeChange(e) {
  if (!e || !e.hasBase || (!e.toPrint.length && !e.toPull.length)) return "";
  const P = e.toPrint, U = e.toPull, parts = [];
  if (P.length && U.length) {
    for (const [f, word] of [["customer", "name"], ["dailyNumber", "number"], ["pickup", "pickup"], ["location", "store"]]) {
      const a = uniq(U.map(x => str(x[f]))), b = uniq(P.map(x => str(x[f])));
      if (a.length === 1 && b.length === 1 && a[0] !== b[0]) parts.push(`${word} ${a[0] || "(none)"} → ${b[0] || "(none)"}`);
    }
  }
  // Item-level differences, ignoring the name / number / pickup lines handled above
  const p2 = minusLabels(P, U, itemSig), u2 = minusLabels(U, P, itemSig);
  const pn = uniq(p2.map(x => str(x.itemName))), un = uniq(u2.map(x => str(x.itemName)));
  const added = pn.filter(n => !un.includes(n)), removed = un.filter(n => !pn.includes(n));
  if (added.length) parts.push(`added ${added.join(", ")}`);
  if (removed.length) parts.push(`removed ${removed.join(", ")}`);
  for (const n of pn.filter(x => un.includes(x))) {
    const a = u2.filter(x => str(x.itemName) === n), b = p2.filter(x => str(x.itemName) === n);
    const diff = (f) => uniq(a.map(x => str(x[f]))).sort().join("|") !== uniq(b.map(x => str(x[f]))).sort().join("|");
    const why = [diff("tag") && "quantity", diff("note") && "note", diff("caption") && "counter"].filter(Boolean);
    parts.push(`${n}: ${why.length ? why.join(" and ") : "label"} changed`);
  }
  return parts.join("; ");
}
