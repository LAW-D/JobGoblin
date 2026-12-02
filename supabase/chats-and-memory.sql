-- JobGoblin: saved chats + memory.
-- Run this once in Supabase: SQL Editor → New query → paste everything → Run.

-- 1. Chats (one row per conversation)
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null default 'New chat',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists conversations_user_updated on public.conversations (user_id, updated_at desc);

-- 2. Messages inside each chat
create table if not exists public.messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now()
);
create index if not exists messages_conversation_created on public.messages (conversation_id, created_at);
create index if not exists messages_user on public.messages (user_id);

-- 3. Memory (short notes JobGoblin keeps about each student)
create table if not exists public.memories (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  notes text not null default '',
  updated_at timestamptz not null default now()
);

-- Only signed-in users, and only their own rows.
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.memories enable row level security;

revoke all on table public.conversations, public.messages, public.memories from anon;
grant select, insert, update, delete on table public.conversations, public.messages, public.memories to authenticated;

drop policy if exists "own conversations" on public.conversations;
create policy "own conversations" on public.conversations for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own messages" on public.messages;
create policy "own messages" on public.messages for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.conversations c where c.id = conversation_id and c.user_id = (select auth.uid()))
  );

drop policy if exists "own memory" on public.memories;
create policy "own memory" on public.memories for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
