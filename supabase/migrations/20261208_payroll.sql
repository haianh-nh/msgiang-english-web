-- Payroll: rates, bank details, substitutions, reimbursements, adjustments, closed payrolls.
-- Additive only.
create table if not exists public.official_staff_pay_rates (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.official_teachers(id) on delete cascade,
  pay_type text not null check (pay_type in ('fixed','hourly')),
  base_salary bigint not null default 0 check (base_salary >= 0),
  hourly_rate bigint not null check (hourly_rate >= 0),
  effective_month text not null check (effective_month ~ '^\d{4}-\d{2}$'),
  created_by uuid references public.official_users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (teacher_id, effective_month)
);
create table if not exists public.official_staff_bank (
  teacher_id uuid primary key references public.official_teachers(id) on delete cascade,
  bank_name text, account_number text, account_name text, qr_path text,
  updated_by uuid references public.official_users(id) on delete set null,
  updated_at timestamptz not null default now()
);
create table if not exists public.official_session_substitutions (
  id uuid primary key default gen_random_uuid(),
  session_key text not null,
  role text not null check (role in ('teacher','ta')),
  class_id uuid references public.official_classes(id) on delete cascade,
  session_date date not null,
  original_teacher_id uuid references public.official_teachers(id) on delete set null,
  substitute_teacher_id uuid not null references public.official_teachers(id) on delete cascade,
  created_by uuid references public.official_users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (session_key, role)
);
create index if not exists official_session_substitutions_date_idx on public.official_session_substitutions (session_date);
create table if not exists public.official_reimbursements (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.official_teachers(id) on delete cascade,
  amount bigint not null check (amount > 0),
  purpose text not null,
  purchase_date date,
  receipt_path text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reject_reason text,
  payroll_month text,
  decided_by uuid references public.official_users(id) on delete set null,
  decided_at timestamptz,
  created_by uuid references public.official_users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.official_payroll_adjustments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.official_teachers(id) on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  amount bigint not null,
  note text not null,
  created_by uuid references public.official_users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.official_payrolls (
  teacher_id uuid not null references public.official_teachers(id) on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  status text not null check (status in ('closed','paid')),
  total bigint not null,
  snapshot jsonb not null,
  closed_by uuid references public.official_users(id) on delete set null,
  closed_at timestamptz not null default now(),
  paid_by uuid references public.official_users(id) on delete set null,
  paid_at timestamptz,
  primary key (teacher_id, month)
);
alter table public.official_session_cancellations add column if not exists absence_type text check (absence_type in ('teacher','center'));
alter table public.official_attendance_sessions add column if not exists first_saved_at timestamptz;
alter table public.official_attendance_sessions add column if not exists first_saved_by uuid;
update public.official_attendance_sessions set first_saved_at = created_at where saved and first_saved_at is null;
insert into storage.buckets (id, name, public) values ('official-staff-files', 'official-staff-files', false) on conflict (id) do nothing;
insert into public.official_settings (key, value) values ('late_attendance_penalty', '0'), ('late_penalty_from', '2026-12-08') on conflict (key) do nothing;
-- Server-only access, like every other official_* table (RLS on, no policies).
alter table public.official_staff_pay_rates enable row level security;
alter table public.official_staff_bank enable row level security;
alter table public.official_session_substitutions enable row level security;
alter table public.official_reimbursements enable row level security;
alter table public.official_payroll_adjustments enable row level security;
alter table public.official_payrolls enable row level security;
-- first_saved_at is set once, on the first save, and never moves (covers the RPC and the fallback path).
create or replace function public.official_keep_first_saved_at() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and old.first_saved_at is not null then
    new.first_saved_at := old.first_saved_at;
    new.first_saved_by := old.first_saved_by;
  elsif new.saved and new.first_saved_at is null then
    new.first_saved_at := now();
    new.first_saved_by := new.updated_by;
  end if;
  return new;
end $$;
drop trigger if exists official_attendance_first_saved on public.official_attendance_sessions;
create trigger official_attendance_first_saved before insert or update on public.official_attendance_sessions
for each row execute function public.official_keep_first_saved_at();
