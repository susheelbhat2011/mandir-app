-- Shree Gauri Shankar Mandir Trust app – cloud sync storage (Supabase / PostgreSQL)
-- Run this in Supabase: Project → SQL Editor → New query → paste → Run. Safe to run again (it updates the functions and keeps the data).
-- Version 2 (Dec 2026): history keeps the last 30 saves + one copy per day for 30 days, so the free 500 MB plan does not fill up.
-- Version 3 (Dec 2026): limits (at most 3 vaults, 25 MB per save) and sgsmt_vault_check() for the app's Security check
--                       (RLS, keys, ownership and limits). Only a device with the vault's token can run the check.
-- Version 4 (Dec 2026): sgsmt_vault_versions() / sgsmt_vault_version() let the administrator see earlier versions in the app
--                       (Cloud Sync → Earlier versions) to download one or add back records that are missing. Read-only.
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
create table if not exists public.sgsmt_vault_history (   -- previous versions for recovery: last 30 saves + one per day for 30 days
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
  if (select count(*) from sgsmt_vault) >= 3 then raise exception 'vault limit reached (3)'; end if;
  if pg_column_size(p_data) + pg_column_size(p_auth) > 26214400 then raise exception 'data too large (over 25 MB)'; end if;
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

-- history clean-up: keep the last 30 saves, plus the last save of each day for 30 days
create or replace function public.sgsmt_prune(p_id text) returns void
  language sql security definer set search_path = public, pg_catalog as $$
  delete from sgsmt_vault_history h where h.vault_id = p_id
    and h.rev < (select coalesce(max(rev), 0) - 30 from sgsmt_vault_history where vault_id = p_id)
    and (h.saved_at < now() - interval '30 days'
         or exists (select 1 from sgsmt_vault_history h2 where h2.vault_id = h.vault_id and h2.rev > h.rev
                    and (h2.saved_at at time zone 'Asia/Kolkata')::date = (h.saved_at at time zone 'Asia/Kolkata')::date));
$$;

-- write with compare-and-swap: succeeds only if the cloud is still at p_expected
create or replace function public.sgsmt_vault_put(p_id text, p_token text, p_expected bigint, p_auth jsonb, p_data jsonb, p_by text)
  returns jsonb language plpgsql security definer set search_path = public, pg_catalog as $$
declare v sgsmt_vault;
begin
  select * into v from sgsmt_vault where id = p_id for update;
  if not found or v.write_hash <> sgsmt_hash(p_token) then raise exception 'access denied'; end if;
  if v.rev <> p_expected then return jsonb_build_object('conflict', true, 'rev', v.rev); end if;
  if pg_column_size(p_data) + pg_column_size(p_auth) > 26214400 then raise exception 'data too large (over 25 MB)'; end if;
  insert into sgsmt_vault_history (vault_id, rev, auth, data, saved_by) values (v.id, v.rev, v.auth, v.data, v.updated_by);
  perform sgsmt_prune(v.id);
  update sgsmt_vault set rev = v.rev + 1, auth = p_auth, data = p_data, updated_at = now(), updated_by = p_by where id = p_id;
  return jsonb_build_object('rev', v.rev + 1);
end $$;

-- security check for the app (Cloud Sync → Security check): RLS, keys, ownership and limits. Read-only.
create or replace function public.sgsmt_vault_check(p_id text, p_token text)
  returns jsonb language plpgsql stable security definer set search_path = public, pg_catalog as $$
declare v sgsmt_vault; claims jsonb;
begin
  select * into v from sgsmt_vault where id = p_id;
  if not found or v.write_hash <> sgsmt_hash(p_token) then raise exception 'access denied'; end if;
  begin claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb; exception when others then claims := null; end;
  return jsonb_build_object(
    'version', 3,
    'caller_role', coalesce(claims->>'role', current_user::text),
    'token_hashed', length(v.write_hash) = 64,
    'tables', (select coalesce(jsonb_agg(jsonb_build_object(
        'name', c.relname, 'rls', c.relrowsecurity, 'owner', pg_get_userbyid(c.relowner),
        'policies', (select count(*) from pg_policy p where p.polrelid = c.oid),
        'anon', exists (select 1 from unnest(array['SELECT','INSERT','UPDATE','DELETE']) pr where has_table_privilege('anon', c.oid, pr)),
        'authenticated', exists (select 1 from unnest(array['SELECT','INSERT','UPDATE','DELETE']) pr where has_table_privilege('authenticated', c.oid, pr))
      ) order by c.relname), '[]'::jsonb)
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname in ('sgsmt_vault', 'sgsmt_vault_history')),
    'other_tables_without_rls', (select coalesce(jsonb_agg(c.relname order by c.relname), '[]'::jsonb)
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity and c.relname not like 'sgsmt\_%'),
    'functions', (select coalesce(jsonb_agg(jsonb_build_object(
        'name', p.proname, 'owner', pg_get_userbyid(p.proowner), 'definer', p.prosecdef,
        'search_path', exists (select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) x where x like 'search_path=%'),
        'public_exec', exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE'),
        'anon_exec', has_function_privilege('anon', p.oid, 'EXECUTE')
      ) order by p.proname), '[]'::jsonb)
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname like 'sgsmt\_%'),
    'db_bytes', pg_database_size(current_database()),
    'vault_bytes', pg_column_size(v.data) + pg_column_size(v.auth),
    'history_rows', (select count(*) from sgsmt_vault_history h where h.vault_id = p_id),
    'history_bytes', (select coalesce(sum(pg_column_size(h.data) + pg_column_size(h.auth)), 0) from sgsmt_vault_history h where h.vault_id = p_id),
    'vaults', (select count(*) from sgsmt_vault),
    'max_vaults', 3, 'max_bytes', 26214400
  );
end $$;

-- earlier versions (read-only): the list, and one version. Only a device with the vault's token can read them.
create or replace function public.sgsmt_vault_versions(p_id text, p_token text)
  returns jsonb language plpgsql stable security definer set search_path = public, pg_catalog as $$
declare v sgsmt_vault;
begin
  select * into v from sgsmt_vault where id = p_id;
  if not found or v.write_hash <> sgsmt_hash(p_token) then raise exception 'access denied'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('rev', h.rev, 'until', h.saved_at, 'by', h.saved_by, 'bytes', pg_column_size(h.data)) order by h.rev desc)
    from sgsmt_vault_history h where h.vault_id = p_id), '[]'::jsonb);
end $$;
create or replace function public.sgsmt_vault_version(p_id text, p_token text, p_rev bigint)
  returns jsonb language plpgsql stable security definer set search_path = public, pg_catalog as $$
declare v sgsmt_vault; h sgsmt_vault_history;
begin
  select * into v from sgsmt_vault where id = p_id;
  if not found or v.write_hash <> sgsmt_hash(p_token) then raise exception 'access denied'; end if;
  select * into h from sgsmt_vault_history where vault_id = p_id and rev = p_rev order by id desc limit 1;
  if not found then raise exception 'version not found'; end if;
  return jsonb_build_object('rev', h.rev, 'until', h.saved_at, 'by', h.saved_by, 'auth', h.auth, 'data', h.data);
end $$;

revoke all on function public.sgsmt_hash(text) from public, anon, authenticated;
revoke all on function public.sgsmt_prune(text) from public, anon, authenticated;
revoke all on function public.sgsmt_vault_create(text, text, jsonb, jsonb, text) from public;
revoke all on function public.sgsmt_vault_get(text, text, bigint) from public;
revoke all on function public.sgsmt_vault_put(text, text, bigint, jsonb, jsonb, text) from public;
grant execute on function public.sgsmt_vault_create(text, text, jsonb, jsonb, text) to anon, authenticated;
grant execute on function public.sgsmt_vault_get(text, text, bigint) to anon, authenticated;
grant execute on function public.sgsmt_vault_put(text, text, bigint, jsonb, jsonb, text) to anon, authenticated;
revoke all on function public.sgsmt_vault_check(text, text) from public;
grant execute on function public.sgsmt_vault_check(text, text) to anon, authenticated;
revoke all on function public.sgsmt_vault_versions(text, text) from public;
revoke all on function public.sgsmt_vault_version(text, text, bigint) from public;
grant execute on function public.sgsmt_vault_versions(text, text) to anon, authenticated;
grant execute on function public.sgsmt_vault_version(text, text, bigint) to anon, authenticated;

-- one-time clean-up of history saved by version 1 of this script
select public.sgsmt_prune(id) from public.sgsmt_vault;
