-- Lead Desk: "client confirmed the demo" and the last time the system nudged the owner about a lead.
alter table sales_leads add column if not exists demo_confirmed_at timestamptz;
alter table sales_leads add column if not exists last_nudge_at timestamptz;
