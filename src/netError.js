// Plain messages for when saving fails (Dec 20, 2026). A dropped connection shows up as a cryptic
// browser message — "Load failed" on a Mac or iPad — so staff could not tell whether an order saved.
export const isNetErr = (m) => /load failed|failed to fetch|networkerror|network request failed|network connection was lost|internet connection appears to be offline|fetch failed|timed out/i.test(String(m || ""));
export const netMsg = (m) => (isNetErr(m) ? "the internet connection dropped." : `${String(m || "something went wrong").replace(/\.$/, "")}.`);

// What to tell the clerk when Place order fails.
//   stage before  — nothing was saved
//         sending — the order was sent; a dropped connection means we can't be sure it arrived
//         saved   — the order is in but its items are not
export function placeOrderError({ stage, raw, placedNo }) {
  const net = isNetErr(raw);
  if (stage === "saved") return `Order #${placedNo} WAS saved, but its items did NOT. Open it in Orders now and add the items. (${netMsg(raw)})`;
  if (stage === "sending" && net) return "The internet dropped while saving. This order MAY OR MAY NOT have saved.\nCheck the Orders tab for this customer before entering it again.";
  if (net) return "Order NOT saved — the internet connection dropped.\nCheck the Wi-Fi and tap Place order again.";
  if (/^(Not enough stock|Stock update failed)/.test(raw || "")) return raw;
  return `Order NOT saved — ${String(raw || "something went wrong").replace(/\.$/, "")}.\nTap Place order again.`;
}
