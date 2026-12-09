alter table public.profiles add column if not exists avatar text;
alter table public.profiles drop constraint if exists profiles_avatar_ok;
alter table public.profiles add constraint profiles_avatar_ok check (
  avatar is null or (length(avatar) <= 150000 and avatar ~ '^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$')
);
