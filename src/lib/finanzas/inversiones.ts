// Inversiones: plazos de acreditación y resumen de lo aportado, retirado y ganado.

import type { Centavos, Cuenta, Fecha, Movimiento } from "./tipos";

export const CLASES_INVERSION = {
  fci: "Fondo común de inversión (FCI)",
  plazo_fijo: "Plazo fijo",
  cedear: "CEDEARs",
  accion: "Acciones",
  bono: "Bonos",
  obligacion_negociable: "Obligaciones negociables",
  caucion: "Caución",
  cripto: "Cripto",
  otro: "Otra",
} as const;

export type ClaseInversion = keyof typeof CLASES_INVERSION;

export const esClaseInversion = (valor: string): valor is ClaseInversion => Object.hasOwn(CLASES_INVERSION, valor);

export interface Inversion {
  /** La cuenta de la inversión (tipo "inversion", disponible no inmediato). */
  cuentaId: string;
  clase: ClaseInversion;
  /** La única cuenta desde la que puede entrar plata a la inversión. */
  cuentaDuenaId: string;
  /** Días que tarda en acreditarse un aporte. */
  plazoIngresoDias: number;
  /** Días que tarda en acreditarse un retiro (rescate) en la cuenta de destino. */
  plazoRetiroDias: number;
  /** Si los plazos son en días hábiles (sin sábados ni domingos) o corridos. */
  diasHabiles: boolean;
  notas?: string;
}

/**
 * La fecha `dias` días después de `fecha`. En días hábiles se saltean sábados y domingos (no feriados), y
 * si `fecha` cae un fin de semana se cuenta desde el lunes siguiente.
 */
export function sumarDias(fecha: Fecha, dias: number, habiles: boolean): Fecha {
  const d = new Date(`${fecha}T12:00:00Z`);
  const finDeSemana = () => d.getUTCDay() === 0 || d.getUTCDay() === 6;
  if (!habiles) {
    d.setUTCDate(d.getUTCDate() + dias);
    return d.toISOString().slice(0, 10);
  }
  while (finDeSemana()) d.setUTCDate(d.getUTCDate() + 1);
  for (let restan = dias; restan > 0; ) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (!finDeSemana()) restan--;
  }
  return d.toISOString().slice(0, 10);
}

export interface ResumenInversion {
  /** Transferencias que entraron a la inversión, en su moneda. */
  aportado: Centavos;
  /** Transferencias que salieron de la inversión, en su moneda. */
  retirado: Centavos;
  /** Ingresos menos egresos de la cuenta de la inversión (rendimientos, intereses, dividendos, pérdidas). */
  rendimientos: Centavos;
  /** Lo que todavía no se acreditó (planificado). */
  retirosEnCamino: Centavos;
  aportesEnCamino: Centavos;
}

/**
 * Lo aportado, retirado y ganado en la cuenta de una inversión, con los movimientos confirmados. Los
 * planificados (por ejemplo, un rescate que se acredita en dos días) van aparte, "en camino".
 */
export function resumirInversion(
  cuentaId: string,
  movimientos: Movimiento[],
  cuentas: Map<string, Cuenta>,
): ResumenInversion {
  const resumen: ResumenInversion = { aportado: 0, retirado: 0, rendimientos: 0, retirosEnCamino: 0, aportesEnCamino: 0 };
  const propia = cuentas.get(cuentaId);
  for (const m of movimientos) {
    const real = m.estado === "real";
    if (m.tipo === "transferencia" && m.cuentaDestinoId === cuentaId) {
      // Lo que llega, en la moneda de la inversión.
      const origen = cuentas.get(m.cuentaId);
      const llega = Math.round((m.monto * (origen?.cambio ?? 1)) / (propia?.cambio ?? 1));
      if (real) resumen.aportado += llega;
      else resumen.aportesEnCamino += llega;
    } else if (m.tipo === "transferencia" && m.cuentaId === cuentaId) {
      if (real) resumen.retirado += m.monto;
      else resumen.retirosEnCamino += m.monto;
    } else if (m.cuentaId === cuentaId && real) {
      resumen.rendimientos += m.tipo === "ingreso" ? m.monto : -m.monto;
    }
  }
  return resumen;
}

/** Rendimiento sobre lo invertido neto, en porcentaje; null si no hay nada invertido. */
export function porcentajeRendimiento(r: Pick<ResumenInversion, "aportado" | "retirado" | "rendimientos">, saldoInicial = 0) {
  const invertido = saldoInicial + r.aportado - r.retirado;
  return invertido > 0 ? (r.rendimientos / invertido) * 100 : null;
}
