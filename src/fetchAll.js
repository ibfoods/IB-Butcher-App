// Read EVERY row of a table.
// The database API hands back at most a fixed number of rows per request (1,000 unless the
// project setting was changed) and reports success — a plain select() silently drops the rest.
// Dec 20, 2026: order_items was at 840 rows and growing ~100 a day; past 1,000 the newest order
// lines would have vanished from every screen, label run and report.
//
// Rows are read in pages, in the order the database returns them. No ORDER BY on purpose: the
// app has always shown an order's lines in that order, and sorting here would reshuffle them.
// To make paging safe without a sort, each page re-reads the last few rows of the page before
// it. If those don't match (a row was added or removed in between and everything shifted), or
// the total doesn't equal the table's row count, the whole read starts over. After three tries
// it falls back to reading by id, which can never skip a row (only the line order may differ).
export const PAGE = 1000;
const OVERLAP = 25;

async function readOnce(supabase, table, filter) {
  const rows = []; let total = null;
  for (let guard = 0; guard < 400; guard++) {
    const overlap = Math.min(OVERLAP, rows.length);
    const from = rows.length - overlap;
    let q = supabase.from(table).select("*", { count: "exact" });
    if (filter) q = filter(q);
    const { data, error, count } = await q.range(from, from + PAGE - 1);
    if (error) return { error };
    const page = data || [];
    if (typeof count === "number") total = count;
    for (let i = 0; i < overlap; i++) if (page[i]?.id !== rows[from + i].id) return { shifted: true };
    const fresh = page.slice(overlap);
    rows.push(...fresh);
    if (!fresh.length) break;                                          // nothing more to read
    if (total != null ? rows.length >= total : page.length < PAGE) break;
  }
  if (total != null && rows.length !== total) return { shifted: true };
  if (new Set(rows.map(r => r.id)).size !== rows.length) return { shifted: true };
  return { rows };
}

// Fallback: page by id. Complete by construction, but returns rows sorted by id.
async function readById(supabase, table, filter) {
  const rows = [];
  for (let guard = 0; guard < 400; guard++) {
    let q = supabase.from(table).select("*");
    if (filter) q = filter(q);
    q = q.order("id").limit(PAGE);
    if (rows.length) q = q.gt("id", rows[rows.length - 1].id);
    const { data, error } = await q;
    if (error) return { error };
    rows.push(...(data || []));
    if (!data || !data.length) break;
  }
  return { rows };
}

// filter (optional): (query) => query with conditions added, e.g. q => q.gte("printed_at", since)
export async function fetchAll(supabase, table, filter) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await readOnce(supabase, table, filter);
    if (r.error) return { data: null, error: r.error };
    if (r.rows) return { data: r.rows, error: null };
  }
  console.error(`fetchAll(${table}): table kept changing during the read — reading by id instead`);
  const r = await readById(supabase, table, filter);
  return r.error ? { data: null, error: r.error } : { data: r.rows, error: null };
}
