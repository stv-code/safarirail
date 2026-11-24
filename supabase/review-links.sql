-- Apply once to an existing SafariRail schema, before deploying the review handlers.
begin;
create table if not exists public.review_invitations (
  id uuid primary key default gen_random_uuid(),
  booking_reference text not null unique check (length(booking_reference) between 1 and 100),
  token_hash bytea not null unique,
  route text check (length(route) between 1 and 80),
  requested_month date,
  expires_at timestamptz not null,
  redeemed_at timestamptz
);
alter table public.review_invitations enable row level security;
revoke all on public.review_invitations from public, anon, authenticated;
alter table public.reviews add column if not exists invitation_id uuid unique references public.review_invitations(id);
alter table public.reviews add column if not exists verified_booking boolean generated always as (invitation_id is not null) stored;

create or replace function public.issue_review_link(p_reference text, p_route text default null, p_date date default null)
returns text language plpgsql set search_path = public as $$
declare
  secret text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  invitation uuid;
begin
  insert into review_invitations(booking_reference, token_hash, route, requested_month, expires_at)
  values (upper(trim(p_reference)), sha256(convert_to(secret,'UTF8')), nullif(trim(p_route),''), date_trunc('month',p_date)::date, now() + interval '30 days')
  on conflict (booking_reference) do update set token_hash = excluded.token_hash, expires_at = excluded.expires_at
  where review_invitations.redeemed_at is null returning id into invitation;
  if invitation is null then raise exception 'This booking already has a review'; end if;
  return 'https://www.safarirail.co.ke/reviews/#invite=' || secret;
end;
$$;

create or replace function public.redeem_review_link(p_token text, p_name text, p_rating integer, p_text text)
returns boolean language plpgsql set search_path = public as $$
declare
  invitation review_invitations%rowtype;
begin
  update review_invitations set redeemed_at = now()
  where token_hash = sha256(convert_to(p_token,'UTF8')) and redeemed_at is null and expires_at > now()
  returning * into invitation;
  if not found then return false; end if;
  insert into reviews(invitation_id, name, rating, review_text, route, travel_month, status)
  values (invitation.id, p_name, p_rating, p_text, coalesce(invitation.route,'Madaraka Express'),
          to_char(invitation.requested_month,'Mon YYYY'), 'pending');
  return true;
end;
$$;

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
drop trigger if exists reviews_audit_decision on public.reviews;
create trigger reviews_audit_decision before update of status on public.reviews
for each row execute function public.audit_review_decision();

revoke all on function public.issue_review_link(text,text,date), public.redeem_review_link(text,text,integer,text) from public, anon, authenticated;
grant execute on function public.redeem_review_link(text,text,integer,text) to service_role;
grant select, update on public.review_invitations to service_role;
commit;
