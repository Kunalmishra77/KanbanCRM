-- Leads that were already spoken to must not sit in "Trying to Connect".
-- Back to the stage they really reached: asked to call back -> Callback; reached a later stage -> that stage; only "Connected" -> Interested.
-- Safe to run again: it only touches leads that are still "Trying to Connect" and have a real conversation in their history.
with last as (
  select distinct on (lead_id) lead_id, outcome, status_after
  from sales_lead_activities
  where kind in ('call','whatsapp','demo','note') and (outcome in ('Connected','Call back') or status_after in ('Callback','Interested','Demo Booked','Demo Done','Won'))
  order by lead_id, at desc
), pick as (
  select l.id, l.status as old_status,
    case
      when last.outcome = 'Call back' then 'Callback'
      when last.status_after = 'Demo Booked' and l.demo_at is not null then 'Demo Booked'
      when last.status_after in ('Demo Done','Won','Callback','Interested') then last.status_after
      when last.status_after = 'Demo Booked' then 'Interested'
      when last.outcome = 'Connected' or l.connected_count > 0 then 'Interested'
      else null
    end as new_status
  from sales_leads l left join last on last.lead_id = l.id
  where l.deleted_at is null and l.status = 'Trying to Connect'
), fixed as (
  update sales_leads l set status = p.new_status,
    next_step = case
      when p.new_status = 'Callback' then 'Call back at the time they asked'
      when p.new_status = 'Interested' then 'Get them to book a demo'
      when p.new_status = 'Demo Done' then 'Ask for their decision'
      else l.next_step end,
    updated_at = now()
  from pick p where l.id = p.id and p.new_status is not null
  returning l.id, p.new_status
)
insert into sales_lead_activities (lead_id, user_name, kind, note, status_after, source)
select id, 'System', 'import', 'Stage corrected from Trying to Connect to ' || new_status || ': this lead was already spoken to earlier.', new_status, 'import' from fixed;
