-- Separate hourly rates for 1-1 and tutoring lessons (NULL = same as the regular-class rate),
-- and an explicit "1-1 class" flag instead of guessing from the class name.
alter table official_staff_pay_rates
  add column if not exists one_on_one_rate integer check (one_on_one_rate is null or one_on_one_rate >= 0),
  add column if not exists tutoring_rate integer check (tutoring_rate is null or tutoring_rate >= 0);

alter table official_classes
  add column if not exists is_one_on_one boolean not null default false;

-- Classes already named as 1-1 ("Toán 1-1 Bin", "1 kèm 1") start ticked.
update official_classes
   set is_one_on_one = true
 where not is_one_on_one
   and (name ~* '(^|\s|\()1\s*[-–]\s*1(\M|$)' or name ~* '1\s*kèm\s*1');
