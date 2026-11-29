-- CampusFest Growth Center — Supabase schema
-- Run this once in Supabase Dashboard -> SQL Editor -> New query -> Run

create table if not exists campaigns (
  id text primary key,
  name text not null,
  channel text not null,
  budget_2027 numeric not null default 0,
  budget_2025 numeric not null default 0,
  status text not null default 'planned',
  owner text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists tasks (
  id text primary key,
  title text not null,
  status text not null default 'todo',
  owner text,
  priority text default 'medium',
  linked_campaign text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists experiments (
  id text primary key,
  bet_number int not null,
  name text not null,
  hypothesis text,
  owner text,
  budget numeric default 0,
  primary_kpi text,
  scale_threshold text,
  kill_threshold text,
  status text not null default 'planned',
  impact_attendees int default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists chat_log (
  id bigint generated always as identity primary key,
  role text not null,
  message text not null,
  created_at timestamptz default now()
);

-- Enable RLS but allow anonymous full access (prototype — no auth system in scope)
alter table campaigns enable row level security;
alter table tasks enable row level security;
alter table experiments enable row level security;
alter table chat_log enable row level security;

drop policy if exists "public_all_campaigns" on campaigns;
create policy "public_all_campaigns" on campaigns for all using (true) with check (true);

drop policy if exists "public_all_tasks" on tasks;
create policy "public_all_tasks" on tasks for all using (true) with check (true);

drop policy if exists "public_all_experiments" on experiments;
create policy "public_all_experiments" on experiments for all using (true) with check (true);

drop policy if exists "public_all_chat_log" on chat_log;
create policy "public_all_chat_log" on chat_log for all using (true) with check (true);

-- Enable realtime so dashboard updates live across tabs/devices
alter publication supabase_realtime add table campaigns;
alter publication supabase_realtime add table tasks;
alter publication supabase_realtime add table experiments;

-- Seed data (safe to re-run — upsert on id)
insert into campaigns (id, name, channel, budget_2025, budget_2027, status, owner) values
  ('c1','Campus Ambassadors','ambassadors',42000,100000,'running','Growth Team'),
  ('c2','College Partnerships','partnerships',31000,90000,'running','Growth Team'),
  ('c3','Student Referrals','referrals',19000,80000,'running','Growth Team'),
  ('c4','Organic Search','organic',14000,90000,'running','Growth Team'),
  ('c5','Community Groups','community',16000,50000,'running','Growth Team'),
  ('c6','Paid Social','paid_social',93000,25000,'running','Growth Team'),
  ('c7','Creator Partners','creator',59000,15000,'running','Growth Team')
on conflict (id) do update set
  name = excluded.name, channel = excluded.channel,
  budget_2025 = excluded.budget_2025, budget_2027 = excluded.budget_2027,
  status = excluded.status, owner = excluded.owner;

insert into tasks (id, title, status, owner, priority, linked_campaign) values
  ('t1','Design 24h reconfirmation flow + QR check-in','doing','Product','high','c1'),
  ('t2','Cut Paid Social budget to Rs 25,000','todo','Growth Team','high','c6'),
  ('t3','Lock 3 inter-college competition partners','todo','Partnerships','high', null),
  ('t4','Build referral leaderboard page','todo','Product','medium','c3'),
  ('t5','Reach out to RedBus/IntrCity for travel subsidy sponsorship','todo','Partnerships','medium', null)
on conflict (id) do update set
  title = excluded.title, status = excluded.status, owner = excluded.owner,
  priority = excluded.priority, linked_campaign = excluded.linked_campaign;

insert into experiments (id, bet_number, name, hypothesis, owner, budget, primary_kpi, scale_threshold, kill_threshold, status, impact_attendees) values
  ('e1',1,'Close Registration-Attendance Gap','FCFS + 24h reconfirmation lifts show-up 76.6% to 85%+','Product',20000,'Reconfirmation rate by bucket','Both buckets hold target 2 weeks','Either bucket stalls 10pp below target 2 weeks','running',200),
  ('e2',2,'Channel Portfolio Reallocation','Shifting spend at Rs110 marginal yields ~3,956 regs','Growth Team',450000,'Cost per registration by channel','Cost/reg <Rs110 at 2x volume, 2+ weeks','Cost/reg >Rs130 for 2 consecutive weeks','running',1381),
  ('e3',3,'Inter-College Competitions','Prize pools attract 500+ outstation students','Partnerships',80000,'Partner-college commitments','5+ colleges commit by week 6','<3 colleges commit by week 4','planned',500),
  ('e4',4,'Referral/Ambassador Leaderboard','Gamified referral tracking adds +150 regs','Product',50000,'Referred regs per active ambassador/week','Top ambassadors >10 referred regs/wk','Avg <5 referred regs by week 3','planned',150),
  ('e5',5,'Outstation Travel & Stay Subsidy','Removing cost barrier attracts +200 non-local attendees','Partnerships',0,'Sponsor lock + subsidy claim rate','Claim rate >60%','No sponsor locked by week 8','planned',200)
on conflict (id) do update set
  name = excluded.name, hypothesis = excluded.hypothesis, owner = excluded.owner,
  budget = excluded.budget, primary_kpi = excluded.primary_kpi,
  scale_threshold = excluded.scale_threshold, kill_threshold = excluded.kill_threshold,
  status = excluded.status, impact_attendees = excluded.impact_attendees;
