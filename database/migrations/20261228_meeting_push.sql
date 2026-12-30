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
