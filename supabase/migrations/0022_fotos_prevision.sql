-- Fotos de la previsión: lo que la previsión planeaba para un mes, guardado antes de que el mes pase, para
-- poder compararlo después con lo que pasó de verdad (con el tiempo, lo planificado de un mes pasado se
-- vuelve igual a lo real, porque lo confirmado reemplaza a lo previsto).
--
-- La app guarda sola, al abrir la previsión: la del mes que viene (se pisa cada vez, así queda la última
-- vista antes de que empiece) y la del mes actual si todavía no hay (la primera vista del mes).
-- `datos`: el mes de la previsión (MesPrevision) del plan base, en JSON.

create table public.fotos_prevision (
  hogar_id uuid not null default public.mi_hogar() references public.hogares on delete cascade,
  mes public.mes not null,
  datos jsonb not null check (jsonb_typeof(datos) = 'object'),
  guardada timestamptz not null default now(),
  primary key (hogar_id, mes)
);

alter table public.fotos_prevision enable row level security;
grant select, insert, update, delete on public.fotos_prevision to authenticated;
create policy "datos de mis hogares" on public.fotos_prevision for all to authenticated
  using (public.es_miembro(hogar_id)) with check (public.es_miembro(hogar_id));
