// Departments. Every item belongs to one (items.department; anything without one is
// Butcher). A store sells Butcher always and Seafood only when it is switched on in
// Admin → Store settings (printer_settings.seafood_enabled). With Seafood off, the
// app looks and behaves exactly as it did before departments existed.

export const DEPTS = [
  { id: "butcher", name: "Butcher" },
  { id: "seafood", name: "Seafood" },
];
export const deptName = (id) => DEPTS.find(d => d.id === id)?.name || "Butcher";

// A choice (child item) follows its parent if it has no department of its own.
export function deptOf(item, items) {
  if (!item) return "butcher";
  if (item.department) return item.department;
  const parent = item.parent_id && items ? items.find(i => i.id === item.parent_id) : null;
  return parent?.department || "butcher";
}

// Departments a store sells, in display order. seafoodOn: { [locationId]: bool }
export const deptsForStore = (seafoodOn, locationId) => (seafoodOn?.[locationId] ? ["butcher", "seafood"] : ["butcher"]);
// For a screen showing one store, or every store when locationId is "".
export function deptsInView(seafoodOn, locationId) {
  if (locationId) return deptsForStore(seafoodOn, locationId);
  return Object.values(seafoodOn || {}).some(Boolean) ? ["butcher", "seafood"] : ["butcher"];
}

// Departments an order touches, in display order. lines: [{ item_id }]
export function orderDepts(lines, items) {
  const seen = new Set((lines || []).map(li => deptOf(items.find(i => i.id === li.item_id), items)));
  return DEPTS.map(d => d.id).filter(id => seen.has(id));
}
export const linesInDept = (lines, items, dept) =>
  !dept ? (lines || []) : (lines || []).filter(li => deptOf(items.find(i => i.id === li.item_id), items) === dept);

// Order of the category pills, per department. Categories not listed follow, A–Z.
export const CAT_ORDER = {
  butcher: ["Turkeys", "Turkey Breast", "Chop Meat", "Other"],
  seafood: ["Shrimp", "Scallops", "Clams, Oysters & Mussels", "Lobster & Crab", "Calamari & Octopus", "Salmon",
    "Fish Fillets & Steaks", "Kabobs & Skewers", "Stuffed & Prepared", "Smoked & Salads", "Platters"],
};
export function sortCats(cats, dept) {
  const order = CAT_ORDER[dept] || [];
  return [...cats].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) || a.localeCompare(b));
}

// The device remembers the last department a clerk picked, so the iPad at the
// seafood counter opens on Seafood.
const DEPT_KEY = "ib_dept_v1";
export const readDept = () => { try { return localStorage.getItem(DEPT_KEY) || ""; } catch { return ""; } };
export const writeDept = (id) => { try { localStorage.setItem(DEPT_KEY, id); } catch {} };
