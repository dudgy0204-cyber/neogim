-- ============================================================================
--  Neogim (넘김) — Shift handover receipts
--  Amplify Gen 3 backend migration · PostgreSQL 17 · Better Auth · Data API
-- ============================================================================
--
--  HOW TO APPLY
--    1. aws amplifygen3 local init --type fullstack
--    2. aws amplifygen3 local migration create --description "neogim schema"
--    3. paste the SQL below into the new migrations/<timestamp>_neogim_schema.sql
--       (this repo ships it as migrations/20261227101542_neogim_schema.sql, byte-identical)
--    4. aws amplifygen3 deploy            (preview)  /  --env production
--
--  REQUEST MODEL (Amplify Gen 3)
--    • Publishable key only           -> role `anon`            (public, RLS applies)
--    • Publishable key + user JWT     -> role `authenticated`   (auth.uid() = user id, text)
--    • SigV4 (server code only)       -> role `service_role`    (bypasses RLS)
--    Every new table has RLS ON and NO grants. Each table below ships its grants
--    and policies in this same migration (see "Secure your data" in the Amplify docs).
--
--  SECURITY MODEL
--    1. Team isolation — a signed-in user sees only rows that belong to a team they
--       are a member of (private.team_ids()).
--    2. Demo rows — handovers flagged is_demo = true (and their items / receipts) are
--       readable by anon for public previews. anon can never write anything.
--    3. Close guard — a shift can close only when every item with is_critical = true
--       has an acknowledgement. Enforced twice: in the web app (src/lib/guard.ts) and
--       here by the BEFORE UPDATE trigger private.guard_close_shift(). Bypassing the
--       UI does not bypass the guard.
--    4. Signatures are locked — once acknowledged_at is set, the three ack fields
--       cannot be changed (trigger private.guard_item_ack()). Receipts are append-only
--       (no UPDATE/DELETE grant or policy exists on public.receipts).
--    5. Closed handovers are frozen — header, status, timestamps and is_demo cannot change
--       after close (trigger private.guard_close_shift()), item INSERT/UPDATE/DELETE policies
--       require the parent handover to still be open, a closed handover cannot be deleted
--       (would cascade its receipt), and a closed handover cannot be reopened.
--    6. The close guard cannot be side-stepped — an unsigned critical item cannot be deleted
--       (items_delete_team) or downgraded to non-critical (guard_item_ack()), and a team member
--       cannot flip is_demo to true to expose a real handover to anon (handovers_update_team).
--    7. Join codes resist guessing — 6 characters from a 31-symbol alphabet (31^6 ≈ 8.9e8) and
--       at most 10 failed join_team() attempts per user per hour (private.join_attempts).
--
--  HONEST LIMIT: these rules stop edits made through the API as `anon` / `authenticated`.
--  The database owner (service_role / superuser, e.g. a SQL console) can still rewrite rows and
--  hashes. Receipts are therefore tamper-EVIDENT (a changed row breaks the recomputed hash), not
--  tamper-proof or externally notarised.
--
--  TYPES
--    • auth.uid() returns text. Owner / user columns are text to match it.
--    • Timestamps are timestamptz (stored UTC). Dates are date (YYYY-MM-DD).
-- ============================================================================

create schema if not exists private;

-- ----------------------------------------------------------------------------
--  1. Tables
-- ----------------------------------------------------------------------------

create table public.teams (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 80),
  join_code  text not null unique check (join_code ~ '^[A-Z0-9]{6}$'),
  created_by text not null default auth.uid(),
  created_at timestamptz not null default now()
);

comment on table public.teams is
  'A shift team. Created only through public.create_team(); joined through public.join_team().';

create table public.team_members (
  team_id      uuid not null references public.teams (id) on delete cascade,
  user_id      text not null default auth.uid(),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 60),
  role         text not null default 'member' check (role in ('lead', 'member')),
  joined_at    timestamptz not null default now(),
  primary key (team_id, user_id)
);

create index team_members_user_idx on public.team_members (user_id);

-- Failed join_team() attempts per user (rate limit for the 6-character join code). Never exposed
-- through the Data API: it lives in the private schema and has no grants.
create table private.join_attempts (
  user_id      text not null,
  attempted_at timestamptz not null default now()
);

create index join_attempts_user_idx on private.join_attempts (user_id, attempted_at desc);
revoke all on private.join_attempts from public;

comment on table public.team_members is
  'Membership join table. Writes happen only inside security definer functions create_team() / join_team().';

create table public.shift_handovers (
  id             uuid primary key default gen_random_uuid(),
  team_id        uuid not null references public.teams (id) on delete cascade,
  site_name      text not null check (char_length(btrim(site_name)) between 1 and 120),
  team_name      text not null check (char_length(btrim(team_name)) between 1 and 120),
  shift_date     date not null,
  outgoing_shift text not null check (char_length(btrim(outgoing_shift)) between 1 and 40),
  incoming_shift text not null check (char_length(btrim(incoming_shift)) between 1 and 40),
  outgoing_lead  text not null check (char_length(btrim(outgoing_lead)) between 1 and 60),
  incoming_lead  text not null default '' check (char_length(incoming_lead) <= 60),
  status         text not null default 'open' check (status in ('open', 'closed')),
  created_by     text not null default auth.uid(),
  created_at     timestamptz not null default now(),
  closed_at      timestamptz,
  closed_by      text,
  is_demo        boolean not null default false,
  constraint closed_has_timestamp check ((status = 'closed') = (closed_at is not null))
);

create index shift_handovers_team_idx
  on public.shift_handovers (team_id, shift_date desc, created_at desc);
create index shift_handovers_demo_idx on public.shift_handovers (is_demo) where is_demo;

comment on column public.shift_handovers.is_demo is
  'Fictional preview row that anonymous visitors may read. Never set true on real team data.';

create table public.handover_items (
  id                   bigint generated always as identity primary key,
  handover_id          uuid not null references public.shift_handovers (id) on delete cascade,
  position             int not null default 0 check (position >= 0),
  category             text not null check (category in ('security', 'facility', 'guest', 'handover')),
  is_critical          boolean not null default false,
  title                text not null check (char_length(btrim(title)) between 1 and 160),
  detail               text not null default '' check (char_length(detail) <= 2000),
  location             text not null default '' check (char_length(location) <= 120),
  acknowledged_at      timestamptz,
  acknowledged_by      text,
  acknowledged_by_user text,
  ack_signature        text check (ack_signature ~ '^[0-9a-f]{64}$'),
  created_at           timestamptz not null default now(),
  constraint ack_fields_together check (
    (acknowledged_at is null and acknowledged_by is null and acknowledged_by_user is null and ack_signature is null)
    or (acknowledged_at is not null and acknowledged_by is not null and ack_signature is not null)
  )
);

create index handover_items_handover_idx on public.handover_items (handover_id, position);

comment on column public.handover_items.ack_signature is
  'SHA-256 hex over the canonical acknowledgement string (neogim-ack-v1, see src/lib/receipt.ts).';
comment on column public.handover_items.acknowledged_by is
  'Display name typed by the signer; acknowledged_by_user is the authenticated auth.uid().';

create table public.receipts (
  id             uuid primary key default gen_random_uuid(),
  handover_id    uuid not null unique references public.shift_handovers (id) on delete cascade,
  receipt_number text not null unique check (receipt_number ~ '^NG-[0-9]{8}-[0-9A-F]{6}$'),
  issued_at      timestamptz not null default now(),
  issued_by      text not null check (char_length(btrim(issued_by)) between 1 and 60),
  issued_by_user text not null default auth.uid(),
  root_hash      text not null check (root_hash ~ '^[0-9a-f]{64}$'),
  item_count     int not null check (item_count >= 0),
  critical_count int not null check (critical_count >= 0),
  signed_count   int not null check (signed_count >= 0),
  chain          jsonb not null check (jsonb_typeof(chain) = 'array'),
  created_at     timestamptz not null default now()
);

create index receipts_issued_idx on public.receipts (issued_at desc);

comment on table public.receipts is
  'Append-only receipt ledger. One receipt per closed handover. No UPDATE or DELETE access is granted.';

-- ----------------------------------------------------------------------------
--  2. Helper functions (security definer)
-- ----------------------------------------------------------------------------

-- Teams the caller belongs to. Security definer avoids RLS recursion on team_members.
create function private.team_ids() returns setof uuid
  language sql
  stable
  security definer
  set search_path = ''
as $$
  select tm.team_id
  from public.team_members tm
  where tm.user_id = (select auth.uid())
$$;

revoke all on function private.team_ids() from public;
grant usage on schema private to authenticated;
grant execute on function private.team_ids() to authenticated;

-- Create a team and its first (lead) member atomically. Called by the app via
-- backend.rpc('create_team', { p_name, p_display_name }).
create function public.create_team(p_name text, p_display_name text) returns public.teams
  language plpgsql
  volatile
  security definer
  set search_path = ''
as $$
declare
  v_uid  text := (select auth.uid());
  v_team public.teams;
  v_code text;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 80 then
    raise exception 'team name must be 1-80 characters' using errcode = '22023';
  end if;
  if p_display_name is null or char_length(btrim(p_display_name)) not between 1 and 60 then
    raise exception 'display name must be 1-60 characters' using errcode = '22023';
  end if;

  loop
    -- 6 characters from a 31-symbol alphabet (no 0/O/1/I/L): 31^6 ≈ 8.9e8 possible codes.
    select string_agg(
      substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789',
             (get_byte(decode(md5(random()::text || clock_timestamp()::text), 'hex'), g) % 31) + 1, 1),
      '' order by g)
    into v_code
    from generate_series(0, 5) g;
    exit when not exists (select 1 from public.teams t where t.join_code = v_code);
  end loop;

  insert into public.teams (name, join_code, created_by)
  values (btrim(p_name), v_code, v_uid)
  returning * into v_team;

  insert into public.team_members (team_id, user_id, display_name, role)
  values (v_team.id, v_uid, btrim(p_display_name), 'lead');

  return v_team;
end;
$$;

revoke all on function public.create_team(text, text) from public;
grant execute on function public.create_team(text, text) to authenticated;

-- Join an existing team with its 6-character code.
-- Called by the app via backend.rpc('join_team', { p_code, p_display_name }).
--
-- Returns ONE team row on success and ZERO rows when the code is unknown (the client shows
-- "The team was not found."). It does not raise on an unknown code, because a raised exception
-- would roll back the failed-attempt insert below. After 10 failed attempts in an hour the call
-- is rejected with JOIN_RATE_LIMITED until older attempts age out.
create function public.join_team(p_code text, p_display_name text) returns setof public.teams
  language plpgsql
  volatile
  security definer
  set search_path = ''
as $$
declare
  v_uid    text := (select auth.uid());
  v_team   public.teams;
  v_code   text := upper(btrim(coalesce(p_code, '')));
  v_failed int;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_display_name is null or char_length(btrim(p_display_name)) not between 1 and 60 then
    raise exception 'display name must be 1-60 characters' using errcode = '22023';
  end if;

  select count(*) into v_failed
  from private.join_attempts a
  where a.user_id = v_uid
    and a.attempted_at > now() - interval '1 hour';

  if v_failed >= 10 then
    raise exception 'JOIN_RATE_LIMITED: too many failed join code attempts; try again in an hour'
      using errcode = 'P0001';
  end if;

  if v_code !~ '^[A-Z0-9]{6}$' then
    insert into private.join_attempts (user_id) values (v_uid);
    return;
  end if;

  select * into v_team
  from public.teams t
  where t.join_code = v_code;

  if not found then
    insert into private.join_attempts (user_id) values (v_uid);
    return;
  end if;

  insert into public.team_members (team_id, user_id, display_name, role)
  values (v_team.id, v_uid, btrim(p_display_name), 'member')
  on conflict (team_id, user_id) do update set display_name = excluded.display_name;

  delete from private.join_attempts a where a.user_id = v_uid;

  return next v_team;
  return;
end;
$$;

revoke all on function public.join_team(text, text) from public;
grant execute on function public.join_team(text, text) to authenticated;

-- ----------------------------------------------------------------------------
--  3. Triggers — the close guard and signature immutability
-- ----------------------------------------------------------------------------

-- Close guard: reject closing while any critical item is unacknowledged.
-- Also stamps closed_at and freezes a closed handover (header, status, timestamps, is_demo).
create function private.guard_close_shift() returns trigger
  language plpgsql
  security definer
  set search_path = ''
as $$
begin
  if new.status = 'closed' and old.status <> 'closed' then
    if exists (
      select 1
      from public.handover_items i
      where i.handover_id = new.id
        and i.is_critical
        and i.acknowledged_at is null
    ) then
      raise exception 'CLOSE_BLOCKED: every critical item needs an acknowledgement before the shift can close'
        using errcode = 'P0001';
    end if;
    new.closed_at := coalesce(new.closed_at, now());
  end if;

  if old.status = 'closed' and new.status <> 'closed' then
    raise exception 'A closed handover cannot be reopened' using errcode = 'P0001';
  end if;

  -- A closed handover is receipt evidence: every column that feeds the receipt root hash is frozen.
  if old.status = 'closed' then
    if new.status          is distinct from old.status
       or new.team_id      is distinct from old.team_id
       or new.site_name    is distinct from old.site_name
       or new.team_name    is distinct from old.team_name
       or new.shift_date   is distinct from old.shift_date
       or new.outgoing_shift is distinct from old.outgoing_shift
       or new.incoming_shift is distinct from old.incoming_shift
       or new.outgoing_lead  is distinct from old.outgoing_lead
       or new.incoming_lead  is distinct from old.incoming_lead
       or new.created_by   is distinct from old.created_by
       or new.created_at   is distinct from old.created_at
       or new.closed_at    is distinct from old.closed_at
       or new.closed_by    is distinct from old.closed_by
       or new.is_demo      is distinct from old.is_demo
    then
      raise exception 'CLOSED_FROZEN: a closed handover and its receipt evidence cannot be edited'
        using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.guard_close_shift() from public;

create trigger handover_close_guard
  before update on public.shift_handovers
  for each row
  execute function private.guard_close_shift();

-- Signature lock: once an acknowledgement is recorded it cannot be edited, an item cannot be
-- moved to another handover, a critical item cannot be downgraded to non-critical (that would
-- side-step the close guard), and closed handovers cannot be modified.
create function private.guard_item_ack() returns trigger
  language plpgsql
  security definer
  set search_path = ''
as $$
begin
  if old.acknowledged_at is not null and (
    new.acknowledged_at      is distinct from old.acknowledged_at
    or new.acknowledged_by   is distinct from old.acknowledged_by
    or new.acknowledged_by_user is distinct from old.acknowledged_by_user
    or new.ack_signature     is distinct from old.ack_signature
  ) then
    raise exception 'An acknowledged item cannot be changed' using errcode = 'P0001';
  end if;

  if new.handover_id is distinct from old.handover_id then
    raise exception 'An item cannot be moved to another handover' using errcode = 'P0001';
  end if;

  if old.is_critical and not new.is_critical then
    raise exception 'CRITICAL_LOCKED: a critical item cannot be made non-critical' using errcode = 'P0001';
  end if;

  if (select h.status from public.shift_handovers h where h.id = new.handover_id) = 'closed' then
    raise exception 'This handover is closed; its checklist is locked' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

revoke all on function private.guard_item_ack() from public;

create trigger handover_item_ack_guard
  before update on public.handover_items
  for each row
  execute function private.guard_item_ack();

-- A receipt can only be appended after its handover is closed.
create function private.guard_receipt() returns trigger
  language plpgsql
  security definer
  set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.shift_handovers h
    where h.id = new.handover_id and h.status = 'closed'
  ) then
    raise exception 'RECEIPT_BEFORE_CLOSE: close the handover first' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function private.guard_receipt() from public;

create trigger receipt_after_close_guard
  before insert on public.receipts
  for each row
  execute function private.guard_receipt();

-- ----------------------------------------------------------------------------
--  4. Row-level security
-- ----------------------------------------------------------------------------

-- 4.1 teams --------------------------------------------------------------
alter table public.teams enable row level security;

create policy teams_select_member on public.teams
  for select to authenticated
  using (id in (select private.team_ids()));

-- No INSERT / UPDATE / DELETE grants: use create_team() / join_team().
grant select on public.teams to authenticated;

-- 4.2 team_members -------------------------------------------------------
alter table public.team_members enable row level security;

create policy team_members_select_team on public.team_members
  for select to authenticated
  using (team_id in (select private.team_ids()));

-- Writes happen only inside create_team() and join_team() (security definer).
grant select on public.team_members to authenticated;

-- 4.3 shift_handovers ----------------------------------------------------
alter table public.shift_handovers enable row level security;

create policy handovers_select_team on public.shift_handovers
  for select to authenticated
  using (team_id in (select private.team_ids()));

create policy handovers_select_demo on public.shift_handovers
  for select to anon
  using (is_demo);

create policy handovers_insert_team on public.shift_handovers
  for insert to authenticated
  with check (
    team_id in (select private.team_ids())
    and created_by = (select auth.uid())
    and is_demo = false
  );

create policy handovers_update_team on public.shift_handovers
  for update to authenticated
  using (team_id in (select private.team_ids()) and is_demo = false)
  with check (team_id in (select private.team_ids()) and is_demo = false);
-- is_demo = false in WITH CHECK: a team member cannot flip a real handover to is_demo = true,
-- which would make it readable by anon. (The close/reopen/freeze rules live in guard_close_shift.)

-- Only the creator can delete a handover, and only while it is still open — deleting a closed
-- handover would cascade away its receipt evidence.
create policy handovers_delete_creator on public.shift_handovers
  for delete to authenticated
  using (created_by = (select auth.uid()) and team_id in (select private.team_ids()) and status = 'open');

grant select on public.shift_handovers to anon;
grant select, insert, update, delete on public.shift_handovers to authenticated;

-- 4.4 handover_items -----------------------------------------------------
alter table public.handover_items enable row level security;

create policy items_select_team on public.handover_items
  for select to authenticated
  using (
    exists (
      select 1 from public.shift_handovers h
      where h.id = handover_id and h.team_id in (select private.team_ids())
    )
  );

create policy items_select_demo on public.handover_items
  for select to anon
  using (
    exists (
      select 1 from public.shift_handovers h
      where h.id = handover_id and h.is_demo
    )
  );

create policy items_insert_team on public.handover_items
  for insert to authenticated
  with check (
    acknowledged_at is null
    and exists (
      select 1 from public.shift_handovers h
      where h.id = handover_id
        and h.team_id in (select private.team_ids())
        and h.status = 'open'
    )
  );

-- Any team member may acknowledge items of their team's open handovers.
-- The signer id must be the caller's own auth.uid(); the app's close guard and
-- trigger prevent closing while a critical item is unsigned.
create policy items_update_team on public.handover_items
  for update to authenticated
  using (
    exists (
      select 1 from public.shift_handovers h
      where h.id = handover_id
        and h.team_id in (select private.team_ids())
        and h.status = 'open'
    )
  )
  with check (
    exists (
      select 1 from public.shift_handovers h
      where h.id = handover_id
        and h.team_id in (select private.team_ids())
        and h.status = 'open'
    )
    and (acknowledged_at is null or acknowledged_by_user = (select auth.uid()))
  );

create policy items_delete_team on public.handover_items
  for delete to authenticated
  using (
    exists (
      select 1 from public.shift_handovers h
      where h.id = handover_id
        and h.team_id in (select private.team_ids())
        and h.status = 'open'
    )
    and not (is_critical and acknowledged_at is null)
  );
-- An unsigned critical item cannot be deleted: otherwise a team member could delete the pending
-- critical item and then close the shift, side-stepping the close guard.

grant select on public.handover_items to anon;
grant select, insert, update, delete on public.handover_items to authenticated;
grant usage, select on sequence public.handover_items_id_seq to authenticated;

-- 4.5 receipts -----------------------------------------------------------
alter table public.receipts enable row level security;

create policy receipts_select_team on public.receipts
  for select to authenticated
  using (
    exists (
      select 1 from public.shift_handovers h
      where h.id = handover_id and h.team_id in (select private.team_ids())
    )
  );

create policy receipts_select_demo on public.receipts
  for select to anon
  using (
    exists (
      select 1 from public.shift_handovers h
      where h.id = handover_id and h.is_demo
    )
  );

create policy receipts_insert_team on public.receipts
  for insert to authenticated
  with check (
    issued_by_user = (select auth.uid())
    and exists (
      select 1 from public.shift_handovers h
      where h.id = handover_id and h.team_id in (select private.team_ids())
    )
  );

-- Append-only: deliberately no UPDATE or DELETE grant/policy on public.receipts.
grant select on public.receipts to anon;
grant select on public.receipts to authenticated;
grant insert on public.receipts to authenticated;

-- ----------------------------------------------------------------------------
--  5. Verification queries (run after `aws amplifygen3 deploy`)
-- ----------------------------------------------------------------------------
--
--   -- 1) RLS is on for every table (all should be true)
--   select tablename, rowsecurity from pg_tables
--   where schemaname = 'public'
--     and tablename in ('teams','team_members','shift_handovers','handover_items','receipts');
--
--   -- 2) Close guard fires even for a privileged caller
--   update public.shift_handovers set status = 'closed'
--   where id = '<handover id with an unsigned critical item>';   -- ERROR CLOSE_BLOCKED
--
--   -- 3) anon sees only is_demo rows
--   curl -s "$AMPLIFY_BACKEND_URL/rest/shift_handovers?select=id,is_demo&limit=5" \
--        -H "apikey: $AMPLIFY_BACKEND_PUBLISHABLE_KEY"
--
--   -- 4) Lint functions (expects no function_search_path_mutable warnings)
--   aws amplifygen3 db lint --schema public,private --env production
-- ----------------------------------------------------------------------------
