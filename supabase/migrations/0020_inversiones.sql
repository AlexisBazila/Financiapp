-- Inversiones: cada inversión es una cuenta (tipo 'inversion', disponible no inmediato) con datos propios.
--
-- - cuenta_id: la cuenta de la inversión, donde queda su saldo. Aportes y retiros son transferencias
--   con la cuenta dueña; los rendimientos, ingresos (o egresos si hubo pérdida) en esta cuenta.
-- - cuenta_duena_id: la única cuenta desde la que puede entrar plata a la inversión.
-- - plazo_ingreso_dias / plazo_retiro_dias: lo que tarda en acreditarse un aporte o un retiro
--   (por ejemplo, un FCI de renta fija rescata en 1 o 2 días hábiles).

create table public.inversiones (
  cuenta_id uuid primary key,
  hogar_id uuid not null default public.mi_hogar() references public.hogares on delete cascade,
  clase text not null check (
    clase in ('fci', 'plazo_fijo', 'cedear', 'accion', 'bono', 'obligacion_negociable', 'caucion', 'cripto', 'otro')
  ),
  cuenta_duena_id uuid not null,
  plazo_ingreso_dias smallint not null default 0 check (plazo_ingreso_dias between 0 and 400),
  plazo_retiro_dias smallint not null default 0 check (plazo_retiro_dias between 0 and 400),
  -- true: los plazos cuentan días hábiles (sin sábados ni domingos); false: días corridos.
  dias_habiles boolean not null default true,
  notas text check (length(notas) <= 300),
  creado timestamptz not null default now(),
  foreign key (hogar_id, cuenta_id) references public.cuentas (hogar_id, id) on delete cascade,
  foreign key (hogar_id, cuenta_duena_id) references public.cuentas (hogar_id, id),
  check (cuenta_duena_id <> cuenta_id)
);

alter table public.inversiones enable row level security;
grant select, insert, update, delete on public.inversiones to authenticated;
create policy "datos de mis hogares" on public.inversiones for all to authenticated
  using (public.es_miembro(hogar_id)) with check (public.es_miembro(hogar_id));

-- A una inversión solo puede entrar plata (transferencia) desde su cuenta dueña.
create function public.validar_aporte_inversion() returns trigger
language plpgsql set search_path = ''
as $$
declare
  duena uuid;
begin
  if new.tipo <> 'transferencia' or new.cuenta_destino_id is null then
    return new;
  end if;
  select i.cuenta_duena_id into duena from public.inversiones i where i.cuenta_id = new.cuenta_destino_id;
  if duena is not null and duena <> new.cuenta_id then
    raise exception 'A esta inversión solo puede entrar plata desde su cuenta dueña';
  end if;
  return new;
end;
$$;

create trigger validar_aporte_inversion
  before insert or update on public.movimientos
  for each row execute function public.validar_aporte_inversion();
