-- Run this once in Supabase: SQL Editor > New query > paste > Run.

create table if not exists posts (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  body text,
  link_url text,
  link_title text,
  link_image text,
  link_host text,
  pin_hash text,                       -- null = not protected
  failed_attempts int not null default 0,
  locked_until timestamptz,            -- brute-force lockout for the PIN
  ready boolean not null default false, -- false until all uploads finish
  expires_at timestamptz,              -- null = never expires
  created_at timestamptz not null default now(),
  edited_at timestamptz
);

create index if not exists posts_created_idx on posts (created_at desc);

create table if not exists post_files (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts(id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null,
  created_at timestamptz not null default now()
);

create index if not exists post_files_post_idx on post_files (post_id);

-- Lock the tables. No policies are added on purpose: the browser never
-- talks to Supabase directly. Only the server (service_role key) can read
-- or write, so locked content never leaves the server before the PIN check.
alter table posts enable row level security;
alter table post_files enable row level security;

grant usage on schema public to service_role;
grant all privileges on table public.posts to service_role;
grant all privileges on table public.post_files to service_role;

-- Private storage bucket for all uploads. 50 MB per file (Supabase free-tier cap).
insert into storage.buckets (id, name, public, file_size_limit)
values ('drops', 'drops', false, 52428800)
on conflict (id) do update
set public = false, file_size_limit = 52428800;
