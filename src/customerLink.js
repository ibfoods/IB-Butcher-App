// Find-or-create the customer for a new order and return their id (or null).
// Looks the customer up in the database at save time — never in a device's cached customer list,
// which can be minutes old. Another counter may have just created the same customer; phone numbers
// are unique (customers_phone_digits_unique), so a failed insert means "look again and use theirs".
// Dec 15, 2026: Wantagh #128/#129 were saved with no customer link because of the old cached lookup.
export async function linkCustomer(supabase, { phoneDigits, phone, firstName, lastName, email, locationId }) {
  const findByPhone = async () => {
    const { data, error } = await supabase.from("customers").select("id, email").eq("phone_digits", phoneDigits).maybeSingle();
    if (error) console.error("customer lookup failed", error);
    return data || null;
  };
  const base = { phone, name: `${firstName} ${lastName}`, first_name: firstName, last_name: lastName, updated_at: new Date().toISOString() };

  let existing = await findByPhone();
  if (!existing) {
    const { data: created, error: insErr } = await supabase.from("customers")
      .insert({ ...base, email: email || null, home_location_id: locationId }).select("id").single();
    if (created) return created.id;
    existing = await findByPhone();             // created a moment ago on another device
    if (!existing) { console.error("customer create failed", insErr); return null; }
  }
  const { error: updErr } = await supabase.from("customers").update({ ...base, email: email || existing.email || null }).eq("id", existing.id);
  if (updErr) console.error("customer update failed", updErr);
  return existing.id;                           // link even if the name/email update failed
}
