-- Shree Gauri Shankar Mandir Trust app – cloud sync storage (Supabase / PostgreSQL)
-- Run this ONCE in Supabase: Project → SQL Editor → New query → paste → Run.
--
-- The cloud keeps only ENCRYPTED data. It cannot read donors, receipts or accounts: the key is
-- unlocked only by the users' passwords on their own devices. The table is closed to direct access;
-- devices can only use the three functions below, and only with the vault's secret token
-- (contained in the "device link code" the administrator shares with trust devices).

create table if not exists public.sgsmt_vault (
  id          text primary key,
  write_hash  text not null,                 -- sha-256 of the vault token (the token itself is never stored)
  rev         bigint not null default 1,
  auth        jsonb not null,                -- users + their wrapped (encrypted) data keys
  data        jsonb not null,                -- AES-256-GCM encrypted database
  updated_at  timestamptz not null default now(),
  updated_by  text
);
create table if not exists public.sgsmt_vault_history (   -- previous versions, kept 60 days, for recovery
  id bigint generated always as identity primary key,
  vault_id text not null, rev bigint not null, auth jsonb, data jsonb, saved_at timestamptz not null default now(), saved_by text
);
create index if not exists sgsmt_vault_history_vault on public.sgsmt_vault_history (vault_id, rev);

alter table public.sgsmt_vault enable row level security;          -- no policies: no direct reads/writes
alter table public.sgsmt_vault_history enable row level security;
revoke all on public.sgsmt_vault, public.sgsmt_vault_history from anon, authenticated;

create or replace function public.sgsmt_hash(p_token text) returns text
  language sql immutable set search_path = public, pg_catalog
  as $$ select encode(sha256(convert_to(p_token, 'UTF8')), 'hex') $$;

-- create the vault (first device). Fails if it already exists.
create or replace function public.sgsmt_vault_create(p_id text, p_token text, p_auth jsonb, p_data jsonb, p_by text)
  returns jsonb language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  if length(p_token) < 32 or length(p_id) < 16 then raise exception 'invalid vault'; end if;
  insert into sgsmt_vault (id, write_hash, rev, auth, data, updated_by) values (p_id, sgsmt_hash(p_token), 1, p_auth, p_data, p_by);
  return jsonb_build_object('rev', 1);
exception when unique_violation then
  raise exception 'vault exists';
end $$;

-- read: returns only {rev} when nothing changed since p_since (cheap polling)
create or replace function public.sgsmt_vault_get(p_id text, p_token text, p_since bigint default 0)
  returns jsonb language plpgsql security definer set search_path = public, pg_catalog as $$
declare v sgsmt_vault;
begin
  select * into v from sgsmt_vault where id = p_id;
  if not found or v.write_hash <> sgsmt_hash(p_token) then raise exception 'access denied'; end if;
  if v.rev = p_since then return jsonb_build_object('rev', v.rev); end if;
  return jsonb_build_object('rev', v.rev, 'auth', v.auth, 'data', v.data, 'updated_at', v.updated_at, 'updated_by', v.updated_by);
end $$;

-- write with compare-and-swap: succeeds only if the cloud is still at p_expected
create or replace function public.sgsmt_vault_put(p_id text, p_token text, p_expected bigint, p_auth jsonb, p_data jsonb, p_by text)
  returns jsonb language plpgsql security definer set search_path = public, pg_catalog as $$
declare v sgsmt_vault;
begin
  select * into v from sgsmt_vault where id = p_id for update;
  if not found or v.write_hash <> sgsmt_hash(p_token) then raise exception 'access denied'; end if;
  if v.rev <> p_expected then return jsonb_build_object('conflict', true, 'rev', v.rev); end if;
  insert into sgsmt_vault_history (vault_id, rev, auth, data, saved_by) values (v.id, v.rev, v.auth, v.data, v.updated_by);
  delete from sgsmt_vault_history where vault_id = v.id and saved_at < now() - interval '60 days'
    and rev < (select coalesce(max(rev), 0) - 50 from sgsmt_vault_history where vault_id = v.id);
  update sgsmt_vault set rev = v.rev + 1, auth = p_auth, data = p_data, updated_at = now(), updated_by = p_by where id = p_id;
  return jsonb_build_object('rev', v.rev + 1);
end $$;

revoke all on function public.sgsmt_hash(text) from public, anon, authenticated;
revoke all on function public.sgsmt_vault_create(text, text, jsonb, jsonb, text) from public;
revoke all on function public.sgsmt_vault_get(text, text, bigint) from public;
revoke all on function public.sgsmt_vault_put(text, text, bigint, jsonb, jsonb, text) from public;
grant execute on function public.sgsmt_vault_create(text, text, jsonb, jsonb, text) to anon, authenticated;
grant execute on function public.sgsmt_vault_get(text, text, bigint) to anon, authenticated;
grant execute on function public.sgsmt_vault_put(text, text, bigint, jsonb, jsonb, text) to anon, authenticated;
