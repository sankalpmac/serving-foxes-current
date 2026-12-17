create table public.company_holidays (
  id uuid primary key default gen_random_uuid(),
  holiday_date date not null,
  name text not null,
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create table public.member_leaves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  leave_type text not null default 'Annual leave',
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint member_leaves_dates check (end_date >= start_date)
);
create index member_leaves_user_idx on public.member_leaves (user_id, start_date desc);
create index company_holidays_date_idx on public.company_holidays (holiday_date);
alter table public.company_holidays enable row level security;
alter table public.member_leaves enable row level security;
grant select, insert, update, delete on public.company_holidays, public.member_leaves to authenticated;
create policy "Admin and HR manage holidays" on public.company_holidays for all to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')) or (select public.has_role((select auth.uid()), 'hr_consultant')))
  with check ((select public.has_role((select auth.uid()), 'admin')) or (select public.has_role((select auth.uid()), 'hr_consultant')));
create policy "Admin and HR manage leaves" on public.member_leaves for all to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')) or (select public.has_role((select auth.uid()), 'hr_consultant')))
  with check ((select public.has_role((select auth.uid()), 'admin')) or (select public.has_role((select auth.uid()), 'hr_consultant')));