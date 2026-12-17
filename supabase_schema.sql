-- Jalankan SQL ini di Supabase SQL Editor (Project -> SQL Editor -> New query)

create table if not exists public.rb_units (
  token text primary key,
  email text not null,
  invoice text not null,
  variant text not null default 'Stand Akrilik',
  status text not null default 'UNCLAIMED',
  store jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.rb_events (
  id bigserial primary key,
  token text not null references public.rb_units(token) on delete cascade,
  type text not null,
  rating int,
  text text,
  name text,
  aspects jsonb,
  price text,
  media jsonb,
  handled boolean not null default false,
  ts bigint not null
);

create index if not exists idx_rb_events_token_ts on public.rb_events (token, ts desc);

-- Matikan akses publik langsung (semua akses melalui Vercel /api/db dengan service_role key)
alter table public.rb_units enable row level security;
alter table public.rb_events enable row level security;
