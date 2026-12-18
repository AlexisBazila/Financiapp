import type { MesPrevision } from "./prevision";
import type { Centavos } from "./tipos";

/** Máximo recomendado: lo que se paga de deudas por mes no debería pasar el 30% de los ingresos. */
export const LIMITE_ENDEUDAMIENTO = 30;
/** Desde acá se avisa que se está cerca del límite. */
export const AVISO_ENDEUDAMIENTO = 25;

/**
 * - sano: por debajo del aviso.
 * - cerca: entre el aviso y el límite.
 * - alto: por encima del límite.
 * - sin-ingresos: hay cuotas pero no ingresos en el mes, no se puede calcular.
 * - sin-deudas: no hay cuotas en el mes.
 */
export type NivelEndeudamiento = "sano" | "cerca" | "alto" | "sin-ingresos" | "sin-deudas";

export interface Endeudamiento {
  /** Cuotas que se pagan en el mes: compras en cuotas (con el resumen que vence), préstamos y deudas. */
  cuotas: Centavos;
  /** Ingresos del mes sin la plata de préstamos recibidos. */
  ingresos: Centavos;
  /** cuotas / ingresos × 100; null si no hay ingresos. */
  porcentaje: number | null;
  nivel: NivelEndeudamiento;
  /** Cuánto más se podría pagar de cuotas por mes sin pasar el límite (negativo: cuánto se pasa). */
  margen: Centavos;
}

/**
 * Porcentaje de endeudamiento (relación cuota/ingreso) de un mes: lo que se paga de cuotas de deudas en el
 * mes sobre los ingresos del mes. Los gastos con tarjeta en un pago no cuentan (se pagan enteros al
 * vencimiento); sí las cuotas de las compras en cuotas, de los préstamos y de las deudas.
 */
export function endeudamientoDe(m: Pick<MesPrevision, "cuotasDelMes" | "ingresos" | "ingresosPrestamos">): Endeudamiento {
  const cuotas = m.cuotasDelMes;
  const ingresos = Math.max(0, m.ingresos - m.ingresosPrestamos);
  const margen = Math.round((ingresos * LIMITE_ENDEUDAMIENTO) / 100) - cuotas;
  if (ingresos === 0) {
    return { cuotas, ingresos, porcentaje: null, nivel: cuotas > 0 ? "sin-ingresos" : "sin-deudas", margen };
  }
  const porcentaje = (cuotas / ingresos) * 100;
  const nivel: NivelEndeudamiento =
    cuotas === 0
      ? "sin-deudas"
      : porcentaje > LIMITE_ENDEUDAMIENTO
        ? "alto"
        : porcentaje >= AVISO_ENDEUDAMIENTO
          ? "cerca"
          : "sano";
  return { cuotas, ingresos, porcentaje, nivel, margen };
}

/** "23,4 %" */
export function formatoPorcentaje(porcentaje: number): string {
  return `${porcentaje.toLocaleString("es-AR", { maximumFractionDigits: 1 })} %`;
}
