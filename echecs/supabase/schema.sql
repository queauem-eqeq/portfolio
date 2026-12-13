-- =====================================================================
--  Échiquier – schéma Supabase
--  À exécuter une seule fois : Supabase > SQL Editor > New query > coller > Run
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
--  Profils joueurs
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  username    text not null,
  avatar_url  text,
  bio         text not null default '',
  rating      int  not null default 1500,
  games       int  not null default 0,
  wins        int  not null default 0,
  losses      int  not null default 0,
  draws       int  not null default 0,
  prefs       jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  constraint username_format check (username ~ '^[A-Za-z0-9_-]{3,20}$'),
  constraint bio_length check (char_length(bio) <= 300)
);
create unique index if not exists profiles_username_lower on public.profiles (lower(username));
create index if not exists profiles_rating_idx on public.profiles (rating desc);

-- ---------------------------------------------------------------------
--  Parties
-- ---------------------------------------------------------------------
create table if not exists public.games (
  id            uuid primary key default gen_random_uuid(),
  code          text unique not null,
  mode          text not null default 'online' check (mode in ('online','ai')),
  ai_level      int,
  creator       uuid references public.profiles(id) on delete set null,
  reserved_for  uuid references public.profiles(id) on delete set null,
  white         uuid references public.profiles(id) on delete set null,
  black         uuid references public.profiles(id) on delete set null,
  is_open       boolean not null default false,
  rated         boolean not null default true,
  status        text not null default 'waiting' check (status in ('waiting','active','finished','aborted')),
  result        text check (result in ('1-0','0-1','1/2-1/2')),
  termination   text,
  moves         text[] not null default '{}',
  fen           text not null default 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  initial_ms    int not null default 300000,
  increment_ms  int not null default 0,
  white_ms      int not null default 300000,
  black_ms      int not null default 300000,
  last_move_at  timestamptz,
  draw_offer    text check (draw_offer in ('w','b')),
  white_rating  int,
  black_rating  int,
  white_diff    int,
  black_diff    int,
  rematch_id    uuid,
  created_at    timestamptz not null default now(),
  ended_at      timestamptz
);
create index if not exists games_white_idx  on public.games (white, created_at desc);
create index if not exists games_black_idx  on public.games (black, created_at desc);
create index if not exists games_status_idx on public.games (status, is_open, created_at desc);

-- ---------------------------------------------------------------------
--  Sécurité : lecture publique, écriture uniquement via les fonctions
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.games    enable row level security;

drop policy if exists profiles_read   on public.profiles;
drop policy if exists profiles_update on public.profiles;
drop policy if exists games_read      on public.games;

create policy profiles_read   on public.profiles for select using (true);
create policy profiles_update on public.profiles for update
  using (auth.uid() = id) with check (auth.uid() = id);
create policy games_read      on public.games for select using (true);

-- Un joueur ne peut modifier que son pseudo, sa photo, sa bio et ses préférences
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (username, avatar_url, bio, prefs) on public.profiles to authenticated;
revoke insert, update, delete on public.games from anon, authenticated;

-- ---------------------------------------------------------------------
--  Création automatique du profil à l'inscription
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, username)
  values (new.id, coalesce(new.raw_user_meta_data->>'username', 'joueur_' || substr(new.id::text, 1, 8)));
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users for each row execute function public.handle_new_user();

-- Vérifier si un pseudo est libre (avant inscription)
create or replace function public.username_available(p_username text)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.profiles where lower(username) = lower(p_username));
$$;

-- ---------------------------------------------------------------------
--  Outils internes
-- ---------------------------------------------------------------------
create or replace function public._code()
returns text language sql volatile as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
  from generate_series(1, 6);
$$;

create or replace function public.server_now()
returns bigint language sql stable as $$
  select (extract(epoch from clock_timestamp()) * 1000)::bigint;
$$;

-- Le camp p_side n'a-t-il plus de quoi mater ? (roi seul, ou roi + une pièce mineure)
create or replace function public._cannot_mate(p_fen text, p_side text)
returns boolean language plpgsql immutable as $$
declare
  board text := split_part(p_fen, ' ', 1);
  pieces text;
begin
  if p_side = 'w' then pieces := regexp_replace(board, '[^PNBRQ]', '', 'g');
  else pieces := regexp_replace(board, '[^pnbrq]', '', 'g');
  end if;
  return pieces = '' or pieces in ('N','B','n','b');
end $$;

-- Clôture d'une partie + calcul Elo
create or replace function public._finish(g public.games, p_result text, p_term text)
returns public.games language plpgsql security definer set search_path = public as $$
declare
  wd int := 0; bd int := 0;
  ea float; sa float;
  wg int; bg int;
begin
  if g.rated and g.mode = 'online' and g.white is not null and g.black is not null
     and cardinality(g.moves) >= 2 then
    select games into wg from profiles where id = g.white;
    select games into bg from profiles where id = g.black;
    ea := 1.0 / (1 + power(10, (coalesce(g.black_rating,1500) - coalesce(g.white_rating,1500)) / 400.0));
    sa := case p_result when '1-0' then 1 when '0-1' then 0 else 0.5 end;
    wd := round((case when wg < 30 then 40 else 20 end) * (sa - ea));
    bd := round((case when bg < 30 then 40 else 20 end) * ((1 - sa) - (1 - ea)));
    update profiles set rating = rating + wd, games = games + 1,
      wins = wins + (sa = 1)::int, losses = losses + (sa = 0)::int, draws = draws + (sa = 0.5)::int
      where id = g.white;
    update profiles set rating = rating + bd, games = games + 1,
      wins = wins + (sa = 0)::int, losses = losses + (sa = 1)::int, draws = draws + (sa = 0.5)::int
      where id = g.black;
  end if;
  update games set status = 'finished', result = p_result, termination = p_term, ended_at = now(),
    white_diff = wd, black_diff = bd, draw_offer = null,
    white_ms = g.white_ms, black_ms = g.black_ms
  where id = g.id returning * into g;
  return g;
end $$;

-- ---------------------------------------------------------------------
--  Fonctions appelées par l'application
-- ---------------------------------------------------------------------
create or replace function public.create_game(p_initial int, p_increment int, p_color text default 'random',
                                              p_open boolean default false, p_rated boolean default true)
returns public.games language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g games; c text;
begin
  if me is null then raise exception 'Connexion requise'; end if;
  if p_initial < 15000 or p_initial > 10800000 or p_increment < 0 or p_increment > 180000 then
    raise exception 'Cadence invalide';
  end if;
  c := case when p_color in ('w','b') then p_color when random() < 0.5 then 'w' else 'b' end;
  insert into games (code, creator, white, black, is_open, rated, initial_ms, increment_ms, white_ms, black_ms)
  values (_code(), me, case when c = 'w' then me end, case when c = 'b' then me end,
          p_open, p_rated, p_initial, p_increment, p_initial, p_initial)
  returning * into g;
  return g;
end $$;

create or replace function public.join_game(p_id uuid default null, p_code text default null)
returns public.games language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g games; wr int; br int;
begin
  if me is null then raise exception 'Connexion requise'; end if;
  select * into g from games
   where (p_id is not null and id = p_id) or (p_code is not null and code = upper(trim(p_code)))
   limit 1 for update;
  if not found then raise exception 'Partie introuvable'; end if;
  if g.white = me or g.black = me then return g; end if;
  if g.status <> 'waiting' then raise exception 'Cette partie a déjà commencé'; end if;
  if g.reserved_for is not null and g.reserved_for <> me then raise exception 'Partie réservée à un autre joueur'; end if;
  if g.white is null then g.white := me; else g.black := me; end if;
  select rating into wr from profiles where id = g.white;
  select rating into br from profiles where id = g.black;
  update games set white = g.white, black = g.black, status = 'active', is_open = false,
         last_move_at = now(), white_rating = wr, black_rating = br
   where id = g.id returning * into g;
  return g;
end $$;

create or replace function public.quick_pair(p_initial int, p_increment int)
returns public.games language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g games; gid uuid;
begin
  if me is null then raise exception 'Connexion requise'; end if;
  -- déjà en recherche sur cette cadence ?
  select * into g from games
   where status = 'waiting' and is_open and creator = me
     and initial_ms = p_initial and increment_ms = p_increment
   order by created_at desc limit 1;
  if found then return g; end if;
  -- une offre d'un autre joueur ?
  select id into gid from games
   where status = 'waiting' and is_open and creator <> me
     and initial_ms = p_initial and increment_ms = p_increment
     and created_at > now() - interval '15 minutes'
   order by created_at limit 1 for update skip locked;
  if gid is not null then return join_game(gid, null); end if;
  return create_game(p_initial, p_increment, 'random', true, true);
end $$;

create or replace function public.play_move(p_id uuid, p_uci text, p_ply int, p_fen text,
                                            p_end text default null, p_result text default null)
returns public.games language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g games; side text; el int; rem int;
begin
  select * into g from games where id = p_id for update;
  if not found then raise exception 'Partie introuvable'; end if;
  if g.status <> 'active' then raise exception 'La partie est terminée'; end if;
  side := case when cardinality(g.moves) % 2 = 0 then 'w' else 'b' end;
  if (side = 'w' and g.white is distinct from me) or (side = 'b' and g.black is distinct from me) then
    raise exception 'Ce n''est pas votre tour';
  end if;
  if p_ply <> cardinality(g.moves) then raise exception 'Position désynchronisée'; end if;
  if p_uci !~ '^[a-h][1-8][a-h][1-8][qrbn]?$' then raise exception 'Coup invalide'; end if;

  if cardinality(g.moves) >= 2 then
    el := (extract(epoch from (now() - g.last_move_at)) * 1000)::int;
    rem := case when side = 'w' then g.white_ms else g.black_ms end - el;
    if rem <= 0 then
      if side = 'w' then g.white_ms := 0; else g.black_ms := 0; end if;
      return _finish(g, case when _cannot_mate(g.fen, case when side = 'w' then 'b' else 'w' end) then '1/2-1/2'
                             when side = 'w' then '0-1' else '1-0' end, 'timeout');
    end if;
    rem := rem + g.increment_ms;
    if side = 'w' then g.white_ms := rem; else g.black_ms := rem; end if;
  end if;

  update games set moves = array_append(moves, p_uci), fen = p_fen,
         white_ms = g.white_ms, black_ms = g.black_ms, last_move_at = now(),
         draw_offer = case when draw_offer = side then side else null end
   where id = g.id returning * into g;

  if p_end in ('checkmate','stalemate','repetition','insufficient','fifty') then
    if p_end = 'checkmate' then
      g := _finish(g, case when side = 'w' then '1-0' else '0-1' end, p_end);
    else
      g := _finish(g, '1/2-1/2', p_end);
    end if;
  end if;
  return g;
end $$;

-- Temps écoulé, ou premier coup non joué dans les 30 s (partie annulée)
create or replace function public.claim_timeout(p_id uuid)
returns public.games language plpgsql security definer set search_path = public as $$
declare g games; side text; el int;
begin
  select * into g from games where id = p_id for update;
  if not found or g.status <> 'active' then return g; end if;
  side := case when cardinality(g.moves) % 2 = 0 then 'w' else 'b' end;
  el := (extract(epoch from (now() - g.last_move_at)) * 1000)::int;
  if cardinality(g.moves) < 2 then
    if el > 30000 then
      update games set status = 'aborted', termination = 'aborted', ended_at = now()
       where id = g.id returning * into g;
    end if;
    return g;
  end if;
  if (case when side = 'w' then g.white_ms else g.black_ms end) - el <= 0 then
    if side = 'w' then g.white_ms := 0; else g.black_ms := 0; end if;
    return _finish(g, case when _cannot_mate(g.fen, case when side = 'w' then 'b' else 'w' end) then '1/2-1/2'
                           when side = 'w' then '0-1' else '1-0' end, 'timeout');
  end if;
  return g;
end $$;

create or replace function public.resign_game(p_id uuid)
returns public.games language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g games;
begin
  select * into g from games where id = p_id for update;
  if not found then raise exception 'Partie introuvable'; end if;
  if g.status <> 'active' or (g.white is distinct from me and g.black is distinct from me) then
    raise exception 'Action impossible';
  end if;
  if cardinality(g.moves) < 2 then
    update games set status = 'aborted', termination = 'aborted', ended_at = now()
     where id = g.id returning * into g;
    return g;
  end if;
  return _finish(g, case when g.white = me then '0-1' else '1-0' end, 'resign');
end $$;

create or replace function public.abort_game(p_id uuid)
returns public.games language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g games;
begin
  select * into g from games where id = p_id for update;
  if not found then raise exception 'Partie introuvable'; end if;
  if (g.status = 'waiting' and g.creator = me)
     or (g.status = 'active' and cardinality(g.moves) < 2 and (g.white = me or g.black = me)) then
    update games set status = 'aborted', termination = 'aborted', ended_at = now()
     where id = g.id returning * into g;
    return g;
  end if;
  raise exception 'La partie ne peut plus être annulée';
end $$;

create or replace function public.offer_draw(p_id uuid)
returns public.games language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g games; mine text;
begin
  select * into g from games where id = p_id for update;
  if not found or g.status <> 'active' then raise exception 'Action impossible'; end if;
  mine := case when g.white = me then 'w' when g.black = me then 'b' end;
  if mine is null then raise exception 'Action impossible'; end if;
  if g.draw_offer is not null and g.draw_offer <> mine then
    return _finish(g, '1/2-1/2', 'agreement');
  end if;
  update games set draw_offer = mine where id = g.id returning * into g;
  return g;
end $$;

create or replace function public.decline_draw(p_id uuid)
returns public.games language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g games; mine text;
begin
  select * into g from games where id = p_id for update;
  if not found then raise exception 'Partie introuvable'; end if;
  mine := case when g.white = me then 'w' when g.black = me then 'b' end;
  if mine is not null and g.draw_offer is not null and g.draw_offer <> mine then
    update games set draw_offer = null where id = g.id returning * into g;
  end if;
  return g;
end $$;

create or replace function public.offer_rematch(p_id uuid)
returns public.games language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g games; n games; opp uuid;
begin
  select * into g from games where id = p_id for update;
  if not found or g.status not in ('finished','aborted') or g.mode <> 'online' then raise exception 'Action impossible'; end if;
  if g.white is distinct from me and g.black is distinct from me then raise exception 'Action impossible'; end if;
  if g.rematch_id is not null then
    select * into n from games where id = g.rematch_id;
    return n;
  end if;
  opp := case when g.white = me then g.black else g.white end;
  insert into games (code, creator, reserved_for, white, black, is_open, rated, initial_ms, increment_ms, white_ms, black_ms)
  values (_code(), me, opp,
          case when g.black = me then me end, case when g.white = me then me end,
          false, g.rated, g.initial_ms, g.increment_ms, g.initial_ms, g.initial_ms)
  returning * into n;
  update games set rematch_id = n.id where id = g.id;
  return n;
end $$;

create or replace function public.save_ai_game(p_moves text[], p_fen text, p_result text, p_term text,
                                               p_level int, p_color text, p_initial int, p_increment int)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); gid uuid;
begin
  if me is null then raise exception 'Connexion requise'; end if;
  if cardinality(p_moves) > 1000 then raise exception 'Partie trop longue'; end if;
  insert into games (code, mode, ai_level, creator, white, black, rated, status, result, termination,
                     moves, fen, initial_ms, increment_ms, white_ms, black_ms, ended_at)
  values (_code(), 'ai', p_level, me, case when p_color = 'w' then me end, case when p_color = 'b' then me end,
          false, 'finished', p_result, p_term, p_moves, p_fen, p_initial, p_increment, p_initial, p_initial, now())
  returning id into gid;
  return gid;
end $$;

-- Les fonctions internes ne sont pas appelables depuis l'application
revoke execute on function public._finish(public.games, text, text) from public, anon, authenticated;
revoke execute on function public._code() from public, anon, authenticated;

-- ---------------------------------------------------------------------
--  Temps réel (mise à jour instantanée des parties)
-- ---------------------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.games;
exception when duplicate_object then null; when undefined_object then null;
end $$;

-- ---------------------------------------------------------------------
--  Photos de profil (stockage public, chaque joueur écrit dans son dossier)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

drop policy if exists "avatars_insert" on storage.objects;
drop policy if exists "avatars_update" on storage.objects;
drop policy if exists "avatars_delete" on storage.objects;
create policy "avatars_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars_update" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
