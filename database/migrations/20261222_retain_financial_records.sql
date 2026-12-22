-- Retain financial history, including when a parent organization is deleted.
create or replace function public.prevent_financial_record_deletion()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Financial records cannot be deleted' using errcode = '23514';
end;
$$;

create trigger retain_offering_records before delete on public.offering_collections
for each row execute function public.prevent_financial_record_deletion();
create trigger retain_debit_records before delete on public.debit_expenses
for each row execute function public.prevent_financial_record_deletion();
create trigger prevent_offering_reset before truncate on public.offering_collections
for each statement execute function public.prevent_financial_record_deletion();
create trigger prevent_debit_reset before truncate on public.debit_expenses
for each statement execute function public.prevent_financial_record_deletion();
