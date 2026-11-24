-- Run after review-links.sql (and review-status-dropdown.sql for the Studio dropdown).
begin;
alter table public.reviews add column if not exists travel_year integer
  check (travel_year between 2017 and 9999);

alter table public.reviews add column if not exists travel_class text
  check (travel_class in ('Economy', 'First Class', 'Premium'));

alter table public.review_moderation_events
  drop constraint if exists review_moderation_events_action_check,
  drop constraint if exists review_moderation_events_new_status_check,
  add constraint review_moderation_events_action_check check (action in ('pending', 'approved', 'rejected')),
  add constraint review_moderation_events_new_status_check check (new_status in ('pending', 'approved', 'rejected'));

create or replace function public.audit_review_decision() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status is distinct from old.status then
    new.approved_at := case when new.status = 'approved' then now() end;
    insert into review_moderation_events(review_id, action, previous_status, new_status, actor)
    values (old.id, new.status, old.status, new.status, current_user);
  end if;
  return new;
end;
$$;
notify pgrst, 'reload schema';
commit;
