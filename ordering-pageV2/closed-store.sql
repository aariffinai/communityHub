-- Let buyers see (not order) the menu and slider ads of closed stores
alter policy "public read menu" on public.menu_items
  using (exists (select 1 from public.stores s where s.id = menu_items.store_id and s.active));

alter policy "public read live slides" on public.slider_ads
  using (active
    and (start_date is null or start_date <= (now() at time zone 'Asia/Kuala_Lumpur')::date)
    and (end_date is null or end_date >= (now() at time zone 'Asia/Kuala_Lumpur')::date)
    and exists (select 1 from public.stores s where s.id = slider_ads.store_id and s.active));
