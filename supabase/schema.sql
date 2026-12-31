-- Lista marzeń: wklej całość w Supabase → SQL Editor i uruchom raz.

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  email text not null,
  name text,
  newsletter boolean not null default false,
  newsletter_at timestamptz,
  birth_year int check (birth_year between 1900 and 2100),
  share_id uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table public.dreams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  key text,
  title text not null check (char_length(title) between 1 and 240),
  cat text not null default 'inne',
  img text,
  done boolean not null default false,
  done_at timestamptz,
  due date,
  plan_year int check (plan_year between 2000 and 2200),
  created_at timestamptz not null default now(),
  unique (user_id, key)
);

alter table public.profiles enable row level security;
alter table public.dreams enable row level security;

create policy "own profile read" on public.profiles for select using (id = auth.uid());
create policy "own profile update" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy "own dreams" on public.dreams for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- E-mail pochodzi wyłącznie z logowania; użytkownik zmienia tylko imię i zgodę na newsletter.
revoke insert, update on public.profiles from anon, authenticated;
grant update (name, newsletter, newsletter_at, birth_year) on public.profiles to authenticated;

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, name, newsletter, newsletter_at)
  values (
    new.id,
    new.email,
    nullif(left(coalesce(new.raw_user_meta_data->>'name', new.raw_user_meta_data->>'full_name', ''), 80), ''),
    coalesce(new.raw_user_meta_data->>'newsletter', '') = 'true',
    case when coalesce(new.raw_user_meta_data->>'newsletter', '') = 'true' then now() end
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Publiczny podgląd listy po linku z share_id: tylko imię i marzenia, nigdy e-mail.
create function public.shared_list(share uuid) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'name', p.name,
    'dreams', coalesce((
      select json_agg(json_build_object('title', d.title, 'cat', d.cat, 'img', d.img, 'done', d.done, 'done_at', d.done_at, 'due', d.due, 'plan_year', d.plan_year) order by d.created_at)
      from public.dreams d where d.user_id = p.id), '[]'::json))
  from public.profiles p where p.share_id = share
$$;
grant execute on function public.shared_list(uuid) to anon, authenticated;

-- Lista do newslettera:
--   select email, name, newsletter_at from public.profiles where newsletter order by newsletter_at;
