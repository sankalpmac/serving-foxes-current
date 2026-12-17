create table if not exists public.lead_parser_results (
  lead_id uuid primary key,
  phone_e164 text, phone_type text, ch_status text, ch_number text,
  score numeric, route text, reason text,
  previous_assigned_to uuid,
  unassigned boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.lead_parser_results enable row level security;
grant select on public.lead_parser_results to authenticated;
create policy "Admins read parser results" on public.lead_parser_results for select to authenticated using (public.has_role(auth.uid(),'admin'));

create or replace function public.apply_lead_parser_result() returns trigger
language plpgsql security definer set search_path=public as $$
declare l record; ok boolean;
begin
  select id, assigned_to, follow_up_at, last_call_outcome into l from leads where id=new.lead_id;
  if not found then return new; end if;
  update leads set phone_type=coalesce(new.phone_type,phone_type), ch_status=new.ch_status,
    ch_number=coalesce(new.ch_number,ch_number), parser_score=new.score, parser_route=new.route
  where id=new.lead_id;
  ok := coalesce(new.phone_e164,'')<>'' and new.ch_status='Active';
  if not ok and l.assigned_to is not null and l.follow_up_at is null
     and coalesce(lower(l.last_call_outcome),'') not in ('callback','interested','busy') then
    new.previous_assigned_to := l.assigned_to;
    new.unassigned := true;
    update leads set assigned_to=null where id=new.lead_id;
  end if;
  return new;
end $$;
revoke execute on function public.apply_lead_parser_result() from public, anon, authenticated;
create trigger lead_parser_results_apply before insert on public.lead_parser_results
for each row execute function public.apply_lead_parser_result();