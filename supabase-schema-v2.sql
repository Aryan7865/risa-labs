-- CampusFest Growth Center — schema v2 additions
-- Run this in Supabase SQL Editor AFTER supabase-schema.sql has already been run once.
-- Safe to re-run.

-- Weekly check-ins: track real progress against each experiment's leading indicator
create table if not exists checkins (
  id text primary key,
  experiment_id text not null references experiments(id) on delete cascade,
  week_label text not null,
  metric_value numeric,
  metric_label text,
  note text,
  flag text not null default 'ok',
  created_at timestamptz default now()
);

alter table checkins enable row level security;
drop policy if exists "public_all_checkins" on checkins;
create policy "public_all_checkins" on checkins for all using (true) with check (true);

alter publication supabase_realtime add table checkins;

-- Activity log: audit trail of every change made through the product
create table if not exists activity_log (
  id bigint generated always as identity primary key,
  entity_type text not null,
  entity_name text,
  action text not null,
  detail text,
  created_at timestamptz default now()
);

alter table activity_log enable row level security;
drop policy if exists "public_all_activity_log" on activity_log;
create policy "public_all_activity_log" on activity_log for all using (true) with check (true);

alter publication supabase_realtime add table activity_log;

-- Add numeric scale/kill boundary columns to experiments for automated flagging
-- (threshold_direction: 'below_is_bad' means scale when metric is LOW e.g. cost/reg;
--  'above_is_bad' means scale when metric is HIGH e.g. show-up rate / commitments)
alter table experiments add column if not exists scale_value numeric;
alter table experiments add column if not exists kill_value numeric;
alter table experiments add column if not exists threshold_direction text default 'above_is_bad';
alter table experiments add column if not exists metric_unit text default '%';

update experiments set scale_value = 90, kill_value = 75.6, threshold_direction = 'above_is_bad', metric_unit = '%'
  where id = 'e1'; -- show-up rate: scale if >=90%, kill if stalls <75.6% (10pp below blended target ~85.6 avg... use per bucket in UI note)
update experiments set scale_value = 110, kill_value = 130, threshold_direction = 'below_is_bad', metric_unit = 'Rs/reg'
  where id = 'e2'; -- cost per registration: scale if <=110, kill if >130
update experiments set scale_value = 5, kill_value = 3, threshold_direction = 'above_is_bad', metric_unit = 'colleges'
  where id = 'e3'; -- partner college commitments: scale if >=5, kill if <3
update experiments set scale_value = 10, kill_value = 5, threshold_direction = 'above_is_bad', metric_unit = 'referrals/wk'
  where id = 'e4'; -- referred regs per ambassador per week
update experiments set scale_value = 60, kill_value = 0, threshold_direction = 'above_is_bad', metric_unit = '% claim rate'
  where id = 'e5'; -- subsidy claim-through rate (kill_value 0 means: sponsor not locked = kill, tracked separately)
