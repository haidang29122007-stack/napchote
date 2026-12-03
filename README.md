# Napchote

A personal reading tracker for comics and novels — React + Vite + Tailwind.

- Track what you're reading, waiting on, on hold, completed, or planning to read
- `+1` button to mark the next chapter read, "new chapters" badge, neglect warnings
- Tags, filters, sorting, search across titles and recap notes
- Quick fill from AniList (cover, chapters, genres)
- Backup: export / import JSON
- Optional accounts + cloud sync with Supabase (free tier)

Without Supabase keys the app still works fully; the shelf is saved in the browser (localStorage).

## Run locally

```bash
npm install
npm run dev
```

## Enable accounts and cloud sync (optional)

1. Create a free project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run:

```sql
create table if not exists public.libraries (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.libraries enable row level security;

create policy "Users read own library" on public.libraries
  for select using (auth.uid() = user_id);

create policy "Users insert own library" on public.libraries
  for insert with check (auth.uid() = user_id);

create policy "Users update own library" on public.libraries
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
```

3. In **Authentication → URL Configuration**, set the Site URL to your deployed address
   (e.g. `https://napchote-chi.vercel.app`) so confirmation and reset links come back to the app.
4. Copy `.env.example` to `.env.local` and fill in the project URL and anon key from
   **Project Settings → API**. On Vercel, add the same two variables under
   **Settings → Environment Variables**, then redeploy.

The anon key is safe to expose in the browser; row level security keeps each user's shelf private.
