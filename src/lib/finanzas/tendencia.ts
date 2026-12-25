import { mesesEntre } from "./fechas";
import type { MesPrevision } from "./prevision";
import type { Centavos, Mes } from "./tipos";

/** Lo que tenés menos lo que debés de tarjeta al cierre del mes. */
export const balanceDe = (m: MesPrevision): Centavos => m.disponible + m.disponible48h + m.reserva - m.deudaTarjetas;

/** Meses cerrados que se usan, como mucho, para la tendencia: los últimos seis. */
export const MESES_TENDENCIA = 6;
/** Con menos meses que estos, la tendencia es el promedio: con una recta de dos puntos cualquier salto la tuerce. */
export const MINIMO_PARA_RECTA = 3;

export interface Tendencia {
  /** Meses cerrados con datos reales en los que se basa (los últimos, hasta seis). */
  base: Mes[];
  metodo: "promedio" | "recta";
  /** Balance real al cierre del último mes de `base`: de ahí arranca la línea. */
  desde: { mes: Mes; balance: Centavos };
  /** Lo proyectado para cada mes pedido. */
  meses: { mes: Mes; ingresos: Centavos; egresos: Centavos; balance: Centavos }[];
}

/**
 * Recta que mejor pasa por los puntos (mínimos cuadrados): valor en el punto `x`. Con un solo punto, o todos
 * en el mismo x, es el promedio.
 */
function recta(valores: number[]): (x: number) => number {
  const n = valores.length;
  const mediaX = (n - 1) / 2;
  const mediaY = valores.reduce((a, b) => a + b, 0) / n;
  let arriba = 0;
  let abajo = 0;
  valores.forEach((y, x) => {
    arriba += (x - mediaX) * (y - mediaY);
    abajo += (x - mediaX) ** 2;
  });
  const pendiente = abajo ? arriba / abajo : 0;
  return (x) => mediaY + pendiente * (x - mediaX);
}

/**
 * Tendencia de los ingresos y gastos reales de los meses cerrados, proyectada a `proyectar`.
 *
 * Se toman los ingresos (sin la plata de préstamos, que no se repite) y los gastos reales de los últimos meses
 * terminados, antes de `mesActual`. Con tres meses o más se traza la recta que mejor pasa por ellos (si vienen
 * subiendo, sigue subiendo al mismo ritmo); con menos, se usa el promedio. El balance arranca del real al
 * cierre del último mes terminado y suma, mes a mes, ingresos menos gastos de la tendencia.
 *
 * `real` es la previsión solo con lo confirmado. Sin meses terminados con algo cargado, no hay tendencia.
 */
export function calcularTendencia(real: MesPrevision[], mesActual: Mes, proyectar: Mes[]): Tendencia | null {
  const cerrados = real.filter((m) => m.mes < mesActual);
  // Desde el primer mes con algo cargado: los meses vacíos del principio no son "cero ingresos".
  const primero = cerrados.findIndex((m) => m.ingresos || m.egresos);
  if (primero < 0) return null;
  const base = cerrados.slice(primero).slice(-MESES_TENDENCIA);
  const ultimo = base[base.length - 1];

  const metodo = base.length >= MINIMO_PARA_RECTA ? "recta" : "promedio";
  const ajustar = (valores: number[]) => {
    if (metodo === "recta") return recta(valores);
    const promedio = valores.reduce((a, b) => a + b, 0) / valores.length;
    return () => promedio;
  };
  const ingresos = ajustar(base.map((m) => m.ingresos - m.ingresosPrestamos));
  const egresos = ajustar(base.map((m) => m.egresos));

  let balance = balanceDe(ultimo);
  const meses = proyectar
    .filter((mes) => mes > ultimo.mes)
    .map((mes) => {
      // x del mes contando desde el primero de la base.
      const x = mesesEntre(base[0].mes, mes);
      const ing = Math.max(0, Math.round(ingresos(x)));
      const egr = Math.max(0, Math.round(egresos(x)));
      balance += ing - egr;
      return { mes, ingresos: ing, egresos: egr, balance };
    });

  return { base: base.map((m) => m.mes), metodo, desde: { mes: ultimo.mes, balance: balanceDe(ultimo) }, meses };
}
