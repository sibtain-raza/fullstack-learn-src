-- One small table holds everything the site syncs: learning progress, the health log and the login lockout.
-- Row level security is on and there are no policies, so the public anon key can read and write nothing.
-- Only the server (service role key) reaches it, after it has checked the root password.

create table if not exists public.app_state (
  key         text primary key,
  data        jsonb  not null,
  version     bigint not null default 1,
  updated_at  timestamptz not null default now()
);

alter table public.app_state enable row level security;

revoke all on table public.app_state from anon, authenticated;
