-- Lead Desk: each logged entry remembers how the lead looked just before it, so a mistaken entry can be undone exactly.
alter table sales_lead_activities add column if not exists before jsonb;
