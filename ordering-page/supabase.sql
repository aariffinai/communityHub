-- Run this whole file once in Supabase: SQL Editor -> New query -> Run

-- 1) Store settings (single row)
create table if not exists store_settings (
  id int primary key default 1 check (id = 1),
  store_name text not null default 'My Store',
  whatsapp text not null default '',
  updated_at timestamptz not null default now()
);
insert into store_settings (id) values (1) on conflict (id) do nothing;

-- 2) Menu items
create table if not exists menu_items (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  price numeric(10,2) not null check (price >= 0),
  category text not null default 'Others',
  image_url text,
  image_path text,
  available boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- 3) Row Level Security: everyone can read, only logged-in seller can write
alter table store_settings enable row level security;
alter table menu_items enable row level security;

drop policy if exists "public read settings" on store_settings;
drop policy if exists "seller write settings" on store_settings;
drop policy if exists "public read menu" on menu_items;
drop policy if exists "seller write menu" on menu_items;

create policy "public read settings" on store_settings for select using (true);
create policy "seller write settings" on store_settings for all to authenticated using (true) with check (true);
create policy "public read menu" on menu_items for select using (true);
create policy "seller write menu" on menu_items for all to authenticated using (true) with check (true);

-- 4) Storage bucket for food images (public read)
insert into storage.buckets (id, name, public)
values ('menu-images', 'menu-images', true)
on conflict (id) do nothing;

drop policy if exists "public read images" on storage.objects;
drop policy if exists "seller upload images" on storage.objects;
drop policy if exists "seller update images" on storage.objects;
drop policy if exists "seller delete images" on storage.objects;

create policy "public read images" on storage.objects for select using (bucket_id = 'menu-images');
create policy "seller upload images" on storage.objects for insert to authenticated with check (bucket_id = 'menu-images');
create policy "seller update images" on storage.objects for update to authenticated using (bucket_id = 'menu-images');
create policy "seller delete images" on storage.objects for delete to authenticated using (bucket_id = 'menu-images');
