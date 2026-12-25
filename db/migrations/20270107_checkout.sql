-- Evening (7 pm) location reading next to the morning (10 am) one.
alter table checkins add column if not exists out_at timestamptz;
alter table checkins add column if not exists out_lat double precision;
alter table checkins add column if not exists out_lng double precision;
alter table checkins add column if not exists out_accuracy_m integer;
alter table checkins add column if not exists out_distance_m integer;
alter table checkins add column if not exists out_at_office boolean;
alter table checkins add column if not exists out_status text;
