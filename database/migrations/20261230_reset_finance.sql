-- Run once in Supabase SQL Editor. Installing this function deletes no records.
begin;
create or replace function public.church_finance_reset(
  church_id uuid, expected jsonb default null, confirmation text default null
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  claims jsonb := auth.jwt();
  snapshot jsonb;
  credits bigint;
  debits bigint;
begin
  if actor is null or not exists (
    select 1 from public.organizations o
    join public.memberships m on m.organization_id = o.id and m.user_id = actor
    where o.id = church_id and o.owner_id = actor and m.status = 'active'
  ) then
    raise exception 'OWNER_REQUIRED' using errcode = '42501';
  end if;

  if expected is not null then
    if confirmation is distinct from 'DELETE' or not exists (
      select 1 from auth.sessions s where s.id = (claims->>'session_id')::uuid
        and s.user_id = actor and (s.not_after is null or s.not_after > now())
    ) or not exists (
      select 1 from jsonb_array_elements(claims->'amr') as method
      where method->>'method' = 'password'
        and (method->>'timestamp')::bigint between extract(epoch from now()) - 300
                                              and extract(epoch from now()) + 30
    ) then
      raise exception 'CONFIRMATION_REQUIRED' using errcode = '42501';
    end if;

    -- Serialize resets and new entries through the church foreign key.
    perform 1 from public.organizations o join public.memberships m on m.organization_id = o.id
      where o.id = church_id and o.owner_id = actor and m.user_id = actor and m.status = 'active'
      for update of o,m;
    if not found then raise exception 'OWNER_REQUIRED' using errcode = '42501'; end if;
    perform 1 from public.offering_collections where organization_id = church_id for update;
    perform 1 from public.debit_expenses where organization_id = church_id for update;
  end if;

  select jsonb_build_object(
    'church', church_id, 'credits', c.n, 'debits', d.n,
    'inflow', c.total::text, 'outflow', d.total::text,
    'lastCredit', c.latest, 'lastDebit', d.latest
  ) into snapshot from
    (select count(*) n, coalesce(sum(total_amount),0) total, max(updated_at) latest
       from public.offering_collections where organization_id = church_id) c
    cross join
    (select count(*) n, coalesce(sum(amount),0) total, max(updated_at) latest
       from public.debit_expenses where organization_id = church_id) d;

  if expected is null then return snapshot; end if;
  if snapshot <> expected then raise exception 'FINANCE_CHANGED'; end if;

  delete from public.offering_collections where organization_id = church_id;
  get diagnostics credits = row_count;
  delete from public.debit_expenses where organization_id = church_id;
  get diagnostics debits = row_count;
  if credits <> (snapshot->>'credits')::bigint or debits <> (snapshot->>'debits')::bigint then
    raise exception 'FINANCE_CHANGED';
  end if;

  insert into public.audit_logs(organization_id,user_id,action,entity_type,metadata)
  values (church_id,actor,'finance.reset','organization',jsonb_build_object('credits',credits,'debits',debits));
  return snapshot;
end;
$$;
revoke all on function public.church_finance_reset(uuid,jsonb,text) from public, anon;
grant execute on function public.church_finance_reset(uuid,jsonb,text) to authenticated;
commit;
