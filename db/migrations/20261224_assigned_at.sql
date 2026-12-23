-- Lead Desk: the day a lead was given to its current owner (to follow the life of a lead and count leads per day).
alter table sales_leads add column if not exists assigned_at timestamptz;
update sales_leads l set assigned_at = coalesce((select max(a.at) from sales_lead_activities a where a.lead_id = l.id and a.kind = 'assign'), l.created_at)
  where l.owner_id is not null and l.assigned_at is null;
create index if not exists idx_sales_leads_assigned on sales_leads (assigned_at);
