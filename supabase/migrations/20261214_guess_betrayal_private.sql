-- Apply before enabling the redesigned game. No browser role may read private state.
create table public.guess_betrayal_private_games (
  room_code text primary key,
  revision uuid not null,
  state jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.guess_betrayal_private_games enable row level security;
revoke all on public.guess_betrayal_private_games from public, anon, authenticated;
grant all on public.guess_betrayal_private_games to service_role;
