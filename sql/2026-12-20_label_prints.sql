-- Label print history — Dec 20, 2026
-- ADDITIVE ONLY. One new table. Touches no order, order line, customer, item or inventory row.
--
-- One row each time labels are printed for one order at one counter (Butcher / Seafood),
-- holding what each printed label said. The app compares that with what the labels would say
-- now to show: not printed / printed / more to print / changed / old label to pull.
--   kind     printed = sent to the Zebra or confirmed after the print window
--            marked  = marked as printed without printing (not used by the app yet)
--            pulled  = old labels taken off the packages
--   labels   the words on each label (name, number, item, quantity tag, notes, pickup, store,
--            counter caption). No phone number: a phone change is not a label change.
--   No link to orders on purpose: nothing about taking, editing or deleting an order can be
--   blocked by this table, and the history survives a deleted order so its labels can be pulled.
--
-- The app works with or without this table. Without it, every screen is exactly as before.
-- Rows are only ever added by the app (signed-in staff can read and add, not change or delete).
-- The nightly backup picks the table up automatically (ops_backup_tables lists every table).
--
-- Undo:  drop table public.label_prints;

create table if not exists public.label_prints (
  id          uuid primary key default gen_random_uuid(),
  order_id    text not null,
  location_id text not null default '',
  dept        text not null default 'butcher',
  kind        text not null default 'printed' check (kind in ('printed', 'marked', 'pulled')),
  method      text,                                  -- zebra | dialog
  pickup_date text,                                  -- the order's pickup date when printed (YYYY-MM-DD)
  labels      jsonb not null default '[]'::jsonb,
  printed_by  text,
  printed_at  timestamptz not null default now()
);
create index if not exists label_prints_order_idx on public.label_prints (order_id);
create index if not exists label_prints_printed_at_idx on public.label_prints (printed_at);

alter table public.label_prints enable row level security;
revoke all on public.label_prints from anon, authenticated;
grant select, insert on public.label_prints to authenticated;
grant select, insert, update, delete on public.label_prints to service_role;

drop policy if exists "signed in read" on public.label_prints;
drop policy if exists "signed in add" on public.label_prints;
create policy "signed in read" on public.label_prints for select to authenticated using (true);
create policy "signed in add"  on public.label_prints for insert to authenticated with check (true);

-- Tell the API the table exists
notify pgrst, 'reload schema';
