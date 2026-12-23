-- Lead Desk bin: a deleted lead is only marked, never removed, until a founder empties the bin.
alter table sales_leads add column if not exists deleted_at timestamptz;
alter table sales_leads add column if not exists deleted_by varchar(255);
alter table sales_leads add column if not exists deleted_by_name text;
create index if not exists idx_sales_leads_deleted on sales_leads (deleted_at);
