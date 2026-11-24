-- Run after review-links.sql. Keep existing decisions and moderation history.
begin;

do $$
begin
  if to_regtype('public.review_status') is null then
    create type public.review_status as enum ('pending', 'approved', 'rejected');
  end if;

  if (select atttypid from pg_attribute
      where attrelid = 'public.reviews'::regclass and attname = 'status')
      <> 'public.review_status'::regtype then
    -- PostgreSQL requires the column-specific trigger to be detached during conversion.
    drop trigger reviews_audit_decision on public.reviews;
    alter table public.reviews
      drop constraint if exists reviews_status_check,
      alter column status drop default;
    alter table public.reviews alter column status type public.review_status
      using status::text::public.review_status;
    alter table public.reviews alter column status set default 'pending';
    create trigger reviews_audit_decision before update of status on public.reviews
      for each row execute function public.audit_review_decision();
  end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
