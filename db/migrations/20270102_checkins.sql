-- First open of the app each day: where the person was (GPS) and whether that is the office. Used to mark attendance.
create table if not exists checkins (
  user_id varchar(255) not null references users(id) on delete cascade,
  checkin_date varchar(10) not null,
  at timestamptz not null default now(),
  lat double precision,
  lng double precision,
  accuracy_m integer,
  distance_m integer,
  at_office boolean,
  location_status text not null default 'ok', -- ok | denied | unavailable
  primary key (user_id, checkin_date)
);
create index if not exists idx_checkins_date on checkins (checkin_date);
