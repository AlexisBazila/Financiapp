"use client";

import { useActionState, useState } from "react";
import { MONEDAS } from "@/lib/datos/monedas";
import { CLASES_INVERSION, sumarDias, type Inversion } from "@/lib/finanzas/inversiones";
import { boton, campo, etiqueta, textoSuave } from "../../estilos";
import { guardarInversion, operarInversion, registrarRendimiento, type Resultado } from "./acciones";

interface Opcion {
  id: string;
  nombre: string;
}

function Mensaje({ estado, ok }: { estado: Resultado; ok: string }) {
  if (estado.error) return <p className="text-sm text-red-600 dark:text-red-400">{estado.error}</p>;
  if (estado.ok) return <p className="text-sm text-green-700 dark:text-green-400">{ok}</p>;
  return null;
}

const fechaCorta = (fecha: string) => fecha.split("-").reverse().join("/");

export function FormularioInversion({
  cuentas,
  inicial,
}: {
  /** Cuentas que pueden ser dueñas (no tarjetas). */
  cuentas: Opcion[];
  inicial?: Inversion & { nombre: string; moneda?: string; saldoInicial: number; saldoFecha?: string; titular?: string };
}) {
  const [estado, accion, pendiente] = useActionState(guardarInversion.bind(null, inicial?.cuentaId ?? null), {});
  const opciones = cuentas.filter((c) => c.id !== inicial?.cuentaId);
  return (
    <form action={accion} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <label className={etiqueta}>
        Nombre
        <input
          name="nombre"
          required
          maxLength={60}
          defaultValue={inicial?.nombre}
          placeholder="Fondo renta fija, AL30, SPY…"
          className={campo}
        />
      </label>
      <label className={etiqueta}>
        Tipo de inversión
        <select name="clase" required defaultValue={inicial?.clase ?? "fci"} className={campo}>
          {Object.entries(CLASES_INVERSION).map(([valor, nombre]) => (
            <option key={valor} value={valor}>
              {nombre}
            </option>
          ))}
        </select>
      </label>
      <label className={etiqueta}>
        Cuenta dueña
        <select name="cuenta_duena_id" required defaultValue={inicial?.cuentaDuenaId} className={campo}>
          {opciones.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
        <span className={`text-xs ${textoSuave}`}>Solo desde esta cuenta se puede poner plata en la inversión.</span>
      </label>
      <label className={etiqueta}>
        Moneda
        <select name="moneda" defaultValue={inicial?.moneda ?? "ARS"} className={campo}>
          {Object.entries(MONEDAS).map(([codigo, signo]) => (
            <option key={codigo} value={codigo}>
              {codigo} ({signo})
            </option>
          ))}
        </select>
      </label>
      <label className={etiqueta}>
        Saldo que ya tiene
        <input
          name="saldo"
          inputMode="decimal"
          defaultValue={inicial ? (inicial.saldoInicial / 100).toLocaleString("es-AR") : ""}
          placeholder="0"
          className={campo}
        />
      </label>
      <label className={etiqueta}>
        Fecha de ese saldo
        <input name="saldo_fecha" type="date" defaultValue={inicial?.saldoFecha} className={campo} />
        <span className={`text-xs ${textoSuave}`}>Vacía si es el saldo al comienzo de la previsión.</span>
      </label>
      <label className={etiqueta}>
        Días para acreditar un aporte
        <input
          name="plazo_ingreso_dias"
          type="number"
          min={0}
          max={400}
          defaultValue={inicial?.plazoIngresoDias ?? 0}
          className={campo}
        />
      </label>
      <label className={etiqueta}>
        Días para acreditar un retiro
        <input
          name="plazo_retiro_dias"
          type="number"
          min={0}
          max={400}
          defaultValue={inicial?.plazoRetiroDias ?? 1}
          className={campo}
        />
        <span className={`text-xs ${textoSuave}`}>Por ejemplo, un FCI de renta fija rescata en 1 o 2 días hábiles.</span>
      </label>
      <label className="flex items-center gap-2 self-center text-sm">
        <input type="checkbox" name="dias_habiles" defaultChecked={inicial?.diasHabiles ?? true} />
        Días hábiles (sin sábados ni domingos)
      </label>
      <label className={etiqueta}>
        Titular (opcional)
        <input name="titular" maxLength={40} defaultValue={inicial?.titular} className={campo} />
      </label>
      <label className={`${etiqueta} sm:col-span-2`}>
        Notas (opcional)
        <input
          name="notas"
          maxLength={300}
          defaultValue={inicial?.notas}
          placeholder="Banco, broker, número de cuenta comitente…"
          className={campo}
        />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-3">
        <button type="submit" disabled={pendiente || opciones.length === 0} className={boton}>
          {inicial ? "Guardar cambios" : "Crear inversión"}
        </button>
        <Mensaje estado={estado} ok="Guardado." />
      </div>
    </form>
  );
}

export function FormularioOperacion({
  cuentaId,
  operacion,
  duena,
  destinos,
  plazo,
  habiles,
  hoy,
}: {
  cuentaId: string;
  operacion: "aporte" | "retiro";
  duena: Opcion;
  /** Para un retiro: a qué cuentas puede ir (la dueña primero). */
  destinos: Opcion[];
  plazo: number;
  habiles: boolean;
  hoy: string;
}) {
  const [estado, accion, pendiente] = useActionState(operarInversion.bind(null, cuentaId, operacion), {});
  const [fecha, setFecha] = useState(hoy);
  const acredita = /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? sumarDias(fecha, plazo, habiles) : fecha;
  return (
    <form action={accion} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={etiqueta}>
          Monto
          <input name="monto" required inputMode="decimal" placeholder="0,00" className={campo} />
        </label>
        <label className={etiqueta}>
          {operacion === "aporte" ? "Fecha del aporte" : "Fecha en que lo pedís"}
          <input
            name="fecha"
            type="date"
            required
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            className={campo}
          />
        </label>
        {operacion === "aporte" ? (
          <div className={etiqueta}>
            Sale de
            <span className="py-2">{duena.nombre}</span>
          </div>
        ) : (
          <label className={etiqueta}>
            Va a
            <select name="cuenta_destino_id" defaultValue={duena.id} className={campo}>
              {destinos.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {plazo > 0 && acredita && (
        <p className={`text-xs ${textoSuave}`}>
          {operacion === "aporte"
            ? `Sale de ${duena.nombre} el ${fechaCorta(fecha)} y se acredita en la inversión el ${fechaCorta(acredita)}.`
            : `Se acredita el ${fechaCorta(acredita)} (${plazo} días ${habiles ? "hábiles" : "corridos"}): esa es la fecha del movimiento. Si es futura, queda planificado hasta que lo confirmes.`}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pendiente} className={boton}>
          {operacion === "aporte" ? "Registrar aporte" : "Registrar retiro"}
        </button>
        <Mensaje estado={estado} ok="Listo." />
      </div>
    </form>
  );
}

export function FormularioRendimiento({
  cuentaId,
  saldo,
  simbolo,
  hoy,
}: {
  cuentaId: string;
  /** Saldo de la inversión en la app, con lo confirmado. */
  saldo: number;
  simbolo: string;
  hoy: string;
}) {
  const [estado, accion, pendiente] = useActionState(registrarRendimiento.bind(null, cuentaId, saldo), {});
  const [modo, setModo] = useState("valor");
  return (
    <form action={accion} className="flex flex-col gap-3">
      <fieldset className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="radio" name="modo" value="valor" checked={modo === "valor"} onChange={() => setModo("valor")} />
          Lo que vale hoy (lo que muestra el banco)
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="modo" value="monto" checked={modo === "monto"} onChange={() => setModo("monto")} />
          El rendimiento (negativo si perdió)
        </label>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={etiqueta}>
          {modo === "valor" ? `Valor actual (${simbolo})` : `Rendimiento (${simbolo})`}
          <input name="valor" required inputMode="decimal" placeholder="0,00" className={campo} />
        </label>
        <label className={etiqueta}>
          Fecha
          <input name="fecha" type="date" required defaultValue={hoy} className={campo} />
        </label>
      </div>
      {modo === "valor" && (
        <p className={`text-xs ${textoSuave}`}>
          Se registra la diferencia con el saldo de la app ({simbolo} {(saldo / 100).toLocaleString("es-AR", { minimumFractionDigits: 2 })}) como
          rendimiento, o como pérdida si vale menos.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pendiente} className={boton}>
          Registrar
        </button>
        <Mensaje estado={estado} ok="Registrado." />
      </div>
    </form>
  );
}
