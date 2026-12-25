import type { SupabaseClient } from "@supabase/supabase-js";
import { sumarMeses } from "@/lib/finanzas/fechas";
import type { MesPrevision } from "@/lib/finanzas/prevision";
import type { Mes } from "@/lib/finanzas/tipos";

/**
 * Fotos de la previsión por mes: lo que el plan base preveía para cada mes antes de que pasara (ver la
 * migración 0022). Si la tabla todavía no existe, no hay fotos y la previsión sigue funcionando.
 */
export async function cargarFotos(supabase: SupabaseClient): Promise<Record<Mes, MesPrevision>> {
  const { data, error } = await supabase.from("fotos_prevision").select("mes, datos");
  if (error) {
    console.warn("No se pudieron leer las fotos de la previsión:", error.message);
    return {};
  }
  return Object.fromEntries((data as { mes: Mes; datos: MesPrevision }[]).map((f) => [f.mes, f.datos]));
}

/**
 * Guarda lo previsto del mes que viene (se pisa: queda lo último visto antes de que empiece) y, si todavía no
 * hay, lo del mes actual. Así, cuando un mes pasa, se puede comparar lo real con lo que se esperaba.
 */
export async function guardarFotos(
  supabase: SupabaseClient,
  hogarId: string,
  mesActual: Mes,
  plan: MesPrevision[],
  fotos: Record<Mes, MesPrevision>,
): Promise<void> {
  const fila = (mes: Mes) => {
    const datos = plan.find((m) => m.mes === mes);
    return datos && { hogar_id: hogarId, mes, datos, guardada: new Date().toISOString() };
  };
  const siguiente = fila(sumarMeses(mesActual, 1));
  const actual = fotos[mesActual] ? undefined : fila(mesActual);
  const filas = [siguiente, actual].filter((f) => f !== undefined);
  if (filas.length === 0) return;
  const { error } = await supabase.from("fotos_prevision").upsert(filas, { onConflict: "hogar_id,mes" });
  if (error) console.warn("No se pudieron guardar las fotos de la previsión:", error.message);
}
