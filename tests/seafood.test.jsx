// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import ItemPicker from "../src/ItemPicker";
import ItemPickerMain from "./ItemPickerBeforeDepartments";
import { buildLabels, labelCountFor, zplForLabel } from "../src/zebraPrint";
import { deptsForStore, deptsInView, orderDepts, linesInDept, deptOf, CAT_ORDER } from "../src/departments";
import { qtyPrefix, lineName, qtyText } from "../src/orderFmt";
import seafood from "./seafood.json";

// Butcher items shaped like the live ones (no department column on purpose in `legacy`)
const legacy = [
  { id: "be1416", name: "Bell & Evans Turkey - 14/16 lb", active: true, parent_id: null, sold_by: "each", label_mode: "default", category: "Turkeys", short_name: "B&E 14/16", tracked: true },
  { id: "be1416p", name: "Bell & Evans Turkey - 14/16 lb", active: true, parent_id: "be1416", sold_by: "each", label_mode: "default", category: "Turkeys", short_name: "Plain", tracked: false },
  { id: "be1416o", name: "Bell & Evans Turkey OVEN READY - 14/16 lb", active: true, parent_id: "be1416", sold_by: "each", label_mode: "default", category: "Turkeys", short_name: "Oven Ready", tracked: false },
  { id: "tb1012", name: "Bone In Turkey Breast  10-12 lb", active: true, parent_id: null, sold_by: "each", label_mode: "default", category: "Turkey Breast", short_name: null, tracked: false },
  { id: "chuck", name: "Chop Meat - Ground Chuck", active: true, parent_id: null, sold_by: "lb", label_mode: "default", category: "Chop Meat", short_name: "Ground Chuck", tracked: false },
  { id: "rib", name: "Rib Roast", active: true, parent_id: null, sold_by: "each", label_mode: "default", category: "Rib Roast", short_name: null, tracked: false },
  { id: "rib3", name: "3 Bone Rib Roast", active: true, parent_id: "rib", sold_by: "each", label_mode: "default", category: "Rib Roast", short_name: "3 Bone", tracked: false },
  { id: "rib4", name: "4 Bone Rib Roast", active: true, parent_id: "rib", sold_by: "each", label_mode: "default", category: "Rib Roast", short_name: "4 Bone", tracked: false },
  { id: "ham", name: "Bone-In Spiral Ham - 1/2", active: true, parent_id: null, sold_by: "each", label_mode: "default", category: "Other", short_name: null, tracked: false },
  { id: "old", name: "Retired item", active: false, parent_id: null, sold_by: "each", label_mode: "default", category: "Other", short_name: null, tracked: false },
];
const butcher = legacy.map(i => ({ ...i, department: "butcher", sort_order: null }));
const all = [...butcher, ...seafood];
const inv = { wantagh_be1416: 3 };
const pillTexts = (root = document.body) => [...root.querySelectorAll(".pills .pill")].map(b => b.querySelector("span")?.textContent ?? b.textContent);
const tap = (text) => fireEvent.click(screen.queryByRole("tab", { name: text }) || screen.getByRole("button", { name: text }));

beforeEach(() => { localStorage.clear(); });
afterEach(() => cleanup());

describe("store with Seafood OFF (every store today)", () => {
  it("shows no department switch and no seafood, even though seafood items exist", () => {
    render(<ItemPicker items={all} inv={inv} locationId="wantagh" lines={[]} onChange={() => {}} />);
    expect(document.querySelector(".dept-switch")).toBeNull();
    expect(pillTexts()).toEqual(["Turkeys", "Turkey Breast", "Chop Meat", "Other", "Rib Roast"]);
    expect(document.body.textContent).not.toMatch(/Shrimp|Seafood|Lobster/);
  });

  it("a device that last used Seafood at another store still opens on Butcher", () => {
    localStorage.setItem("ib_dept_v1", "seafood");
    render(<ItemPicker items={all} inv={inv} locationId="wantagh" lines={[]} onChange={() => {}} depts={["butcher"]} />);
    expect(pillTexts()).toEqual(["Turkeys", "Turkey Breast", "Chop Meat", "Other", "Rib Roast"]);
  });

  // The whole butcher walk-through must render the same HTML as the code that is live now.
  it.each([["database without the new columns", legacy], ["database with the new columns", butcher]])("butcher flow is unchanged vs. live code (%s)", (_n, items) => {
    const walk = (Comp) => {
      const shots = [];
      const onChange = vi.fn();
      const { container, unmount } = render(<Comp items={items} inv={inv} locationId="wantagh" lines={[]} onChange={onChange} canOverride={false} />);
      const snap = () => shots.push(container.innerHTML);
      snap();
      fireEvent.click(within(container).getByRole("button", { name: "Turkeys" })); snap();
      fireEvent.click(within(container).getByRole("button", { name: /B&E 14\/16/ })); snap();
      fireEvent.click(within(container).getByRole("button", { name: "Oven Ready" })); snap();
      fireEvent.click(within(container).getByRole("button", { name: "More" })); snap();
      fireEvent.click(within(container).getByRole("button", { name: "Add to order" })); snap();
      unmount();
      return { shots, calls: onChange.mock.calls };
    };
    const live = walk(ItemPickerMain);
    const now = walk(ItemPicker);
    expect(now.shots).toEqual(live.shots);
    expect(now.calls).toEqual(live.calls);
    expect(now.calls[0][0]).toEqual([{ item_id: "be1416o", quantity: 2, note: "" }]);
  });

  it("existing lines on an order render the same as live code, including edit", () => {
    const lines = [{ item_id: "be1416p", quantity: 2, note: "no giblets" }, { item_id: "chuck", quantity: 2.5, note: "" }];
    const a = render(<ItemPickerMain items={butcher} inv={inv} locationId="wantagh" lines={lines} onChange={() => {}} autoStart={false} />);
    const htmlA = a.container.innerHTML; fireEvent.click(within(a.container).getAllByRole("button", { name: "Edit" })[1]); const editA = a.container.innerHTML; a.unmount();
    const b = render(<ItemPicker items={butcher} inv={inv} locationId="wantagh" lines={lines} onChange={() => {}} autoStart={false} />);
    const htmlB = b.container.innerHTML; fireEvent.click(within(b.container).getAllByRole("button", { name: "Edit" })[1]); const editB = b.container.innerHTML;
    expect(htmlB).toEqual(htmlA);
    expect(editB).toEqual(editA);
  });
});

describe("store with Seafood ON", () => {
  const depts = ["butcher", "seafood"];

  it("opens on Butcher, shows the switch, and never mixes the two menus", () => {
    render(<ItemPicker items={all} inv={inv} locationId="woodbury" lines={[]} onChange={() => {}} depts={depts} />);
    const tabs = [...document.querySelectorAll(".dept-tab")];
    expect(tabs.map(t => t.textContent)).toEqual(["Butcher", "Seafood"]);
    expect(tabs[0].className).toMatch(/\bon\b/);
    expect(pillTexts()).toEqual(["Turkeys", "Turkey Breast", "Chop Meat", "Other", "Rib Roast"]);
    tap("Seafood");
    expect(pillTexts()).toEqual(CAT_ORDER.seafood);
    expect(pillTexts()).toHaveLength(11);
    expect(document.body.textContent).not.toMatch(/Turkeys|Chop Meat|Rib Roast/);
  });

  it("Shrimp → Jumbo Shrimp → Cleaned → 3 lb lands on the order as the right item", () => {
    const onChange = vi.fn();
    render(<ItemPicker items={all} inv={inv} locationId="woodbury" lines={[]} onChange={onChange} depts={depts} />);
    tap("Seafood"); tap("Shrimp");
    expect(pillTexts()).toEqual(["Extra Large Shrimp", "Jumbo Shrimp", "Wild Jumbo Shrimp", "Colossal Shrimp"]);
    tap("Jumbo Shrimp");
    expect(pillTexts()).toEqual(["Shell-on", "Cleaned", "Cooked"]);
    expect(document.body.textContent).toMatch(/Jumbo Shrimp — which one\?/);
    tap("Cleaned");
    expect(document.body.textContent).toMatch(/Jumbo Shrimp, Cleaned/);
    tap("More"); tap("More"); tap("More"); tap("More");     // 1 → 3 lb in half-pound steps
    tap("Add to order");
    expect(onChange).toHaveBeenCalledWith([{ item_id: "sf_jumbo_shrimp__cleaned", quantity: 3, note: "" }]);
    expect(localStorage.getItem("ib_dept_v1")).toBe("seafood");
  });

  it("the device remembers Seafood for the next order", () => {
    localStorage.setItem("ib_dept_v1", "seafood");
    render(<ItemPicker items={all} inv={inv} locationId="woodbury" lines={[]} onChange={() => {}} depts={depts} />);
    expect(document.querySelector(".dept-tab.on").textContent).toBe("Seafood");
    expect(pillTexts()[0]).toBe("Shrimp");
  });

  it("an item with no choices goes straight to quantity; each-items count whole pieces", () => {
    const onChange = vi.fn();
    render(<ItemPicker items={all} inv={inv} locationId="woodbury" lines={[]} onChange={onChange} depts={depts} />);
    tap("Seafood"); tap("Stuffed & Prepared"); tap("Jumbo Lump Crab Cakes");
    expect(screen.getByRole("button", { name: "Add to order" })).toBeTruthy();
    tap("More");
    tap("Add to order");
    expect(onChange).toHaveBeenCalledWith([{ item_id: "sf_jumbo_lump_crab_cakes", quantity: 2, note: "" }]);
  });

  it("every seafood category, product and choice is reachable, in list order", () => {
    const seen = new Set();
    for (const cat of CAT_ORDER.seafood) {
      const prods = seafood.filter(i => !i.parent_id && i.category === cat);
      for (const p of prods) {
        const { unmount } = render(<ItemPicker items={all} inv={inv} locationId="woodbury" lines={[]} onChange={() => {}} depts={depts} />);
        tap("Seafood"); tap(cat);
        expect(pillTexts()).toEqual(prods.map(x => x.name));
        tap(p.name);
        const kids = seafood.filter(i => i.parent_id === p.id);
        if (kids.length) { expect(pillTexts()).toEqual(kids.map(k => k.short_name)); kids.forEach(k => seen.add(k.id)); }
        else { expect(screen.getByRole("button", { name: "Add to order" })).toBeTruthy(); seen.add(p.id); }
        unmount();
      }
    }
    expect(seen.size).toBe(seafood.filter(i => !seafood.some(c => c.parent_id === i.id)).length);   // 57 products → 83 orderable items
  });

  it("one order can hold both departments; editing a seafood line while on Butcher works", () => {
    const lines = [{ item_id: "rib3", quantity: 1, note: "" }, { item_id: "sf_lobster_tails__8_oz", quantity: 6, note: "split" }];
    const onChange = vi.fn();
    render(<ItemPicker items={all} inv={inv} locationId="woodbury" lines={lines} onChange={onChange} depts={depts} autoStart={false} />);
    expect(document.body.textContent).toMatch(/Rib Roast, 3 Bone/);
    expect(document.body.textContent).toMatch(/6× Lobster Tails, 8 oz/);
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[1]);
    tap("More"); tap("Save");
    expect(onChange).toHaveBeenCalledWith([lines[0], { item_id: "sf_lobster_tails__8_oz", quantity: 7, note: "split" }]);
  });
});

describe("labels", () => {
  const locs = [{ id: "wantagh", name: "Wantagh" }, { id: "woodbury", name: "Woodbury" }];
  const fmt = { date: d => d, time: t => t };
  const order = (id, loc) => ({ id, location_id: loc, customer_name: "Pat Test", customer_phone: "(516) 555-0100", pickup_date: "2026-12-24", pickup_time: "10:00", daily_number: 45, notes: "call on arrival" });
  const strip = (l) => l.map(({ caption, ...rest }) => rest);

  it("butcher-only store: labels are identical to today's (caption stays ITEM)", () => {
    const o = order("o1", "wantagh");
    const map = { o1: [{ item_id: "be1416o", quantity: 2, note: "" }, { item_id: "chuck", quantity: 2.5, note: "lean" }] };
    const labels = buildLabels([o], map, butcher, locs, fmt, { dept: "", multiDept: () => false });
    expect(labels.map(l => l.caption)).toEqual(["ITEM", "ITEM", "ITEM"]);
    expect(labels.map(l => l.tag)).toEqual(["1 of 2", "2 of 2", "2.5 LB"]);
    expect(labels[0].note).toBe("call on arrival");
    // same payloads the old signature produced (no options at all)
    expect(strip(buildLabels([o], map, legacy, locs, fmt))).toEqual(strip(labels));
    expect(zplForLabel(labels[0])).toContain("^FDITEM^FS");
  });

  it("mixed order at a Seafood store: each label names its counter and flags the other", () => {
    const o = order("o2", "woodbury");
    const map = { o2: [{ item_id: "rib3", quantity: 1, note: "" }, { item_id: "sf_jumbo_lump_crab_cakes", quantity: 24, note: "" }, { item_id: "sf_jumbo_shrimp__cooked", quantity: 3, note: "tails off" }] };
    const opts = { multiDept: (id) => id === "woodbury" };
    const allL = buildLabels([o], map, all, locs, fmt, { ...opts, dept: "" });
    expect(allL.map(l => [l.caption, l.itemName, l.tag])).toEqual([
      ["BUTCHER · ALSO SEAFOOD", "3 Bone Rib Roast", ""],
      ["SEAFOOD · ALSO BUTCHER", "Jumbo Lump Crab Cakes", "QTY 24"],     // 24 pieces → ONE label
      ["SEAFOOD · ALSO BUTCHER", "Jumbo Shrimp - Cooked", "3 LB"],
    ]);
    const sea = buildLabels([o], map, all, locs, fmt, { ...opts, dept: "seafood" });
    expect(sea.map(l => l.itemName)).toEqual(["Jumbo Lump Crab Cakes", "Jumbo Shrimp - Cooked"]);
    expect(sea[0].note).toBe("call on arrival");            // order note rides on the first label of that counter's stack
    expect(sea[1].note).toBe("tails off");
    expect(buildLabels([o], map, all, locs, fmt, { ...opts, dept: "butcher" }).map(l => l.itemName)).toEqual(["3 Bone Rib Roast"]);
    expect(zplForLabel(sea[0])).toContain("^FDSEAFOOD · ALSO BUTCHER^FS");
  });

  it("a butcher-only order at a Seafood store just says BUTCHER", () => {
    const o = order("o3", "woodbury");
    const labels = buildLabels([o], { o3: [{ item_id: "ham", quantity: 1, note: "" }] }, all, locs, fmt, { multiDept: () => true });
    expect(labels[0].caption).toBe("BUTCHER");
  });

  it("label counts: seafood is one per line, butcher rules unchanged", () => {
    const byId = (id) => all.find(i => i.id === id);
    expect(labelCountFor(byId("sf_jumbo_lump_crab_cakes"), 24)).toBe(1);
    expect(labelCountFor(byId("sf_live_lobsters__1_5_lb"), 6)).toBe(1);
    expect(labelCountFor(byId("be1416o"), 3)).toBe(3);
    expect(labelCountFor(byId("chuck"), 4)).toBe(1);
  });
});

describe("department helpers and wording", () => {
  it("which departments a screen offers", () => {
    expect(deptsForStore({}, "wantagh")).toEqual(["butcher"]);
    expect(deptsForStore({ woodbury: true }, "woodbury")).toEqual(["butcher", "seafood"]);
    expect(deptsInView({ woodbury: true }, "wantagh")).toEqual(["butcher"]);
    expect(deptsInView({ woodbury: true }, "")).toEqual(["butcher", "seafood"]);
    expect(deptsInView({}, "")).toEqual(["butcher"]);
  });
  it("items without a department are Butcher; choices follow their parent", () => {
    expect(deptOf(legacy[0], legacy)).toBe("butcher");
    expect(deptOf({ id: "x", parent_id: "sf_crab_meat" }, all)).toBe("seafood");
    const lines = [{ item_id: "rib3" }, { item_id: "sf_bay_scallops" }];
    expect(orderDepts(lines, all)).toEqual(["butcher", "seafood"]);
    expect(orderDepts([{ item_id: "rib3" }], all)).toEqual(["butcher"]);
    expect(linesInDept(lines, all, "seafood")).toEqual([{ item_id: "sf_bay_scallops" }]);
    expect(linesInDept(lines, all, "")).toEqual(lines);
  });
  it("how seafood lines read on the order and the receipt", () => {
    const byId = (id) => all.find(i => i.id === id);
    const read = (id, q) => `${qtyPrefix(byId(id), q)}${lineName(byId(id), all)}`;
    expect(read("sf_jumbo_shrimp__cleaned", 3)).toBe("3 lb Jumbo Shrimp, Cleaned");
    expect(read("sf_little_neck_clams_dozen__unshucked", 4)).toBe("4× Little Neck Clams (dozen), Unshucked");
    expect(read("sf_live_lobsters__1_5_lb", 6)).toBe("6× Live Lobsters, 1.5 lb");
    expect(read("sf_bay_scallops", 1)).toBe("1 lb Bay Scallops");
    expect(qtyText(byId("sf_cod_fillet__scampi"), 2.5)).toBe("2.5 lb");
    expect(byId("sf_cod_fillet__scampi").name).toBe("Cod Fillet - Scampi");   // full name: what labels, receipts and reports print
  });
});
