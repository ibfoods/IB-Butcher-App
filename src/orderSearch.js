// Order search on the Orders screen (Dec 20, 2026).
// Search answers "which live order is this?":
//   inView    matches inside the selected dates (the pill stays lit)
//   upcoming  matches on other days that have not happened yet — always shown, so a second
//             order or a pickup on another day is never a dead end
//   past      matches on days gone by, outside the selected dates — folded behind one line
// Both counters are searched (the Butcher / Seafood pill is ignored while searching): missing
// half of a customer's order at pickup costs more than an extra row.
//
// What a query matches:
//   "#126"            order number only
//   "126"             order number; ALSO phone only from four digits up ("5400")
//   "921-5400", "(516) 921"   phone (three or more digits once the punctuation is removed)
//   anything else     customer name
// Order numbers restart every month, so a short number must not also match every phone
// number that happens to contain those digits.
export function makeMatcher(query) {
  const q = String(query || "").trim().toLowerCase();
  const hash = q.startsWith("#");
  const bare = q.replace(/^#/, "").trim();
  const allDigits = /^\d+$/.test(bare);
  const qd = q.replace(/\D/g, "");
  const isNumber = (seq) => allDigits && String(seq) === bare;
  const match = (o, seq) => {
    if (!q) return false;
    if (isNumber(seq)) return true;
    if (hash) return false;
    const phone = String(o.customer_phone || "").replace(/\D/g, "");
    if (allDigits) return bare.length >= 4 && phone.includes(bare);
    if (qd.length >= 3 && phone.includes(qd)) return true;
    return String(o.customer_name || "").toLowerCase().includes(q);
  };
  return { match, isNumber };
}

// orders: already limited to what the user may see (store, cancelled on/off).
export function searchTiers(orders, { query, inRange, today, seqOf }) {
  const { match, isNumber } = makeMatcher(query);
  const rank = (o) => (isNumber(seqOf(o)) ? 0 : 1);              // an exact order number beats a phone match
  const cmp = (a, b) => String(a || "").localeCompare(String(b || ""));
  const soonest = (a, b) => rank(a) - rank(b) || cmp(a.pickup_date, b.pickup_date) || cmp(a.pickup_time, b.pickup_time) || seqOf(a) - seqOf(b);
  const latest = (a, b) => rank(a) - rank(b) || cmp(b.pickup_date, a.pickup_date) || cmp(a.pickup_time, b.pickup_time) || seqOf(a) - seqOf(b);
  const isUpcoming = (o) => String(o.pickup_date || "") >= today;
  const hits = orders.filter(o => match(o, seqOf(o)));
  const mine = hits.filter(inRange), other = hits.filter(o => !inRange(o));
  return {
    inView: [...mine.filter(isUpcoming).sort(soonest), ...mine.filter(o => !isUpcoming(o)).sort(latest)],
    upcoming: other.filter(isUpcoming).sort(soonest),
    past: other.filter(o => !isUpcoming(o)).sort(latest),
  };
}
