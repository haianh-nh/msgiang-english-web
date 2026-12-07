-- Schedule versions: a class schedule change can apply from a date, keeping the old schedule
-- (week view, attendance, tuition) for the days before. NULL = since the class started.
alter table public.official_class_schedules add column if not exists effective_from date;
create index if not exists official_class_schedules_class_effective_idx
  on public.official_class_schedules (class_id, effective_from);
