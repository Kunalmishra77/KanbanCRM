-- Anant's twice-daily alarm: who can receive pushes, and where each person's alarm stands for the day.
create table if not exists push_subscriptions (
  endpoint text primary key,
  user_id varchar(255) not null references users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_push_subscriptions_user on push_subscriptions (user_id);
create table if not exists alarm_state (
  user_id varchar(255) not null references users(id) on delete cascade,
  alarm_date varchar(10) not null,
  slot text not null, -- in | out
  done_at timestamptz,
  snooze_until timestamptz,
  last_sent_at timestamptz,
  primary key (user_id, alarm_date, slot)
);
