import Link from "next/link";
import { cargarHogar } from "@/lib/datos/cargar";
import { simbolo } from "@/lib/datos/monedas";
import { hoy, mesDe, mesesEntre } from "@/lib/finanzas/fechas";
import { CLASES_INVERSION, porcentajeRendimiento, resumirInversion } from "@/lib/finanzas/inversiones";
import { calcularPrevision } from "@/lib/finanzas/prevision";
import { requerirUsuario } from "@/lib/supabase/servidor";
import { caja, textoSuave } from "../../estilos";
import { pesosExactos } from "../../formato";
import { FormularioInversion, FormularioOperacion, FormularioRendimiento } from "./formularios";

const verde = "text-green-700 dark:text-green-400";
const rojo = "text-red-600 dark:text-red-400";

function monto(valor: number, moneda?: string) {
  return `${valor < 0 ? "−" : ""}${simbolo(moneda)} ${pesosExactos(Math.abs(valor))}`;
}

const fechaCorta = (fecha: string) => fecha.split("-").reverse().join("/");

export default async function Inversiones() {
  const { supabase } = await requerirUsuario();
  const { hogar, datos, cuentasActivas, inversiones } = await cargarHogar(supabase);
  const fecha = hoy();
  const mesActual = mesDe(fecha);
  const cuentas = new Map(datos.cuentas.map((c) => [c.id, c]));
  const activas = datos.cuentas.filter((c) => cuentasActivas.includes(c.id));
  const deInversion = new Set(inversiones.map((i) => i.cuentaId));
  // Puede ser dueña cualquier cuenta que no sea tarjeta ni otra inversión.
  const posiblesDuenas = activas
    .filter((c) => !c.tarjeta && !deInversion.has(c.id))
    .map((c) => ({ id: c.id, nombre: c.nombre }));
  const lista = inversiones
    .filter((i) => cuentasActivas.includes(i.cuentaId))
    .map((i) => ({ ...i, cuenta: cuentas.get(i.cuentaId)! }))
    .filter((i) => i.cuenta);

  // Cuentas de tipo inversión creadas antes de esta sección: se pueden configurar como inversiones.
  const sinConfigurar = activas.filter((c) => c.tipo === "inversion" && !deInversion.has(c.id));

  const opciones = {
    desde: hogar.mesInicio,
    meses: Math.max(1, mesesEntre(hogar.mesInicio, mesActual) + 1),
    mesActual,
    hoy: fecha,
  };
  const real = calcularPrevision(datos, { ...opciones, estados: ["real"] }).at(-1)!;
  const plan = calcularPrevision(datos, opciones).at(-1)!;
  const total = lista.reduce((t, i) => t + Math.round((real.saldos[i.cuentaId] ?? 0) * (i.cuenta.cambio ?? 1)), 0);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Inversiones</h1>
        <p className={`mt-1 text-sm ${textoSuave}`}>
          Cada inversión es una cuenta que cuenta en el ahorro como disponible no inmediato. Solo entra plata desde su
          cuenta dueña; los retiros se registran con la fecha en que se acreditan según el plazo de cada una. Los
          rendimientos se cargan a mano: poné lo que vale hoy y la app registra la diferencia.
        </p>
      </div>

      {lista.length > 0 && (
        <section className={`${caja} grid gap-4 p-5 sm:grid-cols-2`}>
          <div>
            <div className={`text-sm ${textoSuave}`}>Total invertido hoy</div>
            <div className="text-2xl font-semibold tabular-nums text-sky-700 dark:text-sky-400">$ {pesosExactos(total)}</div>
            <div className={`text-xs ${textoSuave}`}>saldo de las inversiones con lo confirmado, en pesos</div>
          </div>
          <div>
            <div className={`text-sm ${textoSuave}`}>Disponible no inmediato (todas las cuentas)</div>
            <div className="text-2xl font-semibold tabular-nums">$ {pesosExactos(real.disponible48h)}</div>
            <div className={`text-xs ${textoSuave}`}>es lo que suma al ahorro en la previsión</div>
          </div>
        </section>
      )}

      {lista.length === 0 && <p className={textoSuave}>Todavía no hay inversiones.</p>}

      <div className="grid gap-4 xl:grid-cols-2">
        {lista.map((i) => {
          const c = i.cuenta;
          const duena = cuentas.get(i.cuentaDuenaId);
          const saldo = real.saldos[i.cuentaId] ?? 0;
          const saldoPlan = plan.saldos[i.cuentaId] ?? 0;
          const r = resumirInversion(i.cuentaId, datos.movimientos, cuentas);
          const porcentaje = porcentajeRendimiento(r, c.saldoInicial);
          const ultimos = datos.movimientos
            .filter((m) => m.cuentaId === i.cuentaId || m.cuentaDestinoId === i.cuentaId)
            .sort((a, b) => b.fecha.localeCompare(a.fecha))
            .slice(0, 6);
          const destinos = [
            ...(duena ? [{ id: duena.id, nombre: duena.nombre }] : []),
            ...activas
              .filter((x) => !x.tarjeta && x.id !== i.cuentaId && x.id !== i.cuentaDuenaId)
              .map((x) => ({ id: x.id, nombre: x.nombre })),
          ];
          return (
            <section key={i.cuentaId} className={`${caja} flex flex-col gap-4 p-5`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">
                    <Link href={`/cuentas/${c.id}`} className="hover:underline">
                      {c.nombre}
                    </Link>
                  </h2>
                  <p className={`text-sm ${textoSuave}`}>
                    {CLASES_INVERSION[i.clase]} · dueña: {duena?.nombre ?? "—"}
                    {c.titular ? ` · ${c.titular}` : ""}
                  </p>
                  <p className={`text-xs ${textoSuave}`}>
                    Aporte: {i.plazoIngresoDias ? `${i.plazoIngresoDias} días` : "en el día"} · Retiro:{" "}
                    {i.plazoRetiroDias ? `${i.plazoRetiroDias} días` : "en el día"}
                    {i.plazoIngresoDias || i.plazoRetiroDias ? (i.diasHabiles ? " hábiles" : " corridos") : ""}
                  </p>
                  {i.notas && <p className={`text-xs ${textoSuave}`}>{i.notas}</p>}
                </div>
                <div className="flex flex-col items-end">
                  <span className={`text-xl font-semibold tabular-nums ${saldo > 0 ? verde : saldo < 0 ? rojo : ""}`}>
                    {monto(saldo, c.moneda)}
                  </span>
                  {c.moneda && c.cambio && (
                    <span className={`text-xs tabular-nums ${textoSuave}`}>≈ $ {pesosExactos(Math.round(saldo * c.cambio))}</span>
                  )}
                  {saldoPlan !== saldo && (
                    <span className={`text-xs tabular-nums ${textoSuave}`}>con lo planificado: {monto(saldoPlan, c.moneda)}</span>
                  )}
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                <div>
                  <dt className={textoSuave}>Saldo inicial</dt>
                  <dd className="tabular-nums">{monto(c.saldoInicial, c.moneda)}</dd>
                </div>
                <div>
                  <dt className={textoSuave}>Aportado</dt>
                  <dd className="tabular-nums">{monto(r.aportado, c.moneda)}</dd>
                </div>
                <div>
                  <dt className={textoSuave}>Retirado</dt>
                  <dd className="tabular-nums">{monto(r.retirado, c.moneda)}</dd>
                </div>
                <div>
                  <dt className={textoSuave}>Rendimientos</dt>
                  <dd className={`tabular-nums ${r.rendimientos > 0 ? verde : r.rendimientos < 0 ? rojo : ""}`}>
                    {monto(r.rendimientos, c.moneda)}
                    {porcentaje !== null && r.rendimientos !== 0 && (
                      <span className={`ml-1 text-xs ${textoSuave}`}>
                        ({porcentaje > 0 ? "+" : ""}
                        {porcentaje.toLocaleString("es-AR", { maximumFractionDigits: 2 })}%)
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
              {(r.aportesEnCamino > 0 || r.retirosEnCamino > 0) && (
                <p className={`text-sm ${textoSuave}`}>
                  En camino (planificado):{" "}
                  {r.aportesEnCamino > 0 && `aportes ${monto(r.aportesEnCamino, c.moneda)} `}
                  {r.retirosEnCamino > 0 && `retiros ${monto(r.retirosEnCamino, c.moneda)}`}
                </p>
              )}

              <div className="flex flex-col gap-2">
                <details className="text-sm">
                  <summary className="cursor-pointer font-medium">＋ Aportar</summary>
                  <div className="mt-3">
                    {duena ? (
                      <FormularioOperacion
                        cuentaId={i.cuentaId}
                        operacion="aporte"
                        duena={{ id: duena.id, nombre: duena.nombre }}
                        destinos={[]}
                        plazo={i.plazoIngresoDias}
                        habiles={i.diasHabiles}
                        hoy={fecha}
                      />
                    ) : (
                      <p className={textoSuave}>La cuenta dueña no existe más; elegí otra en Editar.</p>
                    )}
                  </div>
                </details>
                <details className="text-sm">
                  <summary className="cursor-pointer font-medium">↩ Retirar</summary>
                  <div className="mt-3">
                    <FormularioOperacion
                      cuentaId={i.cuentaId}
                      operacion="retiro"
                      duena={duena ? { id: duena.id, nombre: duena.nombre } : destinos[0]}
                      destinos={destinos}
                      plazo={i.plazoRetiroDias}
                      habiles={i.diasHabiles}
                      hoy={fecha}
                    />
                  </div>
                </details>
                <details className="text-sm">
                  <summary className="cursor-pointer font-medium">📈 Registrar rendimiento</summary>
                  <div className="mt-3">
                    <FormularioRendimiento cuentaId={i.cuentaId} saldo={saldo} simbolo={simbolo(c.moneda)} hoy={fecha} />
                  </div>
                </details>
              </div>

              {ultimos.length > 0 && (
                <div className="text-sm">
                  <h3 className={`mb-1 ${textoSuave}`}>Últimos movimientos</h3>
                  <ul className="flex flex-col gap-1">
                    {ultimos.map((m) => {
                      const entra = m.cuentaDestinoId === i.cuentaId || (m.cuentaId === i.cuentaId && m.tipo === "ingreso");
                      const valor =
                        m.cuentaDestinoId === i.cuentaId
                          ? Math.round((m.monto * (cuentas.get(m.cuentaId)?.cambio ?? 1)) / (c.cambio ?? 1))
                          : m.monto;
                      return (
                        <li key={m.id} className="flex flex-wrap justify-between gap-2">
                          <span>
                            <span className={`tabular-nums ${textoSuave}`}>{fechaCorta(m.fecha)}</span> {m.descripcion}
                            {m.estado !== "real" && <span className={`ml-1 text-xs ${textoSuave}`}>(planificado)</span>}
                          </span>
                          <span className={`tabular-nums ${entra ? verde : rojo}`}>
                            {entra ? "+" : "−"}
                            {monto(valor, c.moneda)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                  <Link href={`/cuentas/${c.id}`} className={`mt-1 inline-block text-xs underline ${textoSuave}`}>
                    Ver todos y editarlos en la cuenta
                  </Link>
                </div>
              )}

              <details className="text-sm">
                <summary className={`cursor-pointer ${textoSuave}`}>Editar</summary>
                <div className="mt-3">
                  <FormularioInversion
                    cuentas={posiblesDuenas}
                    inicial={{
                      ...i,
                      nombre: c.nombre,
                      moneda: c.moneda,
                      saldoInicial: c.saldoInicial,
                      saldoFecha: c.saldoFecha,
                      titular: c.titular,
                    }}
                  />
                </div>
              </details>
            </section>
          );
        })}
      </div>

      {sinConfigurar.length > 0 && (
        <section className={`${caja} flex flex-col gap-3 p-5`}>
          <h2 className="font-semibold">Cuentas de inversión sin configurar</h2>
          <p className={`text-sm ${textoSuave}`}>
            Ya están en Cuentas como inversión. Elegí su tipo, la cuenta dueña y los plazos para verlas acá.
          </p>
          {sinConfigurar.map((c) => (
            <details key={c.id} className="text-sm">
              <summary className="cursor-pointer font-medium">{c.nombre}</summary>
              <div className="mt-3">
                <FormularioInversion
                  cuentas={posiblesDuenas}
                  inicial={{
                    cuentaId: c.id,
                    clase: "fci",
                    cuentaDuenaId: posiblesDuenas.find((x) => x.id !== c.id)?.id ?? "",
                    plazoIngresoDias: 0,
                    plazoRetiroDias: 1,
                    diasHabiles: true,
                    nombre: c.nombre,
                    moneda: c.moneda,
                    saldoInicial: c.saldoInicial,
                    saldoFecha: c.saldoFecha,
                    titular: c.titular,
                  }}
                />
              </div>
            </details>
          ))}
        </section>
      )}

      <details className={`${caja} p-5`} open={lista.length === 0}>
        <summary className="cursor-pointer font-medium">＋ Nueva inversión</summary>
        <div className="mt-4">
          {posiblesDuenas.length === 0 ? (
            <p className={textoSuave}>Primero creá en Cuentas la cuenta desde la que vas a invertir.</p>
          ) : (
            <FormularioInversion cuentas={posiblesDuenas} />
          )}
        </div>
      </details>

      <section className={`${caja} p-5 text-sm`}>
        <h2 className="mb-2 font-semibold">¿Y los rendimientos automáticos?</h2>
        <p className={textoSuave}>
          Por ahora se cargan a mano. Hay fuentes públicas no oficiales con el valor diario de las cuotapartes de los FCI
          (ArgentinaDatos, con datos de la CAFCI) y precios de CEDEARs y bonos (data912), pero para calcular el
          rendimiento hace falta saber cuántas cuotapartes o nominales tenés, y eso cambia con cada aporte y retiro. Lo
          más confiable es copiar el valor que muestra el banco o el broker una vez por mes.
        </p>
      </section>
    </div>
  );
}
