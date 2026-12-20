// Order activity log (sql/2026-12-20_order_activity.sql) — who did what to which order, and when.
// Records: created, edited (with what changed), cancelled, deleted (with a full copy of the order so
// it can be put back), receipt emailed (with the address).
// Logging never blocks or undoes the action itself: it runs after the action succeeded, and a
// failure (or no table yet) is only written to the console.
export const ACTIONS = { created: "Placed", edited: "Edited", cancelled: "Cancelled", deleted: "Deleted", receipt_sent: "Receipt emailed", receipt_failed: "Receipt email failed" };

export async function logActivity(supabase, { order, action, by, detail = {} }) {
  try {
    if (!order?.id) return false;
    const row = {
      order_id: order.id,
      location_id: order.location_id || "",
      order_number: order.order_seq ?? order.daily_number ?? null,
      pickup_date: order.pickup_date || null,
      customer_name: order.customer_name || "",
      action,
      by_name: by || null,
      detail,
    };
    const { error } = await supabase.from("order_activity").insert(row);
    if (error) { console.error("activity log failed", error.message); return false; }
    return true;
  } catch (e) { console.error("activity log failed", e); return false; }
}

// One order's history, oldest first. null = no table (or no access): show nothing.
export async function loadActivity(supabase, orderId) {
  try {
    const { data, error } = await supabase.from("order_activity").select("*").eq("order_id", orderId).order("at", { ascending: true });
    if (error) return null;
    return data || [];
  } catch { return null; }
}

// What changed in an edit, as [{ field, from, to }] — fields named the way staff talk.
// lineText(line) -> "2× Rib Roast (boned)" — supplied by the app, which knows the item names.
export function editChanges(before, after, lineText) {
  const out = [];
  const add = (field, a, b) => { const x = a == null ? "" : String(a), y = b == null ? "" : String(b); if (x !== y) out.push({ field, from: x, to: y }); };
  add("name", before.customer_name, after.customer_name);
  add("phone", before.customer_phone, after.customer_phone);
  add("email", before.customer_email || "", after.customer_email || "");
  add("pickup date", before.pickup_date, after.pickup_date);
  add("pickup time", before.pickup_time, after.pickup_time);
  add("store", before.location_id, after.location_id);
  add("order number", before.order_seq, after.order_seq);
  add("order note", before.notes || "", after.notes || "");
  const a = (before.lines || []).map(lineText).sort().join("; "), b = (after.lines || []).map(lineText).sort().join("; ");
  if (a !== b) out.push({ field: "items", from: a, to: b });
  return out;
}

// Plain-English one-liner for a history row.
export function describeActivity(r) {
  const d = r.detail || {};
  if (r.action === "edited") return (d.changes || []).length ? d.changes.map(c => `${c.field}: ${c.from || "(none)"} → ${c.to || "(none)"}`).join(" · ") : "saved with no changes";
  if (r.action === "receipt_sent" || r.action === "receipt_failed") return d.to ? `to ${d.to}` : "";
  if (r.action === "deleted") return "a full copy was kept";
  return "";
}
