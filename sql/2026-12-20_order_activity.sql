-- Order activity log — Dec 20, 2026
-- ADDITIVE ONLY. One new table. Touches no order, order line, customer, item or inventory row.
--
-- One row each time someone places, edits, cancels or deletes an order, or emails its receipt:
-- who, when, which order, and what changed. A deleted order's row holds a full copy of the
-- order and its items, so it can be put back.
-- No link to orders on purpose: the history must survive a deleted order, and nothing about
-- taking, editing or deleting an order can be blocked by this table.
--
-- The app works with or without this table. Rows are only ever added (signed-in staff can read
-- and add, never change or delete). The nightly backup picks it up automatically.
--
-- Undo:  drop table public.order_activity;

create table if not exists public.order_activity (
  id            uuid primary key default gen_random_uuid(),
  order_id      text not null,
  location_id   text not null default '',
  order_number  integer,
  pickup_date   text,
  customer_name text not null default '',
  action        text not null check (action in ('created', 'edited', 'cancelled', 'deleted', 'receipt_sent', 'receipt_failed')),
  by_name       text,
  detail        jsonb not null default '{}'::jsonb,
  at            timestamptz not null default now()
);
create index if not exists order_activity_order_idx on public.order_activity (order_id);
create index if not exists order_activity_at_idx on public.order_activity (at);

alter table public.order_activity enable row level security;
revoke all on public.order_activity from anon, authenticated;
grant select, insert on public.order_activity to authenticated;
grant select, insert, update, delete on public.order_activity to service_role;

drop policy if exists "signed in read" on public.order_activity;
drop policy if exists "signed in add" on public.order_activity;
create policy "signed in read" on public.order_activity for select to authenticated using (true);
create policy "signed in add"  on public.order_activity for insert to authenticated with check (true);

notify pgrst, 'reload schema';
