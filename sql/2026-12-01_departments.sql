-- Departments (Butcher / Seafood) — Dec 1, 2026
-- ADDITIVE ONLY. Touches no order, order line, customer or inventory row.
--   items.department             which counter's menu an item is on; every existing item = 'butcher'
--   items.sort_order             optional pill order inside a category (null = as before)
--   printer_settings.seafood_enabled   per-store switch (Admin -> Store settings); off everywhere
-- The app works with or without these columns: with Seafood off at a store, screens
-- look and behave exactly as before. Access rules are unchanged (signed-in read,
-- manager write on both tables), so no new policies are needed.
--
-- Undo (only if no seafood orders have been taken):
--   delete from public.items where department = 'seafood';
--   alter table public.items drop column department, drop column sort_order;
--   alter table public.printer_settings drop column seafood_enabled;

-- Restore point for the two tables this touches
create schema if not exists backup;
create table if not exists backup.items_2026_12_01 as select * from public.items;
create table if not exists backup.printer_settings_2026_12_01 as select * from public.printer_settings;

alter table public.items add column if not exists department text not null default 'butcher';
alter table public.items drop constraint if exists items_department_check;
alter table public.items add constraint items_department_check check (department in ('butcher', 'seafood'));
alter table public.items add column if not exists sort_order integer;

alter table public.printer_settings add column if not exists seafood_enabled boolean not null default false;
