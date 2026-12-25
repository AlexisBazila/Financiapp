-- Cuentas no contables.
--
-- Una cuenta con disponibilidad 'no_contable' registra movimientos y tiene su saldo, pero no cuenta en la
-- previsión: sus ingresos y gastos no son del hogar, su saldo no suma al disponible, al ahorro ni al
-- patrimonio, y no entra en presupuestos ni objetivos. Lo que se pasa entre ella y una cuenta para gastar sí
-- cambia la plata disponible del mes (sale o entra plata que se puede gastar).

alter table public.cuentas drop constraint if exists cuentas_disponibilidad_check;
alter table public.cuentas add constraint cuentas_disponibilidad_check
  check (disponibilidad in ('inmediata', '48h', 'reserva', 'no_contable'));
