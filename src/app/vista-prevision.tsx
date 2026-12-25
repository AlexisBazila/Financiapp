"use client";

import { Fragment, useMemo, useState } from "react";
import {
  AVISO_ENDEUDAMIENTO,
  endeudamientoDe,
  formatoPorcentaje,
  LIMITE_ENDEUDAMIENTO,
  type NivelEndeudamiento,
} from "@/lib/finanzas/endeudamiento";
import { aplicarEscenario } from "@/lib/finanzas/escenarios";
import { mesesEntre, nombreMes, sumarMeses } from "@/lib/finanzas/fechas";
import {
  calcularPrevision,
  type Celda,
  type Certeza,
  type DetalleItem,
  type MesPrevision,
} from "@/lib/finanzas/prevision";
import { balanceDe, calcularTendencia, MINIMO_PARA_RECTA, type Tendencia } from "@/lib/finanzas/tendencia";
import type { Datos, Escenario, Mes } from "@/lib/finanzas/tipos";
import { DetallePopup, type ContenidoDetalle } from "./detalle-popup";
import { pesos } from "./formato";
import { Ayuda, patrimonioDe, TOTALIZADORES } from "./totalizadores";

const BASE = "base";

/** Qué muestra la grilla: todo lo previsto, solo lo confirmado, o lo confirmado contra lo previsto. */
type Vista = "plan" | "real" | "comparar";
const VISTAS: { id: Vista; nombre: string }[] = [
  { id: "plan", nombre: "Planificado" },
  { id: "real", nombre: "Real" },
  { id: "comparar", nombre: "Real vs planificado" },
];

interface Props {
  datos: Datos;
  escenarios: Escenario[];
  /** Mes de los saldos iniciales: la previsión se calcula desde acá. */
  desde: Mes;
  meses: number;
  /** Primer mes que se muestra; por defecto, `desde`. */
  visibleDesde?: Mes;
  /** Mes actual: lo que resta de los presupuestos se prevé desde acá. */
  mesActual?: Mes;
  /** Fecha de hoy: lo que resta de un presupuesto con tarjeta no se prevé si su resumen ya cerró. */
  hoy?: string;
  /** Nombre (con emoji) de cada subcategoría, para el detalle de cada categoría. */
  subcategorias?: Record<string, string>;
  /** Lo que el plan base preveía para cada mes antes de que pasara, para comparar los meses pasados. */
  fotos?: Record<Mes, MesPrevision>;
}

const mayuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

/** Cuántos meses anteriores al actual se pueden mostrar; además, siempre "todos". */
const MESES_ANTES = [0, 1, 3, 6, 12];
const SIN_FOTOS: Record<Mes, MesPrevision> = {};

export function VistaPrevision({
  datos,
  escenarios: todos,
  desde,
  meses,
  visibleDesde = desde,
  mesActual,
  hoy,
  subcategorias = {},
  fotos = SIN_FOTOS,
}: Props) {
  const escenarios = useMemo(() => todos.filter((e) => e.estado === "activo"), [todos]);
  const [seleccionado, setSeleccionado] = useState(BASE);
  const [vista, setVista] = useState<Vista>("plan");
  // Meses anteriores al actual que se ven en la grilla y en el gráfico, para comparar lo real con lo previsto.
  const [mesesAntes, setMesesAntes] = useState(0);
  const anteriores = mesesEntre(desde, visibleDesde);
  const inicio = sumarMeses(visibleDesde, -Math.min(mesesAntes, anteriores));

  // Todos los meses, desde el de los saldos iniciales; lo que se muestra se recorta después.
  const todasPrevisiones = useMemo(() => {
    const opciones = { desde, meses, mesActual, hoy };
    const resultado: Record<string, MesPrevision[]> = { [BASE]: calcularPrevision(datos, opciones) };
    for (const e of escenarios) {
      resultado[e.id] = calcularPrevision(aplicarEscenario(datos, todos, e.id), opciones);
    }
    return resultado;
  }, [datos, todos, escenarios, desde, meses, mesActual, hoy]);
  // Solo lo confirmado: sin lo planificado, lo pendiente, lo que resta de presupuestos y objetivos ni
  // pagos automáticos. Es igual en todos los escenarios, que solo cambian lo planificado.
  const todoReal = useMemo(
    () => calcularPrevision(datos, { desde, meses, mesActual, hoy, estados: ["real"] }),
    [datos, desde, meses, mesActual, hoy],
  );
  // Del mes actual en adelante: el resumen, el endeudamiento y los escenarios miran hacia adelante.
  const previsiones = useMemo(
    () => Object.fromEntries(Object.entries(todasPrevisiones).map(([id, p]) => [id, p.filter((m) => m.mes >= visibleDesde)])),
    [todasPrevisiones, visibleDesde],
  );
  const real = todoReal.filter((m) => m.mes >= inicio);
  const realActual = todoReal.filter((m) => m.mes >= visibleDesde);

  // Lo planificado de un mes pasado ya es casi igual a lo real (lo confirmado reemplaza a lo previsto): para
  // compararlos se usa la foto de lo que se preveía antes de que pasara, si hay. Las fotos son del plan base.
  const conFoto = (m: MesPrevision): MesPrevision =>
    m.mes < visibleDesde && fotos[m.mes] ? { ...m, ...fotos[m.mes] } : m;
  const planMostrado = todasPrevisiones[seleccionado]
    .filter((m) => m.mes >= inicio)
    .map((m) => (seleccionado === BASE ? conFoto(m) : m));
  const pasadosSinFoto = planMostrado
    .filter((m) => m.mes < visibleDesde && (seleccionado !== BASE || !fotos[m.mes]))
    .map((m) => m.mes);

  const tendencia = useMemo(
    () =>
      calcularTendencia(
        todoReal,
        mesActual ?? visibleDesde,
        todoReal.map((m) => m.mes),
      ),
    [todoReal, mesActual, visibleDesde],
  );

  // Último mes con algo confirmado (por ejemplo, compras con tarjeta del período que cierra el mes que
  // viene): hasta ahí hay datos reales para mostrar.
  const hastaReal = realActual.reduce(
    (ultimo, m) => (m.ingresos || m.egresos || m.consumoTarjetas ? (m.mes > ultimo ? m.mes : ultimo) : ultimo),
    mesActual ?? visibleDesde,
  );

  const prevision = previsiones[seleccionado];
  const nombresCuentas = useMemo(() => Object.fromEntries(datos.cuentas.map((c) => [c.id, c.nombre])), [datos.cuentas]);
  const opciones = [{ id: BASE, nombre: "Plan base" }, ...escenarios];

  return (
    <div className="flex flex-col gap-8">
      {escenarios.length > 0 && (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Escenario">
          {opciones.map((o) => (
            <button
              key={o.id}
              role="tab"
              aria-selected={o.id === seleccionado}
              onClick={() => setSeleccionado(o.id)}
              className={`rounded-full border px-4 py-1.5 text-sm transition-colors ${
                o.id === seleccionado
                  ? "border-foreground bg-foreground text-background"
                  : "border-black/15 hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
              }`}
            >
              {o.nombre}
            </button>
          ))}
        </div>
      )}

      <Resumen mes={prevision[0]} real={realActual[0]} />
      <IndicadorEndeudamiento prevision={prevision} />
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Qué ver">
          {VISTAS.map((v) => (
            <button
              key={v.id}
              role="tab"
              aria-selected={v.id === vista}
              onClick={() => setVista(v.id)}
              className={`rounded-lg border px-3 py-1.5 text-sm transition-colors ${
                v.id === vista
                  ? "border-sky-600 bg-sky-600 text-white"
                  : "border-black/15 hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
              }`}
            >
              {v.nombre}
            </button>
          ))}
          {anteriores > 0 && (
            <label className="flex items-center gap-1.5 text-sm">
              Meses anteriores
              <select
                value={mesesAntes}
                onChange={(e) => setMesesAntes(Number(e.target.value))}
                className="rounded-lg border border-black/15 bg-background px-2 py-1.5 text-sm dark:border-white/20"
              >
                {[...MESES_ANTES.filter((n) => n < anteriores), anteriores].map((n) => (
                  <option key={n} value={n}>
                    {n === 0 ? "Ninguno" : n === anteriores ? `Todos (desde ${nombreMes(desde)})` : n}
                  </option>
                ))}
              </select>
            </label>
          )}
          <span className="text-xs text-black/60 dark:text-white/60">
            {vista === "plan"
              ? "Todo lo previsto: lo confirmado más ingresos y gastos programados, cuotas, presupuestos y objetivos de ahorro."
              : vista === "real"
                ? "Solo lo confirmado y conciliado: cómo están y estuvieron las cuentas de verdad."
                : "Arriba lo real, abajo lo planificado: cómo va cada mes contra el plan."}
          </span>
        </div>
        {inicio < visibleDesde && (
          <p className="text-xs text-black/60 dark:text-white/60">
            En los meses pasados, lo planificado es lo que la previsión esperaba antes de que empezara cada mes (se
            guarda solo al abrir esta pantalla).
            {pasadosSinFoto.length > 0 &&
              (seleccionado === BASE
                ? ` ${mayuscula(pasadosSinFoto.map(nombreMes).join(", "))} no ${pasadosSinFoto.length === 1 ? "tiene" : "tienen"} esa foto guardada (la función es nueva): ahí lo planificado está recalculado con lo que pasó y queda casi igual a lo real.`
                : " En un escenario no hay fotos: lo planificado de los meses pasados está recalculado y queda casi igual a lo real.")}
          </p>
        )}
        <Grilla
          prevision={
            vista === "plan" ? planMostrado : vista === "real" ? real.filter((m) => m.mes <= hastaReal) : real
          }
          plan={vista === "comparar" ? planMostrado : undefined}
          hastaReal={hastaReal}
          subcategorias={subcategorias}
          cuentas={nombresCuentas}
          conEndeudamiento={vista === "plan"}
        />
      </div>
      <Balance plan={planMostrado} real={real} hastaReal={hastaReal} tendencia={tendencia} sinFoto={pasadosSinFoto} />
      {escenarios.length > 0 && <Comparacion previsiones={previsiones} opciones={opciones} />}
    </div>
  );
}

function Resumen({ mes, real }: { mes: MesPrevision; real: MesPrevision }) {
  // Las deudas se muestran en negativo, para leerlas igual que los saldos. Arriba lo real (lo que hay en
  // las cuentas con lo confirmado) y abajo cómo queda al cierre del mes con lo planificado.
  const tarjetas = [
    { ...TOTALIZADORES.patrimonio, valor: patrimonioDe },
    { ...TOTALIZADORES.disponible, valor: (m: MesPrevision) => m.disponible },
    { ...TOTALIZADORES.noInmediato, valor: (m: MesPrevision) => m.disponible48h },
    { ...TOTALIZADORES.reserva, valor: (m: MesPrevision) => m.reserva },
    { ...TOTALIZADORES.deudaTarjetas, valor: (m: MesPrevision) => -m.deudaTarjetas, nota: "resúmenes por pagar" },
    {
      ...TOTALIZADORES.deudaCuotas,
      valor: (m: MesPrevision) => -m.deudaCuotas,
      nota: `$ ${pesos(mes.cuotasDelMes)} se pagan este mes`,
    },
    { ...TOTALIZADORES.deudas, valor: (m: MesPrevision) => -m.deudasPendientes },
  ];
  return (
    <section>
      <h2 className="mb-3 text-sm text-black/60 dark:text-white/60">
        Real hoy y planificado al cierre de {nombreMes(mes.mes)}
        {mes.pendientes > 0 && (
          <span className="text-amber-600"> · {mes.pendientes} movimientos por confirmar (montos estimados)</span>
        )}
        {mes.impagoTarjetas > 0 && (
          <span className="text-red-600"> · $ {pesos(mes.impagoTarjetas)} de tarjeta vencido sin pagar</span>
        )}
      </h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
        {tarjetas.map((t) => {
          const hoy = t.valor(real);
          const plan = t.valor(mes);
          const cambio = plan - hoy;
          return (
            <div key={t.titulo} className="rounded-xl border border-black/10 p-4 dark:border-white/15" title={t.ayuda}>
              <div className="flex items-center gap-1 text-sm text-black/60 dark:text-white/60">
                {t.titulo}
                <Ayuda texto={t.ayuda} />
              </div>
              <div
                className={`mt-1 text-xl font-semibold tabular-nums ${
                  hoy < 0 ? "text-red-600 dark:text-red-400" : hoy > 0 ? "text-green-700 dark:text-green-400" : ""
                }`}
                title="Real: con lo confirmado"
              >
                {conSigno(hoy)}
              </div>
              <div className="mt-1 text-sm tabular-nums text-sky-700 dark:text-sky-400" title="Planificado al cierre del mes">
                plan {conSigno(plan)}
                {cambio !== 0 && (
                  <span className="ml-1 text-xs">
                    ({cambio > 0 ? "+" : "−"}
                    {pesos(Math.abs(cambio))})
                  </span>
                )}
              </div>
              <div className="text-xs text-black/50 dark:text-white/50">{t.nota}</div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

const AYUDA_ENDEUDAMIENTO = `Porcentaje de endeudamiento: lo que pagás en el mes de cuotas (compras en cuotas, préstamos y deudas) sobre tus ingresos del mes, sin contar la plata de un préstamo como ingreso. Lo recomendable es no pasar el ${LIMITE_ENDEUDAMIENTO}%. Lo que comprás con tarjeta en un pago no cuenta, porque se paga entero al vencimiento.`;

const TONO_NIVEL: Record<NivelEndeudamiento, string> = {
  sano: "text-green-700 dark:text-green-400",
  cerca: "text-amber-600 dark:text-amber-400",
  alto: "text-red-600 dark:text-red-400",
  "sin-ingresos": "text-red-600 dark:text-red-400",
  "sin-deudas": "",
};

const BARRA_NIVEL: Record<NivelEndeudamiento, string> = {
  sano: "bg-green-600",
  cerca: "bg-amber-500",
  alto: "bg-red-600",
  "sin-ingresos": "bg-red-600",
  "sin-deudas": "bg-green-600",
};

/**
 * Porcentaje de endeudamiento del mes (cuotas / ingresos) con una barra hasta el límite recomendado, y el
 * próximo mes en que baja del límite si ahora está por encima.
 */
function IndicadorEndeudamiento({ prevision }: { prevision: MesPrevision[] }) {
  const mes = prevision[0];
  const e = endeudamientoDe(mes);
  // La escala llega al doble del límite, para que el límite quede en el medio.
  const escala = LIMITE_ENDEUDAMIENTO * 2;
  const ancho = Math.min(100, ((e.porcentaje ?? (e.cuotas > 0 ? escala : 0)) / escala) * 100);
  const pasado = e.nivel === "alto" || e.nivel === "sin-ingresos";
  const bajaEn = pasado
    ? prevision.slice(1).find((m) => {
        const n = endeudamientoDe(m).nivel;
        return n !== "alto" && n !== "sin-ingresos";
      })
    : undefined;
  const maximo = prevision.reduce<{ mes: Mes; porcentaje: number } | null>((max, m) => {
    const p = endeudamientoDe(m).porcentaje;
    return p !== null && (!max || p > max.porcentaje) ? { mes: m.mes, porcentaje: p } : max;
  }, null);

  return (
    <section className="rounded-xl border border-black/10 p-4 dark:border-white/15" title={AYUDA_ENDEUDAMIENTO}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="flex items-center gap-1 text-sm text-black/60 dark:text-white/60">
          Endeudamiento de {nombreMes(mes.mes)}
          <Ayuda texto={AYUDA_ENDEUDAMIENTO} />
        </h2>
        <span className={`text-xl font-semibold tabular-nums ${TONO_NIVEL[e.nivel]}`}>
          {e.porcentaje === null ? (e.cuotas > 0 ? "sin ingresos" : "0 %") : formatoPorcentaje(e.porcentaje)}
        </span>
        <span className="text-sm text-black/60 dark:text-white/60">
          $ {pesos(e.cuotas)} de cuotas sobre $ {pesos(e.ingresos)} de ingresos · máximo recomendado {LIMITE_ENDEUDAMIENTO}%
        </span>
      </div>
      <div
        className="relative mt-3 h-2 rounded-full bg-black/10 dark:bg-white/15"
        role="meter"
        aria-label="Porcentaje de endeudamiento"
        aria-valuemin={0}
        aria-valuemax={escala}
        aria-valuenow={Math.round(e.porcentaje ?? 0)}
      >
        <div className={`h-2 rounded-full ${BARRA_NIVEL[e.nivel]}`} style={{ width: `${ancho}%` }} />
        <div
          className="absolute -top-1 h-4 border-l-2 border-dashed border-foreground/60"
          style={{ left: `${(AVISO_ENDEUDAMIENTO / escala) * 100}%` }}
          aria-hidden
        />
        <div className="absolute -top-1 left-1/2 h-4 border-l-2 border-foreground" aria-hidden />
      </div>
      <p className={`mt-2 text-sm ${pasado ? "text-red-600 dark:text-red-400" : "text-black/60 dark:text-white/60"}`}>
        {e.nivel === "sin-ingresos"
          ? `Este mes hay cuotas pero no hay ingresos cargados.`
          : pasado
            ? `Te pasás del ${LIMITE_ENDEUDAMIENTO}% por $ ${pesos(-e.margen)} de cuota. ${
                bajaEn ? `Con lo previsto, baja del límite en ${nombreMes(bajaEn.mes)}.` : "Con lo previsto, no baja del límite en la previsión."
              }`
            : e.cuotas > 0
              ? `Podrías sumar hasta $ ${pesos(e.margen)} de cuota por mes sin pasar el ${LIMITE_ENDEUDAMIENTO}%.`
              : "Este mes no hay cuotas que pagar."}
        {maximo && maximo.porcentaje > LIMITE_ENDEUDAMIENTO && maximo.mes !== mes.mes && (
          <span className="text-black/60 dark:text-white/60">
            {" "}
            El mes más alto de la previsión es {nombreMes(maximo.mes)} con {formatoPorcentaje(maximo.porcentaje)}.
          </span>
        )}
      </p>
    </section>
  );
}

/** "$ 1.234" o "−$ 1.234". */
function conSigno(centavos: number): string {
  return `${centavos < 0 ? "−" : ""}$ ${pesos(Math.abs(centavos))}`;
}

type PorCategoria = "ingresosPorCategoria" | "cuentasPorCategoria" | "tarjetaPorCategoria";
const CLAVES: Record<"ingreso" | "egreso" | "tarjeta", PorCategoria> = {
  ingreso: "ingresosPorCategoria",
  egreso: "cuentasPorCategoria",
  tarjeta: "tarjetaPorCategoria",
};

function categorias(prevision: MesPrevision[], clave: PorCategoria) {
  const todas = new Set(prevision.flatMap((m) => Object.keys(m[clave])));
  const total = (c: string) => prevision.reduce((s, m) => s + (m[clave][c] ?? 0), 0);
  return [...todas].sort((a, b) => total(b) - total(a));
}

/** Verde para ingresos y rojo para gastos: más claro si no está confirmado, más oscuro si ya se concilió. */
const TONOS: Record<"ingreso" | "egreso", Record<Certeza, string>> = {
  ingreso: {
    planificado: "text-green-600/60 dark:text-green-400/60",
    real: "text-green-700 dark:text-green-400",
    conciliado: "font-semibold text-green-800 dark:text-green-300",
  },
  egreso: {
    planificado: "text-red-500/60 dark:text-red-400/60",
    real: "text-red-600 dark:text-red-400",
    conciliado: "font-semibold text-red-800 dark:text-red-300",
  },
};
/** Grupos de la grilla que se pliegan para ver solo sus totales. */
const GRUPOS = ["cuentas", "ahorro", "tarjetas", "presupuestos"] as const;
type Grupo = (typeof GRUPOS)[number];

const MARCA_CUOTAS = "rounded ring-1 ring-inset ring-violet-400/70 dark:ring-violet-400/50";

const MARCA_CUOTA_DETALLE = "rounded ring-1 ring-inset ring-amber-400";

function Grilla({
  prevision,
  plan,
  hastaReal,
  subcategorias,
  cuentas,
  conEndeudamiento = false,
}: {
  prevision: MesPrevision[];
  /** Para comparar: lo planificado de cada mes, que se muestra debajo de lo de `prevision`. */
  plan?: MesPrevision[];
  /** Al comparar, los meses posteriores no tienen nada real todavía: solo se muestra lo planificado. */
  hastaReal?: Mes;
  subcategorias: Record<string, string>;
  /** Nombre de cada cuenta, para el detalle. */
  cuentas: Record<string, string>;
  /**
   * Filas del porcentaje de endeudamiento. Solo con lo planificado: con lo real, los ingresos que todavía no
   * entraron harían subir el porcentaje.
   */
  conEndeudamiento?: boolean;
}) {
  const [detalle, setDetalle] = useState<ContenidoDetalle | null>(null);
  // Los grupos arrancan plegados: se ven solo sus totales, y se despliegan para ver el detalle.
  const [plegados, setPlegados] = useState<Set<Grupo>>(() => new Set(GRUPOS));
  const alternarGrupo = (grupo: Grupo) =>
    setPlegados((actual) => {
      const nuevo = new Set(actual);
      if (nuevo.has(grupo)) nuevo.delete(grupo);
      else nuevo.add(grupo);
      return nuevo;
    });
  const abierto = (grupo: Grupo) => !plegados.has(grupo);
  const sinReal = (m: MesPrevision) => Boolean(plan && hastaReal && m.mes > hastaReal);
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set());
  const alternar = (clave: string) =>
    setAbiertas((actual) => {
      const nuevo = new Set(actual);
      if (nuevo.has(clave)) nuevo.delete(clave);
      else nuevo.add(clave);
      return nuevo;
    });
  const ingresos = categorias(plan ?? prevision, "ingresosPorCategoria");
  const egresos = categorias(plan ?? prevision, "cuentasPorCategoria");
  const enTarjeta = categorias(plan ?? prevision, "tarjetaPorCategoria");
  const hayTarjetas = (plan ?? prevision).some((m) => m.consumoTarjetas || m.venceTarjetas || m.impagoTarjetas);
  /** Al comparar, lo planificado del mes `i` debajo del valor. */
  const debajo = (valor: (m: MesPrevision) => number, i: number) =>
    plan && (
      <div className="text-[11px] font-normal text-sky-700/80 dark:text-sky-400/80" title="Planificado">
        {valor(plan[i]) === 0 ? "–" : pesos(valor(plan[i]))}
      </div>
    );
  const hayRetiros =
    (plan ?? prevision).some((m) => m.retirosAhorro !== 0) || prevision.some((m) => m.retirosAhorro !== 0);
  const hayNoContables =
    (plan ?? prevision).some((m) => m.noContables !== 0) || prevision.some((m) => m.noContables !== 0);
  const hayAportesSueltos =
    (plan ?? prevision).some((m) => m.aportesSueltos !== 0) || prevision.some((m) => m.aportesSueltos !== 0);
  /** Lo que hay en las cuentas de ahorro e inversión (reserva y no inmediatas) al cierre del mes. */
  const ahorrado = (m: MesPrevision) => m.reserva + m.disponible48h;
  const hayAhorrado = (plan ?? prevision).some((m) => ahorrado(m) !== 0) || prevision.some((m) => ahorrado(m) !== 0);
  const presupuestos = [
    ...new Map((plan ?? prevision).flatMap((m) => m.presupuestos).map((p) => [p.id, p.nombre])),
  ];
  const objetivos = [
    ...new Map(
      (plan ?? prevision).flatMap((m) => m.objetivos).map((o) => [o.id, `${o.icono ? `${o.icono} ` : ""}${o.nombre}`]),
    ),
  ];

  const celda = "px-3 py-1.5 text-right tabular-nums whitespace-nowrap";
  const primera = "sticky left-0 z-10 bg-background px-3 py-1.5 text-left whitespace-nowrap";

  const fila = (
    titulo: string,
    valor: (m: MesPrevision) => number,
    clase = "",
    tono?: (v: number, i: number) => string,
    abrir?: () => void,
  ) => (
    <tr key={titulo} className={clase}>
      <th scope="row" className={`${primera} font-normal`}>
        {abrir ? (
          <button type="button" onClick={abrir} className="text-left hover:underline" title="Ver el detalle">
            {titulo}
          </button>
        ) : (
          titulo
        )}
      </th>
      {prevision.map((m, i) => {
        const v = valor(m);
        return (
          <td key={m.mes} className={`${celda} ${tono ? tono(v, i) : v < 0 ? "text-red-600" : ""}`}>
            {sinReal(m) ? "" : v === 0 ? "–" : pesos(v)}
            {debajo(valor, i)}
          </td>
        );
      })}
    </tr>
  );
  const filaCategoria = (tipo: "ingreso" | "egreso" | "tarjeta", c: string) => {
    const clave = CLAVES[tipo];
    const tono = tipo === "ingreso" ? "ingreso" : "egreso";
    const grupo = `${tipo}:${c}`;
    const conDetalle = prevision.some((m) => (m.detalle[grupo]?.length ?? 0) > 0);
    const abierta = abiertas.has(grupo);
    return (
      <Fragment key={grupo}>
      <tr>
        <th scope="row" className={`${primera} font-normal`}>
          {conDetalle ? (
            <span className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => alternar(grupo)}
                aria-expanded={abierta}
                aria-label={abierta ? `Plegar ${c}` : `Desplegar ${c}`}
                className="w-3 text-xs text-black/50 dark:text-white/50"
              >
                {abierta ? "▾" : "▸"}
              </button>
              <button
                type="button"
                onClick={() =>
                  setDetalle({
                    titulo: c,
                    meses: prevision.map((m) => ({
                      mes: m.mes,
                      movimientos: (m.detalle[grupo] ?? []).flatMap((item) => item.movimientos),
                    })),
                  })
                }
                className="text-left hover:underline"
                title="Ver las transacciones"
              >
                {c}
              </button>
            </span>
          ) : (
            <span className="pl-[1.125rem]">{c}</span>
          )}
        </th>
        {prevision.map((m, i) => {
          const v = m[clave][c] ?? 0;
          const info: Celda | undefined = m.celdas[`${tipo}:${c}`];
          return (
            <td key={m.mes} className={`${celda} ${info ? TONOS[tono][info.certeza] : ""}`}>
              {!sinReal(m) && (
                <span className={info?.cuotas ? `${MARCA_CUOTAS} px-1.5 py-0.5` : ""}>{v === 0 ? "–" : pesos(v)}</span>
              )}
              {debajo((x) => x[clave][c] ?? 0, i)}
            </td>
          );
        })}
      </tr>
      {abierta && filasDetalle(tono, grupo)}
      </Fragment>
    );
  };

  /** Cada compra, cuota o movimiento de una categoría, agrupados por subcategoría. */
  const filasDetalle = (tipo: "ingreso" | "egreso", grupo: string) => {
    const porClave = new Map<string, { item: DetalleItem; meses: Map<Mes, DetalleItem> }>();
    for (const m of prevision) {
      for (const item of m.detalle[grupo] ?? []) {
        const fila = porClave.get(item.clave) ?? { item, meses: new Map() };
        fila.meses.set(m.mes, item);
        porClave.set(item.clave, fila);
      }
    }
    const nombreSub = (item: DetalleItem) => (item.categoriaId && subcategorias[item.categoriaId]) || "";
    const total = (f: { meses: Map<Mes, DetalleItem> }) => [...f.meses.values()].reduce((s, i) => s + i.monto, 0);
    const filas = [...porClave.values()].sort(
      (a, b) => nombreSub(a.item).localeCompare(nombreSub(b.item), "es") || total(b) - total(a),
    );
    const subs = [...new Set(filas.map((f) => nombreSub(f.item)))];
    const sangria = "pl-9 text-xs";

    return subs.flatMap((sub) => {
      const delSub = filas.filter((f) => nombreSub(f.item) === sub);
      const subtotal =
        subs.length > 1 && sub ? (
          <tr key={`${grupo}:sub:${sub}`} className="bg-black/[0.02] dark:bg-white/[0.03]">
            <th scope="row" className={`${primera} ${sangria} font-medium`}>
              {sub}
            </th>
            {prevision.map((m) => {
              const v = delSub.reduce((s, f) => s + (f.meses.get(m.mes)?.monto ?? 0), 0);
              return (
                <td key={m.mes} className={`${celda} text-xs font-medium`}>
                  {v === 0 ? "–" : pesos(v)}
                </td>
              );
            })}
          </tr>
        ) : null;
      return [
        subtotal,
        ...delSub.map((f) => (
          <tr key={`${grupo}:${f.item.clave}`} className="bg-black/[0.02] dark:bg-white/[0.03]">
            <th scope="row" className={`${primera} ${sangria} font-normal`}>
              <button
                type="button"
                onClick={() =>
                  setDetalle({
                    titulo: f.item.nombre,
                    meses: prevision.map((m) => ({ mes: m.mes, movimientos: f.meses.get(m.mes)?.movimientos ?? [] })),
                  })
                }
                className={`text-left hover:underline ${subs.length > 1 && sub ? "pl-3" : ""}`}
                title="Ver las transacciones"
              >
                {f.item.nombre}
              </button>
              {sub && subs.length === 1 && <span className="ml-1.5 text-black/50 dark:text-white/50">· {sub}</span>}
            </th>
            {prevision.map((m) => {
              const item = f.meses.get(m.mes);
              return (
                <td key={m.mes} className={`${celda} text-xs ${item ? TONOS[tipo][item.certeza] : ""}`}>
                  {item ? (
                    <span
                      title={item.cuota ? `Cuota ${item.cuota}` : undefined}
                      className={item.cuota ? `${MARCA_CUOTA_DETALLE} px-1.5 py-0.5` : ""}
                    >
                      {item.cuota && <span className="mr-1 opacity-70">{item.cuota}</span>}
                      {pesos(item.monto)}
                    </span>
                  ) : (
                    "–"
                  )}
                </td>
              );
            })}
          </tr>
        )),
      ];
    });
  };
  /** Título de una sección; con `grupo`, se toca para desplegar o plegar su detalle. */
  const separador = (titulo: string, grupo?: Grupo) => (
    <tr key={`sep-${titulo}`}>
      {/* El título va en la primera columna, que queda fija: así se lee aunque la tabla esté corrida. */}
      <th
        className={`${primera} max-w-0 overflow-visible pt-4 text-xs font-semibold uppercase tracking-wide text-black/50 dark:text-white/50`}
      >
        {grupo ? (
          <button
            type="button"
            onClick={() => alternarGrupo(grupo)}
            aria-expanded={!plegados.has(grupo)}
            className="flex items-center gap-1.5 uppercase hover:text-foreground"
            title={plegados.has(grupo) ? "Ver el detalle" : "Ver solo los totales"}
          >
            <span className="w-3 text-left">{plegados.has(grupo) ? "▸" : "▾"}</span>
            {titulo}
          </button>
        ) : (
          titulo
        )}
      </th>
      <td colSpan={prevision.length} />
    </tr>
  );
  const total = "border-t border-black/10 font-semibold dark:border-white/15";
  const verde = () => "text-green-700 dark:text-green-400";
  const rojo = () => "text-red-700 dark:text-red-400";
  const azul = () => "text-sky-700 dark:text-sky-400";
  const signo = (v: number) => (v < 0 ? "text-red-600" : v > 0 ? "text-green-700 dark:text-green-400" : "");

  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold">Previsión mes a mes</h2>
      {detalle && <DetallePopup contenido={detalle} cuentas={cuentas} alCerrar={() => setDetalle(null)} />}
      {/* Con alto máximo y scroll propio: los encabezados quedan fijos al bajar y la barra horizontal queda
          siempre a la vista, abajo de la tabla. */}
      <div className="max-h-[calc(100dvh-8rem)] overflow-auto overscroll-contain rounded-xl border border-black/10 dark:border-white/15">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-20 bg-background shadow-[0_1px_0_rgb(0_0_0/0.1)] dark:shadow-[0_1px_0_rgb(255_255_255/0.15)]">
            <tr>
              <th className={`${primera} z-30 font-semibold`}>Concepto</th>
              {prevision.map((m) => (
                <th key={m.mes} className={`${celda} bg-background font-semibold`}>
                  {nombreMes(m.mes)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {separador("Ingresos")}
            {fila(
              "↪ Sobrante del mes anterior",
              (m: MesPrevision) => m.sobranteAnterior,
              "italic",
              signo,
            )}
            {ingresos.map((c) => filaCategoria("ingreso", c))}
            {fila(
              "Total ingresos",
              (m: MesPrevision) => m.ingresos,
              total,
              verde,
            )}
            {hayRetiros &&
              fila(
                "↩ Sacado de ahorro",
                (m: MesPrevision) => m.retirosAhorro,
                "italic",
                azul,
              )}
            {hayNoContables &&
              fila(
                "⇄ Cuentas no contables",
                (m: MesPrevision) => m.noContables,
                "italic",
                signo,
              )}
            <tr className={total}>
              <th
                scope="row"
                className={primera}
                title="Toda la plata con la que contás en el mes: lo que sobró del mes anterior, los ingresos y lo que sacaste de ahorro"
              >
                Total activos
                <div className="text-xs font-normal text-black/50 dark:text-white/50">
                  sobrante anterior + ingresos{hayRetiros ? " + sacado de ahorro" : ""}
                  {hayNoContables ? " ± cuentas no contables" : ""}
                </div>
              </th>
              {prevision.map((m, i) => (
                <td key={m.mes} className={`${celda} ${signo(m.totalActivos)}`}>
                  {sinReal(m) ? "" : m.totalActivos === 0 ? "–" : pesos(m.totalActivos)}
                  {debajo((x) => x.totalActivos, i)}
                </td>
              ))}
            </tr>
            {separador("Gastos de las cuentas · débito, efectivo y billeteras", "cuentas")}
            {abierto("cuentas") && egresos.map((c) => filaCategoria("egreso", c))}
            {fila(
              "Subtotal gastos",
              (m: MesPrevision) => m.egresosCuentas,
              total,
              rojo,
            )}
            {hayTarjetas && (
              <tr>
                <th scope="row" className={`${primera} font-normal`} title="El resumen de la tarjeta que vence este mes: lo comprado el mes anterior">
                  ↘ Deuda TC período anterior
                </th>
                {prevision.map((m, i) => (
                  <td key={m.mes} className={`${celda} text-red-700 dark:text-red-400`}>
                    {sinReal(m) ? "" : m.venceTarjetas === 0 ? "–" : pesos(m.venceTarjetas)}
                    {debajo((x) => x.venceTarjetas, i)}
                  </td>
                ))}
              </tr>
            )}
            {hayTarjetas &&
              fila(
                "Total gastos del mes",
                (m: MesPrevision) => m.gastosDelMes,
                total,
                rojo,
              )}
            {fila(
              "Resultado del mes",
              (m: MesPrevision) => m.resultado,
              total,
              signo,
            )}
            {(objetivos.length > 0 || hayAportesSueltos || hayAhorrado) && (
              <>
                {separador("Ahorro e inversión", "ahorro")}
                {hayAhorrado && (
                  <tr>
                    <th
                      scope="row"
                      className={primera}
                      title="Lo que queda en las cuentas de ahorro e inversión (reserva y no inmediatas) al cierre de cada mes: lo del mes anterior, más lo que ahorrás y los rendimientos, menos lo que sacás"
                    >
                      Ahorro acumulado
                      <div className="text-xs font-normal text-black/50 dark:text-white/50">
                        saldo de ahorro al cierre: anterior + ahorro{hayRetiros ? " − sacado de ahorro" : ""}
                      </div>
                    </th>
                    {prevision.map((m, i) => (
                      <td key={m.mes} className={`${celda} font-semibold ${ahorrado(m) < 0 ? "text-red-600" : azul()}`}>
                        {sinReal(m) ? "" : ahorrado(m) === 0 ? "–" : pesos(ahorrado(m))}
                        {debajo(ahorrado, i)}
                      </td>
                    ))}
                  </tr>
                )}
                {fila(
                  "Total ahorro del mes",
                  (m: MesPrevision) => m.ahorroDelMes,
                  "font-semibold",
                  azul,
                )}
                {abierto("ahorro") && objetivos.map(([id, nombre]) => {
                  const de = (m: MesPrevision) => m.objetivos.find((o) => o.id === id);
                  return (
                    <Fragment key={id}>
                      {fila(
                        nombre,
                        (m: MesPrevision) => de(m)?.objetivo ?? 0,
                        "bg-sky-50 font-semibold dark:bg-sky-500/10",
                        azul,
                      )}
                      {fila(
                        "· hecho",
                        (m: MesPrevision) => de(m)?.hecho ?? 0,
                        "",
                        azul,
                      )}
                    </Fragment>
                  );
                })}
                {abierto("ahorro") &&
                  hayAportesSueltos &&
                  fila(
                    "Otros ingresos a ahorro",
                    (m: MesPrevision) => m.aportesSueltos,
                    "bg-sky-50 font-semibold dark:bg-sky-500/10",
                    azul,
                  )}
              </>
            )}
            <tr className="border-t-2 border-black/20 dark:border-white/25">
              <th scope="row" className={`${primera} py-2.5`}>
                <div className="text-base font-bold">Resto</div>
                <div className="text-xs font-normal text-black/50 dark:text-white/50">
                  total activos − gastos del mes − ahorro · pasa al mes siguiente
                </div>
              </th>
              {prevision.map((m, i) => (
                <td
                  key={m.mes}
                  className={`${celda} py-2.5 text-base font-bold ${
                    m.resto < 0
                      ? "bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-400"
                      : "bg-green-50 text-green-700 dark:bg-green-500/10 dark:text-green-400"
                  }`}
                  title={m.resto < 0 ? "Faltó: queda como deuda para el mes siguiente" : "Sobró sin asignar"}
                >
                  {sinReal(m) ? "" : m.resto === 0 ? "–" : `${m.resto < 0 ? "−" : ""}${pesos(Math.abs(m.resto))}`}
                  {debajo((x) => x.resto, i)}
                </td>
              ))}
            </tr>
            {hayTarjetas && (
              <>
                {separador("Tarjetas de crédito · lo del mes se paga el mes siguiente", "tarjetas")}
                {abierto("tarjetas") && enTarjeta.map((c) => filaCategoria("tarjeta", c))}
                {fila(
                  "Total mensual TC",
                  (m: MesPrevision) => m.consumoTarjetas,
                  `${total} bg-amber-50 dark:bg-amber-500/10`,
                  () => "text-amber-700 dark:text-amber-400",
                )}
                {prevision.some((m) => m.impagoTarjetas > 0) &&
                  fila(
                    "Vencido sin pagar",
                    (m: MesPrevision) => -m.impagoTarjetas,
                    "font-semibold",
                  )}
              </>
            )}
            {presupuestos.length > 0 && (
              <>
                {separador("Presupuestos", "presupuestos")}
                {fila(
                  "Total presupuestos",
                  (m: MesPrevision) => m.presupuestos.reduce((s, p) => s + p.monto, 0),
                  "font-semibold",
                )}
                {fila(
                  "· gastado",
                  (m: MesPrevision) => m.presupuestos.reduce((s, p) => s + p.gastado, 0),
                  "",
                  rojo,
                )}
                {fila(
                  "· resto",
                  (m: MesPrevision) => m.presupuestos.reduce((s, p) => s + p.resto, 0),
                  "",
                  signo,
                )}
              </>
            )}
            {abierto("presupuestos") && presupuestos.map(([id, nombre]) => {
              const de = (m: MesPrevision) => m.presupuestos.find((p) => p.id === id);
              return (
                <Fragment key={id}>
                  {fila(
                    `${nombre} (presupuesto)`,
                    (m: MesPrevision) => de(m)?.monto ?? 0,
                    // Una línea arriba de cada presupuesto, para ver dónde termina el anterior.
                    "font-semibold [&>*]:border-t [&>*]:border-black/15 [&>*]:pt-3 dark:[&>*]:border-white/20",
                    undefined,
                    () =>
                      setDetalle({
                        titulo: `${nombre} (presupuesto)`,
                        meses: prevision.flatMap((m) => {
                          const p = de(m);
                          return p
                            ? [
                                {
                                  mes: m.mes,
                                  movimientos: p.movimientos,
                                  resumen: `Presupuesto $ ${pesos(p.monto)} · gastado $ ${pesos(p.gastado)} · ${
                                    p.resto < 0 ? `te pasaste $ ${pesos(-p.resto)}` : `resta $ ${pesos(p.resto)}`
                                  }`,
                                },
                              ]
                            : [];
                        }),
                      }),
                  )}
                  {fila(
                    "· gastado",
                    (m: MesPrevision) => de(m)?.gastado ?? 0,
                    "",
                    rojo,
                  )}
                  {fila(
                    "· resto",
                    (m: MesPrevision) => de(m)?.resto ?? 0,
                    "",
                    signo,
                  )}
                </Fragment>
              );
            })}
            {separador("Cuentas al cierre")}
            {fila(
              "Disponible",
              (m: MesPrevision) => m.disponible,
              "font-semibold",
              signo,
            )}
            {fila(
              "No inmediato",
              (m: MesPrevision) => m.disponible48h,
              "",
              signo,
            )}
            {fila(
              "Reserva",
              (m: MesPrevision) => m.reserva,
              "",
              signo,
            )}
            {fila(
              "Deuda tarjetas",
              (m: MesPrevision) => -m.deudaTarjetas,
              "",
              signo,
            )}
            {fila(
              "Deuda en cuotas",
              (m: MesPrevision) => -m.deudaCuotas,
              "",
              signo,
            )}
            {fila(
              "Deudas",
              (m: MesPrevision) => -m.deudasPendientes,
              "",
              signo,
            )}
            {conEndeudamiento && (
              <>
            {separador("Endeudamiento")}
            {fila(
              "Cuotas del mes",
              (m: MesPrevision) => m.cuotasDelMes,
              "",
              rojo,
            )}
            <tr>
              <th scope="row" className={`${primera} font-normal`} title={AYUDA_ENDEUDAMIENTO}>
                % de los ingresos
              </th>
              {prevision.map((m) => {
                const e = endeudamientoDe(m);
                return (
                  <td key={m.mes} className={`${celda} ${TONO_NIVEL[e.nivel]}`}>
                    {e.porcentaje === null ? (e.cuotas > 0 ? "sin ingresos" : "–") : formatoPorcentaje(e.porcentaje)}
                  </td>
                );
              })}
            </tr>
              </>
            )}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-black/60 dark:text-white/60">
        <span>
          <span className={TONOS.egreso.planificado}>■</span>
          <span className={TONOS.ingreso.planificado}>■</span> sin confirmar
        </span>
        <span>
          <span className={TONOS.egreso.real}>■</span>
          <span className={TONOS.ingreso.real}>■</span> confirmado
        </span>
        <span>
          <span className={TONOS.egreso.conciliado}>■</span>
          <span className={TONOS.ingreso.conciliado}>■</span> conciliado
        </span>
        <span>
          <span className={`${MARCA_CUOTAS} px-1.5`}>123</span> incluye cuotas
        </span>
        <span>
          <span className={`${MARCA_CUOTA_DETALLE} px-1.5`}>3/18 123</span> cuota (tocá ▸ en una categoría para desplegarla, o su nombre
          o el de un presupuesto para ver las transacciones)
        </span>
        <span>
          Lo comprado con tarjeta va en su grupo, en el mes en que cierra su resumen (el período del 23/10 al 19/11 es
          noviembre). Se paga el mes siguiente: ahí aparece como deuda TC período anterior (↘) y resta del resto. El
          pago automático usa solo lo que hay en la cuenta de pago; lo que no alcanza queda como vencido sin pagar.
        </span>
      </div>
    </section>
  );
}

function Comparacion({
  previsiones,
  opciones,
}: {
  previsiones: Record<string, MesPrevision[]>;
  opciones: { id: string; nombre: string }[];
}) {
  const base = previsiones[BASE];
  const celda = "px-3 py-1.5 text-right tabular-nums whitespace-nowrap";
  const primera = "sticky left-0 bg-background px-3 py-1.5 text-left whitespace-nowrap";

  return (
    <section>
      <h2 className="mb-1 text-lg font-semibold">Comparar escenarios</h2>
      <p className="mb-3 text-sm text-black/60 dark:text-white/60">
        Disponible al cierre de cada mes y, debajo, la diferencia contra el plan base.
      </p>
      <div className="overflow-x-auto rounded-xl border border-black/10 dark:border-white/15">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-black/10 dark:border-white/15">
              <th className={`${primera} font-semibold`}>Escenario</th>
              {base.map((m) => (
                <th key={m.mes} className={`${celda} font-semibold`}>
                  {nombreMes(m.mes)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {opciones.map((o) => (
              <tr key={o.id} className="border-b border-black/5 last:border-0 dark:border-white/10">
                <th scope="row" className={`${primera} font-normal`}>
                  {o.nombre}
                </th>
                {previsiones[o.id].map((m, i) => {
                  const diferencia = m.disponible - base[i].disponible;
                  return (
                    <td key={m.mes} className={celda}>
                      <div className={m.disponible < 0 ? "text-red-600" : ""}>{pesos(m.disponible)}</div>
                      {o.id !== BASE && (
                        <div
                          className={`text-xs ${diferencia < 0 ? "text-red-600" : "text-black/50 dark:text-white/50"}`}
                        >
                          {diferencia === 0 ? "=" : `${diferencia > 0 ? "+" : ""}${pesos(diferencia)}`}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}


const SERIES = {
  plan: { nombre: "Planificado", clase: "stroke-[#2a78d6] dark:stroke-[#3987e5]", relleno: "fill-[#2a78d6] dark:fill-[#3987e5]" },
  real: { nombre: "Real", clase: "stroke-[#16a34a]", relleno: "fill-[#16a34a]" },
  tendencia: { nombre: "Tendencia", clase: "stroke-[#d97706] dark:stroke-[#f59e0b]", relleno: "fill-[#d97706] dark:fill-[#f59e0b]" },
};

/** Línea SVG por los puntos que hay; un hueco (null) corta la línea. */
function trazo(valores: (number | null)[], x: (i: number) => number, y: (v: number) => number): string {
  let d = "";
  let seguido = false;
  valores.forEach((v, i) => {
    if (v === null) {
      seguido = false;
      return;
    }
    d += `${seguido ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    seguido = true;
  });
  return d;
}

/** Cómo se calcula la tendencia, en palabras simples. */
function explicacionTendencia(t: Tendencia): string {
  const base = t.base.length === 1 ? nombreMes(t.base[0]) : `${nombreMes(t.base[0])} a ${nombreMes(t.base[t.base.length - 1])}`;
  const como =
    t.metodo === "recta"
      ? `Con los ingresos y gastos reales de ${base} se traza la línea que mejor sigue cómo vienen cambiando: si los gastos vienen subiendo, la tendencia los sigue subiendo al mismo ritmo.`
      : `Se toma el promedio de los ingresos y gastos reales de ${base} y se supone que cada mes que viene se repite. Con ${MINIMO_PARA_RECTA} meses terminados o más, en vez del promedio sigue cómo vienen cambiando.`;
  return `${como} Arranca del balance real al cierre de ${nombreMes(t.desde.mes)} y suma lo que entraría menos lo que saldría cada mes. No cuenta la plata de préstamos ni lo que tenés planificado: muestra hacia dónde vas si seguís como venís.`;
}

/** Balance al cierre de cada mes, planificado y real, con el detalle del mes al pasar el mouse. */
function Balance({
  plan,
  real,
  hastaReal,
  tendencia,
  sinFoto,
}: {
  plan: MesPrevision[];
  real: MesPrevision[];
  hastaReal: Mes;
  /** Proyección de lo real de los meses terminados; null si todavía no hay meses terminados. */
  tendencia: Tendencia | null;
  /** Meses pasados sin foto de lo previsto: su planificado está recalculado y es casi igual a lo real. */
  sinFoto: Mes[];
}) {
  const [activo, setActivo] = useState<number | null>(null);
  const [conTendencia, setConTendencia] = useState(false);
  const meses = plan.map((m) => m.mes);
  const valoresPlan = plan.map(balanceDe);
  const valoresReal = real.filter((m) => m.mes <= hastaReal).map(balanceDe);
  // La tendencia arranca del balance real del último mes terminado (si se ve) y sigue con lo proyectado.
  const valoresTendencia: (number | null)[] = meses.map((mes) =>
    !conTendencia || !tendencia
      ? null
      : mes === tendencia.desde.mes
        ? tendencia.desde.balance
        : (tendencia.meses.find((t) => t.mes === mes)?.balance ?? null),
  );
  if (meses.length < 2) return null;

  const ancho = 720;
  const alto = 240;
  const margen = { arriba: 16, derecha: 16, abajo: 28, izquierda: 64 };
  const todos = [...valoresPlan, ...valoresReal, ...valoresTendencia.filter((v) => v !== null), 0];
  const minimo = Math.min(...todos);
  const maximo = Math.max(...todos);
  const paso = escalon((maximo - minimo) / 4 || 1);
  const desdeY = Math.floor(minimo / paso) * paso;
  const hastaY = Math.ceil(maximo / paso) * paso || paso;
  const x = (i: number) => margen.izquierda + (i * (ancho - margen.izquierda - margen.derecha)) / (meses.length - 1);
  const y = (v: number) => margen.arriba + ((hastaY - v) * (alto - margen.arriba - margen.abajo)) / (hastaY - desdeY);
  const linea = (valores: (number | null)[]) => trazo(valores, x, y);
  const marcas = Array.from({ length: Math.round((hastaY - desdeY) / paso) + 1 }, (_, i) => desdeY + i * paso);
  const compacto = (v: number) => {
    const p = Math.round(v / 100);
    const abs = Math.abs(p);
    const texto = abs >= 1_000_000 ? `${(abs / 1_000_000).toLocaleString("es-AR", { maximumFractionDigits: 1 })} M` : `${Math.round(abs / 1000)} mil`;
    return `${p < 0 ? "−" : ""}$ ${abs === 0 ? "0" : texto}`;
  };
  const columna = (ancho - margen.izquierda - margen.derecha) / (meses.length - 1);

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Balance al cierre de cada mes</h2>
          <p className="text-sm text-black/60 dark:text-white/60">
            Disponible + no inmediato + reserva, menos la deuda de tarjetas.
          </p>
        </div>
        <div className="flex gap-4 text-sm" aria-label="Referencias">
          <span className="flex items-center gap-1.5">
            <svg width="22" height="8" aria-hidden>
              <line x1="0" y1="4" x2="22" y2="4" strokeWidth="2" strokeDasharray="5 3" className={SERIES.plan.clase} />
            </svg>
            Planificado
          </span>
          <span className="flex items-center gap-1.5">
            <svg width="22" height="8" aria-hidden>
              <line x1="0" y1="4" x2="22" y2="4" strokeWidth="2" className={SERIES.real.clase} />
            </svg>
            Real
          </span>
          {conTendencia && tendencia && (
            <span className="flex items-center gap-1.5">
              <svg width="22" height="8" aria-hidden>
                <line x1="0" y1="4" x2="22" y2="4" strokeWidth="2" strokeDasharray="2 3" className={SERIES.tendencia.clase} />
              </svg>
              Tendencia
            </span>
          )}
          <label
            className={`flex items-center gap-1.5 ${tendencia ? "cursor-pointer" : "opacity-50"}`}
            title={tendencia ? undefined : "Hace falta al menos un mes terminado con movimientos confirmados."}
          >
            <input
              type="checkbox"
              checked={conTendencia}
              disabled={!tendencia}
              onChange={(e) => setConTendencia(e.target.checked)}
            />
            Ver tendencia
          </label>
        </div>
      </div>
      <div className="relative rounded-xl border border-black/10 p-3 dark:border-white/15">
        <svg
          viewBox={`0 0 ${ancho} ${alto}`}
          className="h-auto w-full"
          role="img"
          aria-label="Balance planificado y real al cierre de cada mes"
          onMouseLeave={() => setActivo(null)}
        >
          {marcas.map((v) => (
            <g key={v}>
              <line
                x1={margen.izquierda}
                x2={ancho - margen.derecha}
                y1={y(v)}
                y2={y(v)}
                className={v === 0 ? "stroke-black/40 dark:stroke-white/40" : "stroke-black/10 dark:stroke-white/10"}
                strokeDasharray={v === 0 ? undefined : "3 3"}
              />
              <text x={margen.izquierda - 8} y={y(v) + 4} textAnchor="end" className="fill-black/55 text-[11px] dark:fill-white/55">
                {compacto(v)}
              </text>
            </g>
          ))}
          {meses.map((m, i) => (
            <text key={m} x={x(i)} y={alto - 8} textAnchor="middle" className="fill-black/55 text-[11px] dark:fill-white/55">
              {nombreMes(m)}
            </text>
          ))}
          {activo !== null && (
            <line
              x1={x(activo)}
              x2={x(activo)}
              y1={margen.arriba}
              y2={alto - margen.abajo}
              className="stroke-black/30 dark:stroke-white/30"
            />
          )}
          <path d={linea(valoresPlan)} fill="none" strokeWidth={2} strokeDasharray="6 4" className={SERIES.plan.clase} />
          <path d={linea(valoresReal)} fill="none" strokeWidth={2} className={SERIES.real.clase} />
          <path d={linea(valoresTendencia)} fill="none" strokeWidth={2} strokeDasharray="2 3" className={SERIES.tendencia.clase} />
          {valoresTendencia.map(
            (v, i) =>
              v !== null && (
                <circle
                  key={`t${i}`}
                  cx={x(i)}
                  cy={y(v)}
                  r={activo === i ? 4.5 : 3}
                  className={`${SERIES.tendencia.relleno} stroke-background`}
                  strokeWidth={2}
                />
              ),
          )}
          {valoresPlan.map((v, i) => (
            <circle
              key={`p${i}`}
              cx={x(i)}
              cy={y(v)}
              r={activo === i ? 5 : 3.5}
              className={`${SERIES.plan.relleno} stroke-background`}
              strokeWidth={2}
            />
          ))}
          {valoresReal.map((v, i) => (
            <circle
              key={`r${i}`}
              cx={x(i)}
              cy={y(v)}
              r={activo === i ? 5 : 3.5}
              className={`${SERIES.real.relleno} stroke-background`}
              strokeWidth={2}
            />
          ))}
          {meses.map((m, i) => (
            <rect
              key={`h${m}`}
              x={x(i) - columna / 2}
              y={0}
              width={columna}
              height={alto}
              fill="transparent"
              onMouseEnter={() => setActivo(i)}
              onClick={() => setActivo(i)}
            />
          ))}
        </svg>
        {activo !== null && (
          <div
            className="pointer-events-none absolute top-3 rounded-lg border border-black/10 bg-background px-3 py-2 text-sm shadow-md dark:border-white/15"
            style={{
              left: `${(x(activo) / ancho) * 100}%`,
              transform: activo > meses.length / 2 ? "translateX(calc(-100% - 12px))" : "translateX(12px)",
            }}
          >
            <div className="font-medium">{nombreMes(meses[activo])}</div>
            <div className="tabular-nums">
              Planificado: {conSigno(valoresPlan[activo])}
              {sinFoto.includes(meses[activo]) && <span className="text-black/50 dark:text-white/50"> (recalculado)</span>}
            </div>
            <div className="tabular-nums">
              Real: {activo < valoresReal.length ? conSigno(valoresReal[activo]) : "todavía no"}
            </div>
            {activo < valoresReal.length && (
              <div className="tabular-nums">
                Diferencia: {conSigno(valoresReal[activo] - valoresPlan[activo])}
              </div>
            )}
            {valoresTendencia[activo] !== null && (
              <div className="tabular-nums">Tendencia: {conSigno(valoresTendencia[activo]!)}</div>
            )}
          </div>
        )}
      </div>
      {conTendencia && tendencia && (
        <p className="mt-2 text-sm text-black/60 dark:text-white/60">{explicacionTendencia(tendencia)}</p>
      )}
      <details className="mt-2 text-sm text-black/60 dark:text-white/60">
        <summary className="cursor-pointer">Ver como tabla</summary>
        <table className="mt-2 text-sm tabular-nums">
          <thead>
            <tr>
              <th className="pr-6 text-left font-medium">Mes</th>
              <th className="pr-6 text-right font-medium">Planificado</th>
              <th className="pr-6 text-right font-medium">Real</th>
              <th className={`text-right font-medium ${conTendencia && tendencia ? "pr-6" : ""}`}>Diferencia</th>
              {conTendencia && tendencia && <th className="text-right font-medium">Tendencia</th>}
            </tr>
          </thead>
          <tbody>
            {meses.map((m, i) => (
              <tr key={m}>
                <td className="pr-6">{nombreMes(m)}</td>
                <td className="pr-6 text-right">
                  {conSigno(valoresPlan[i])}
                  {sinFoto.includes(m) && " *"}
                </td>
                <td className="pr-6 text-right">{i < valoresReal.length ? conSigno(valoresReal[i]) : "–"}</td>
                <td className={`text-right ${conTendencia && tendencia ? "pr-6" : ""}`}>
                  {i < valoresReal.length ? conSigno(valoresReal[i] - valoresPlan[i]) : "–"}
                </td>
                {conTendencia && tendencia && (
                  <td className="text-right">{valoresTendencia[i] !== null ? conSigno(valoresTendencia[i]!) : "–"}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {sinFoto.length > 0 && (
          <p className="mt-1 text-xs">* Sin foto de lo previsto: recalculado con lo que pasó, casi igual a lo real.</p>
        )}
      </details>
    </section>
  );
}

/** Un paso redondo (1, 2 o 5 por una potencia de 10) cercano a `bruto`. */
function escalon(bruto: number): number {
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const relativo = bruto / potencia;
  return (relativo <= 1 ? 1 : relativo <= 2 ? 2 : relativo <= 5 ? 5 : 10) * potencia;
}
