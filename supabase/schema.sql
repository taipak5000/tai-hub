-- ================================================================
-- ☁️ tai-hub の「ログインして同期」用の表（js/cloud-sync.js）
-- Supabase の SQL Editor に全部貼り付けて「Run」を1回押す。何度実行しても壊れない。
--
-- ・1人1行。payload は端末で暗号化した文字列（E1: AES-GCM。中身は引継ぎコードと同じ G1: gzip＋Base64。js/cloud-crypto.js）。運営者にも中身は読めない。
-- ・RLS（行ごとの権限）をオンにして、ログインした本人の行だけ読み書き・削除できるようにする。
--   公開用キー（anon key）はサイトに載るので、RLSが無いとだれでも全員の行を読めてしまう。必ず残すこと。
-- ・updated_at はサーバーの時刻で入れる（端末の時計がずれていても前後が狂わない）。
-- ================================================================

create table if not exists public.user_data (
  user_id     uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  payload     text not null check (char_length(payload) <= 5000000),
  key_count   integer not null default 0,
  device_id   text check (device_id is null or char_length(device_id) <= 64),
  updated_at  timestamptz not null default clock_timestamp()
);

-- 書き込むたびに updated_at をサーバーの時刻にする（クライアントが送った値は使わない）
create or replace function public.user_data_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

drop trigger if exists user_data_touch on public.user_data;
create trigger user_data_touch
  before insert or update on public.user_data
  for each row execute function public.user_data_touch();

-- 行ごとの権限
alter table public.user_data enable row level security;

drop policy if exists "user_data_select_own" on public.user_data;
create policy "user_data_select_own" on public.user_data
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "user_data_insert_own" on public.user_data;
create policy "user_data_insert_own" on public.user_data
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "user_data_update_own" on public.user_data;
create policy "user_data_update_own" on public.user_data
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "user_data_delete_own" on public.user_data;
create policy "user_data_delete_own" on public.user_data
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ログインしていない人（anon）には何も許さない。ログインした人も上のポリシーで自分の行だけ
revoke all on table public.user_data from anon;
grant select, insert, update, delete on table public.user_data to authenticated;
