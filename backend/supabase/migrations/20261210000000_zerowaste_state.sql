-- ZeroWaste: copia en la nube de los datos de cada usuario (perfil, despensa,
-- menú, preferencias). Un registro por usuario de Google.
create table if not exists public.zerowaste_state (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb       not null,
  updated_at timestamptz not null default now()
);

-- Seguridad a nivel de fila: cada persona solo puede leer y escribir lo suyo.
alter table public.zerowaste_state enable row level security;

create policy "Cada usuario lee sus datos"
  on public.zerowaste_state for select
  using (auth.uid() = user_id);

create policy "Cada usuario crea sus datos"
  on public.zerowaste_state for insert
  with check (auth.uid() = user_id);

create policy "Cada usuario actualiza sus datos"
  on public.zerowaste_state for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Cada usuario borra sus datos"
  on public.zerowaste_state for delete
  using (auth.uid() = user_id);
