-- JobGoblin: the usage limits are now checked and recorded by the database in one step.
-- Before, the server read a student's usage and then added a row. A student could add rows of their own
-- (even dated in the future) to hide their real usage, or send many requests at once to slip past the count.
-- Now students can't add usage rows at all. Only use_credit() can, and it takes a per-student lock first.

revoke insert, update, delete on table public.ai_usage from anon, authenticated;
drop policy if exists "add own usage" on public.ai_usage;

-- Limits per rolling 5-hour window, plus a daily fair-use cap. Change the numbers here and run this file again.
--   free: 25 messages / 5h (5 of them Gold), 60 a day       plus: 20 Gold / 5h, 1000 a day       pro: 60 Gold / 5h, 1000 a day
--   everyone: 40 memory updates an hour, 20 files an hour
create or replace function public.use_credit(k text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  p record;
  plan text := 'free';
  chat5 int; gold5 int; perday int;
  n int; first_at timestamptz;
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  if k is null or k not in ('tin', 'iron', 'gold', 'memory', 'file') then raise exception 'Unknown kind' using errcode = '22023'; end if;
  -- one request at a time per student, so two requests can't both see "4 used" and both pass
  perform pg_advisory_xact_lock(hashtextextended('jg-credit:' || uid::text, 0));

  select pl.plan, pl.trial_plan, pl.trial_ends_at into p from public.plans pl where pl.user_id = uid;
  if found and p.plan in ('plus', 'pro') then plan := p.plan;
  elsif found and p.trial_plan in ('plus', 'pro') and p.trial_ends_at > now() then plan := p.trial_plan;
  end if;
  if plan = 'pro' then chat5 := null; gold5 := 60; perday := 1000;
  elsif plan = 'plus' then chat5 := null; gold5 := 20; perday := 1000;
  else chat5 := 25; gold5 := 5; perday := 60;
  end if;

  if k = 'memory' then
    select count(*) into n from public.ai_usage u where u.user_id = uid and u.kind = 'memory' and u.created_at > now() - interval '1 hour';
    if n >= 40 then return jsonb_build_object('ok', false, 'which', 'memory', 'plan', plan, 'limit', 40); end if;
  elsif k = 'file' then
    select count(*), min(u.created_at) into n, first_at from public.ai_usage u where u.user_id = uid and u.kind = 'file' and u.created_at > now() - interval '1 hour';
    if n >= 20 then return jsonb_build_object('ok', false, 'which', 'file', 'plan', plan, 'limit', 20, 'resetAt', first_at + interval '1 hour'); end if;
  else
    select count(*), min(u.created_at) into n, first_at from public.ai_usage u where u.user_id = uid and u.kind in ('tin', 'iron', 'gold') and u.created_at > now() - interval '5 hours';
    if chat5 is not null and n >= chat5 then return jsonb_build_object('ok', false, 'which', 'chat5h', 'plan', plan, 'limit', chat5, 'resetAt', first_at + interval '5 hours'); end if;
    if k = 'gold' then
      select count(*), min(u.created_at) into n, first_at from public.ai_usage u where u.user_id = uid and u.kind = 'gold' and u.created_at > now() - interval '5 hours';
      if n >= gold5 then return jsonb_build_object('ok', false, 'which', 'gold5h', 'plan', plan, 'limit', gold5, 'resetAt', first_at + interval '5 hours'); end if;
    end if;
    select count(*), min(u.created_at) into n, first_at from public.ai_usage u where u.user_id = uid and u.kind in ('tin', 'iron', 'gold') and u.created_at > now() - interval '24 hours';
    if n >= perday then return jsonb_build_object('ok', false, 'which', 'day', 'plan', plan, 'limit', perday, 'resetAt', first_at + interval '24 hours'); end if;
  end if;

  insert into public.ai_usage (user_id, kind) values (uid, k);
  return jsonb_build_object('ok', true, 'plan', plan);
end $$;
revoke all on function public.use_credit(text) from public, anon;
grant execute on function public.use_credit(text) to authenticated;

-- Size limits on what students can store directly (the app already keeps these far smaller).
alter table public.messages drop constraint if exists messages_content_size;
alter table public.messages add constraint messages_content_size check (char_length(content) <= 200000);
alter table public.conversations drop constraint if exists conversations_title_size;
alter table public.conversations add constraint conversations_title_size check (char_length(title) <= 200);
alter table public.memories drop constraint if exists memories_notes_size;
alter table public.memories add constraint memories_notes_size check (char_length(notes) <= 8000);
