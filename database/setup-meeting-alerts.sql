-- One-time setup for projects without church_push_devices. Run in Supabase SQL Editor.
begin;
-- Migration: Enable Supabase Realtime for notification-driven tables
-- Run this in your Supabase SQL Editor to enable live push notifications
-- for announcements and prayer_requests.
--
-- This is required for the mobile app's in-app bell notification system
-- to receive INSERT events in real time.

-- Enable replication on announcements
ALTER TABLE public.announcements REPLICA IDENTITY FULL;

-- Enable replication on prayer_requests
ALTER TABLE public.prayer_requests REPLICA IDENTITY FULL;

-- Add tables to the supabase_realtime publication
-- (safe to run even if already added — uses IF NOT EXISTS logic)
DO $$
BEGIN
  -- Add announcements if not already in publication
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'announcements'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.announcements;
  END IF;

  -- Add prayer_requests if not already in publication
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'prayer_requests'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.prayer_requests;
  END IF;
END $$;

-- Enable pg_net in Supabase. Requests are dispatched only after commit.
create extension if not exists pg_net;

create table public.church_push_devices (
  token text primary key check (token ~ '^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]+\]$' and length(token) < 256),
  session_id uuid not null references auth.sessions(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade
);
alter table public.church_push_devices enable row level security;
revoke all on public.church_push_devices from public, anon, authenticated;
create index church_push_org on public.church_push_devices(organization_id);
create index church_push_session on public.church_push_devices(session_id);

create function public.register_church_push(device_token text, org_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  sid uuid := (auth.jwt()->>'session_id')::uuid;
begin
  if not exists (
    select 1 from auth.sessions s join public.memberships m on m.user_id = s.user_id
    where s.id = sid and s.user_id = auth.uid() and m.organization_id = org_id and m.status = 'active'
  ) then
    raise exception 'Active membership required';
  end if;
  delete from public.church_push_devices where session_id = sid and token <> device_token;
  insert into public.church_push_devices(token, session_id, organization_id)
  values (device_token, sid, org_id)
  on conflict (token) do update set session_id = excluded.session_id, organization_id = excluded.organization_id;
end;
$$;
revoke all on function public.register_church_push(text, uuid) from public, anon;
grant execute on function public.register_church_push(text, uuid) to authenticated;


-- Apply after 20261222_church_push.sql. Reuse the existing triggers to avoid duplicate alerts.
create or replace function public.notify_church_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  announcement boolean := tg_table_name = 'announcements';
  post jsonb := to_jsonb(new);
  meeting boolean := announcement and coalesce(post->>'message', '') =
    ('Join in Faithly · Meeting code: ' || (post->>'id'));
  batch jsonb;
begin
  -- Match the prayer_requests SELECT policy. Never expose request text on lock screens.
  for batch in
    with recipients as (
      select distinct d.token
      from public.church_push_devices d
      join auth.sessions s on s.id = d.session_id
      join public.memberships m on m.user_id = s.user_id and m.organization_id = d.organization_id
      left join public.roles r on r.id = m.role_id
      where d.organization_id = new.organization_id and m.status = 'active'
        and (s.not_after is null or s.not_after > now())
        and (announcement or post->>'visibility' = 'CHURCH'
          or post->>'user_id' = s.user_id::text
          or (post->>'visibility' in ('PRIVATE','PRAYER_TEAM')
            and r.name in ('CHURCH_OWNER','ADMIN','OWNER','ADMINISTRATOR','PASTOR','PRAYER_TEAM')))
    ), numbered as (
      select token, (row_number() over (order by token) - 1) / 100 as bucket from recipients
    )
    select jsonb_agg(jsonb_build_object(
      'to', token, 'sound', 'default', 'channelId', 'church-updates',
      'title', case when meeting then 'Church meeting started' when announcement then 'New announcement' else 'New prayer request' end,
      'body', case when meeting then left(new.title, 100) || ' · Tap to join' when announcement then left(new.title, 120) else 'Open GraceConnect to view the request.' end
    ) || case when meeting then jsonb_build_object(
      'data', jsonb_build_object(
        'type', 'church-meeting', 'orgId', new.organization_id, 'announcementId', new.id
      )
    ) else '{}'::jsonb end) from numbered group by bucket
  loop
    perform net.http_post(url := 'https://exp.host/--/api/v2/push/send', body := batch);
  end loop;
  return new;
exception when others then
  raise warning 'Church notification queue failed (%)', sqlstate;
  return new;
end;
$$;
revoke all on function public.notify_church_insert() from public, anon, authenticated;

create trigger announcement_push after insert on public.announcements
for each row execute function public.notify_church_insert();
create trigger prayer_push after insert on public.prayer_requests
for each row execute function public.notify_church_insert();

commit;
