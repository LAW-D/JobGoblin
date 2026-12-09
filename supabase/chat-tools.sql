alter table public.conversations add column if not exists summary text not null default '';
alter table public.conversations add column if not exists keywords text[] not null default '{}';
alter table public.conversations add column if not exists renamed boolean not null default false;
alter table public.conversations add column if not exists digest text not null default '';
alter table public.conversations add column if not exists digest_upto bigint not null default 0;

alter table public.messages add column if not exists tier text check (tier is null or tier in ('tin', 'iron', 'gold'));
alter table public.messages add column if not exists stopped boolean not null default false;
alter table public.messages add column if not exists edited_at timestamptz;

create or replace function public.branch_conversation(src uuid, upto bigint)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  nid uuid;
  t text;
begin
  select c.title into t from public.conversations c where c.id = src and c.user_id = (select auth.uid());
  if t is null then raise exception 'Chat not found' using errcode = 'P0002'; end if;
  insert into public.conversations (title, summary, keywords, renamed)
    select left(t, 50) || ' (branch)', c.summary, c.keywords, true from public.conversations c where c.id = src
    returning id into nid;
  insert into public.messages (conversation_id, role, content, created_at, tier, stopped)
    select nid, m.role, m.content, m.created_at, m.tier, m.stopped
    from public.messages m where m.conversation_id = src and m.id <= upto order by m.id;
  return nid;
end $$;

create or replace function public.truncate_conversation(conv uuid, after_id bigint)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare n integer;
begin
  delete from public.messages m where m.conversation_id = conv and m.id > after_id;
  get diagnostics n = row_count;
  update public.conversations c set digest = '', digest_upto = 0, updated_at = now()
    where c.id = conv and c.digest_upto >= after_id;
  return n;
end $$;

revoke all on function public.branch_conversation(uuid, bigint) from public, anon;
revoke all on function public.truncate_conversation(uuid, bigint) from public, anon;
grant execute on function public.branch_conversation(uuid, bigint) to authenticated;
grant execute on function public.truncate_conversation(uuid, bigint) to authenticated;
