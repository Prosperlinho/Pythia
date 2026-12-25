-- Pythia durable published datasets. Run once in the pythia Supabase project.
create table if not exists public.pythia_datasets (
  id text primary key,
  name text not null,
  category text not null default 'Research',
  description text not null,
  records text not null,
  price text not null,
  owner text not null default '',
  encrypted_rows jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.pythia_datasets enable row level security;
-- No public policies: only the server service-role key can read or write.
