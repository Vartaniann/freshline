-- FreshLine schema
-- Run this once in your Supabase project's SQL editor (Project > SQL Editor > New query).

create extension if not exists pgcrypto;

-- ---------- tables ----------
create table if not exists shops (
  id text primary key,
  name text not null,
  location text not null,
  avg_minutes int not null default 20,
  chairs int not null default 1,
  next_number int not null default 1
);

create table if not exists tickets (
  id uuid primary key default gen_random_uuid(),
  shop_id text not null references shops(id) on delete cascade,
  number int not null,
  name text not null default 'Guest',
  status text not null default 'waiting' check (status in ('waiting', 'called', 'done')),
  chair int,
  created_at timestamptz not null default now()
);

create index if not exists tickets_shop_status_idx on tickets (shop_id, status);

-- ---------- join_queue: atomically assigns the next ticket number ----------
create or replace function join_queue(p_shop_id text, p_name text)
returns tickets
language plpgsql
as $$
declare
  v_number int;
  v_ticket tickets;
begin
  -- lock the shop row so two customers joining at the same instant
  -- can't be handed the same ticket number
  update shops
    set next_number = next_number + 1
    where id = p_shop_id
    returning next_number - 1 into v_number;

  if v_number is null then
    raise exception 'Unknown shop_id: %', p_shop_id;
  end if;

  insert into tickets (shop_id, number, name, status)
    values (p_shop_id, v_number, coalesce(nullif(trim(p_name), ''), 'Guest'), 'waiting')
    returning * into v_ticket;

  return v_ticket;
end;
$$;

-- ---------- call_next: assigns the earliest waiting ticket to an open chair ----------
create or replace function call_next(p_shop_id text)
returns tickets
language plpgsql
as $$
declare
  v_chairs int;
  v_taken int[];
  v_open_chair int;
  v_ticket tickets;
begin
  select chairs into v_chairs from shops where id = p_shop_id;
  if v_chairs is null then
    raise exception 'Unknown shop_id: %', p_shop_id;
  end if;

  select coalesce(array_agg(chair), '{}') into v_taken
    from tickets where shop_id = p_shop_id and status = 'called';

  v_open_chair := null;
  for i in 1..v_chairs loop
    if not (i = any(v_taken)) then
      v_open_chair := i;
      exit;
    end if;
  end loop;

  if v_open_chair is null then
    return null; -- no chair free
  end if;

  select * into v_ticket
    from tickets
    where shop_id = p_shop_id and status = 'waiting'
    order by number asc
    limit 1
    for update skip locked;

  if v_ticket.id is null then
    return null; -- nobody waiting
  end if;

  update tickets
    set status = 'called', chair = v_open_chair
    where id = v_ticket.id
    returning * into v_ticket;

  return v_ticket;
end;
$$;

-- ---------- row-level security ----------
-- These policies are permissive (anyone with the anon key can read/write),
-- which matches the prototype's "no login required" behavior. Before real
-- launch, restrict staff-only actions (call_next, marking done, removing
-- tickets, editing shops) behind Supabase Auth + a `staff` table.
alter table shops enable row level security;
alter table tickets enable row level security;

create policy "public can read shops" on shops for select using (true);
create policy "public can read tickets" on tickets for select using (true);
create policy "public can insert tickets" on tickets for insert with check (true);
create policy "public can update tickets" on tickets for update using (true);
create policy "public can delete tickets" on tickets for delete using (true);

grant execute on function join_queue(text, text) to anon, authenticated;
grant execute on function call_next(text) to anon, authenticated;

-- ---------- realtime ----------
alter publication supabase_realtime add table tickets;

-- ---------- demo seed data ----------
insert into shops (id, name, location, avg_minutes, chairs) values
  ('fade-club', 'The Fade Club', 'Downtown', 18, 3),
  ('blade-and-bone', 'Blade & Bone', 'Eastside', 22, 2),
  ('clipper-house', 'Clipper House', 'Northside', 15, 4)
on conflict (id) do nothing;
