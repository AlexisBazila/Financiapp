"use server";

import { revalidatePath } from "next/cache";
import { entero, pesosACentavos, texto } from "@/lib/datos/formularios";
import { esMoneda } from "@/lib/datos/monedas";
import { hoy } from "@/lib/finanzas/fechas";
import { esClaseInversion, sumarDias } from "@/lib/finanzas/inversiones";
import { requerirUsuario } from "@/lib/supabase/servidor";

export interface Resultado {
  error?: string;
  ok?: boolean;
}

type Supabase = Awaited<ReturnType<typeof requerirUsuario>>["supabase"];

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

function plazo(form: FormData, campo: string): number | null {
  const valor = texto(form, campo);
  if (!valor) return 0;
  const dias = entero(form, campo);
  return dias !== null && dias <= 400 ? dias : null;
}

/**
 * Crea una inversión (`cuentaId` null) o cambia una existente. La inversión es una cuenta de tipo inversión,
 * disponible no inmediato, más sus datos propios (tipo, cuenta dueña y plazos).
 */
export async function guardarInversion(cuentaId: string | null, _: Resultado, form: FormData): Promise<Resultado> {
  const { supabase } = await requerirUsuario();
  const nombre = texto(form, "nombre").slice(0, 60);
  const clase = texto(form, "clase");
  const duena = texto(form, "cuenta_duena_id");
  const moneda = texto(form, "moneda") || "ARS";
  const saldo = pesosACentavos(texto(form, "saldo") || "0");
  const saldoFecha = texto(form, "saldo_fecha");
  const plazoIngreso = plazo(form, "plazo_ingreso_dias");
  const plazoRetiro = plazo(form, "plazo_retiro_dias");
  if (!nombre) return { error: "Poné un nombre, por ejemplo el del fondo." };
  if (!esClaseInversion(clase)) return { error: "Elegí el tipo de inversión." };
  if (!duena || duena === cuentaId) return { error: "Elegí la cuenta dueña de la inversión." };
  if (!esMoneda(moneda)) return { error: "Elegí la moneda." };
  if (saldo === null || saldo < 0) return { error: "El saldo no es un número válido." };
  if (saldoFecha && !FECHA.test(saldoFecha)) return { error: "La fecha del saldo no es válida." };
  if (plazoIngreso === null || plazoRetiro === null) return { error: "Los plazos van de 0 a 400 días." };

  const { data: cuentaDuena } = await supabase.from("cuentas").select("id, tipo").eq("id", duena).maybeSingle();
  if (!cuentaDuena || cuentaDuena.tipo === "tarjeta") return { error: "La cuenta dueña no puede ser una tarjeta." };

  const cuenta = {
    nombre,
    tipo: "inversion",
    disponibilidad: "48h",
    moneda,
    saldo_inicial: saldo,
    saldo_fecha: saldoFecha || null,
    titular: texto(form, "titular").slice(0, 40) || null,
  };
  const datos = {
    clase,
    cuenta_duena_id: duena,
    plazo_ingreso_dias: plazoIngreso,
    plazo_retiro_dias: plazoRetiro,
    dias_habiles: form.get("dias_habiles") === "on",
    notas: texto(form, "notas").slice(0, 300) || null,
  };

  if (cuentaId) {
    const { error } = await supabase.from("cuentas").update(cuenta).eq("id", cuentaId);
    if (error) return { error: `No se pudo guardar: ${error.message}` };
    const { error: errorDatos } = await supabase
      .from("inversiones")
      .upsert({ cuenta_id: cuentaId, ...datos }, { onConflict: "cuenta_id" });
    if (errorDatos) return { error: `No se pudo guardar: ${errorDatos.message}` };
  } else {
    const { data: nueva, error } = await supabase.from("cuentas").insert(cuenta).select("id").single();
    if (error || !nueva) return { error: `No se pudo guardar: ${error?.message ?? "sin respuesta"}` };
    const { error: errorDatos } = await supabase.from("inversiones").insert({ cuenta_id: nueva.id, ...datos });
    if (errorDatos) {
      await supabase.from("cuentas").delete().eq("id", nueva.id);
      return {
        error: errorDatos.message.includes("inversiones")
          ? "Falta pegar la migración 0020_inversiones.sql en el SQL Editor de Supabase."
          : `No se pudo guardar: ${errorDatos.message}`,
      };
    }
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

async function leerInversion(supabase: Supabase, cuentaId: string) {
  const [{ data }, { data: cuenta }] = await Promise.all([
    supabase
      .from("inversiones")
      .select("cuenta_id, clase, cuenta_duena_id, plazo_ingreso_dias, plazo_retiro_dias, dias_habiles")
      .eq("cuenta_id", cuentaId)
      .maybeSingle(),
    supabase.from("cuentas").select("nombre").eq("id", cuentaId).maybeSingle(),
  ]);
  if (!data) return null;
  return { ...(data as { cuenta_duena_id: string; plazo_ingreso_dias: number; plazo_retiro_dias: number; dias_habiles: boolean }), nombre: (cuenta?.nombre as string | undefined) ?? "inversión" };
}

const fechaLarga = (fecha: string) => fecha.split("-").reverse().join("/");

/**
 * Aporte (de la cuenta dueña a la inversión) o retiro (de la inversión a otra cuenta, la dueña si no se
 * elige). Es una transferencia con la fecha en que cambia la plata de la cuenta para gastar: en un aporte,
 * el día que sale (se pide); en un retiro, el día que se acredita (pedido + plazo de retiro). Si esa fecha
 * todavía no llegó, queda planificado y se confirma en Movimientos cuando llega.
 */
export async function operarInversion(
  cuentaId: string,
  operacion: "aporte" | "retiro",
  _: Resultado,
  form: FormData,
): Promise<Resultado> {
  const { supabase } = await requerirUsuario();
  const inversion = await leerInversion(supabase, cuentaId);
  if (!inversion) return { error: "No se encontró la inversión." };
  const monto = pesosACentavos(texto(form, "monto"));
  const pedido = texto(form, "fecha");
  if (!monto || monto <= 0) return { error: "El monto tiene que ser un número mayor a cero." };
  if (!FECHA.test(pedido)) return { error: "Elegí la fecha." };
  const nombre = inversion.nombre;

  let fila;
  if (operacion === "aporte") {
    const acredita = sumarDias(pedido, inversion.plazo_ingreso_dias, inversion.dias_habiles);
    fila = {
      tipo: "transferencia",
      fecha: pedido,
      monto,
      cuenta_id: inversion.cuenta_duena_id,
      cuenta_destino_id: cuentaId,
      descripcion:
        texto(form, "descripcion") ||
        `Aporte a ${nombre}${acredita !== pedido ? ` (se acredita el ${fechaLarga(acredita)})` : ""}`,
    };
  } else {
    const destino = texto(form, "cuenta_destino_id") || inversion.cuenta_duena_id;
    if (destino === cuentaId) return { error: "Elegí a qué cuenta va el retiro." };
    const acredita = sumarDias(pedido, inversion.plazo_retiro_dias, inversion.dias_habiles);
    fila = {
      tipo: "transferencia",
      fecha: acredita,
      monto,
      cuenta_id: cuentaId,
      cuenta_destino_id: destino,
      descripcion:
        texto(form, "descripcion") ||
        `Retiro de ${nombre}${acredita !== pedido ? ` (pedido el ${fechaLarga(pedido)})` : ""}`,
    };
  }
  const estado = fila.fecha > hoy() ? "planificado" : "real";
  const { error } = await supabase.from("movimientos").insert({ ...fila, estado, conciliado: false });
  if (error) return { error: `No se pudo guardar: ${error.message}` };
  revalidatePath("/", "layout");
  return { ok: true };
}

const CATEGORIAS = {
  ingreso: { nombre: "Rendimientos de inversiones", icono: "📈", color: "#16a34a" },
  egreso: { nombre: "Pérdidas de inversiones", icono: "📉", color: "#dc2626" },
};

/** La categoría de rendimientos (o de pérdidas); la crea la primera vez. */
async function categoriaDe(supabase: Supabase, tipo: "ingreso" | "egreso") {
  const { nombre, icono, color } = CATEGORIAS[tipo];
  const { data } = await supabase
    .from("categorias")
    .select("id, nombre")
    .eq("tipo", tipo)
    .is("padre_id", null)
    .ilike("nombre", nombre)
    .limit(1);
  if (data?.[0]) return { categoria_id: data[0].id as string, categoria: data[0].nombre as string };
  const { data: nueva, error } = await supabase
    .from("categorias")
    .insert({ nombre, tipo, icono, color })
    .select("id, nombre")
    .single();
  if (error || !nueva) return { categoria_id: null, categoria: nombre };
  return { categoria_id: nueva.id as string, categoria: nueva.nombre as string };
}

/**
 * Registra un rendimiento a mano. Con modo "valor" se pone lo que vale hoy la inversión (lo que muestra
 * el banco o el broker) y el rendimiento es la diferencia con el saldo de la app; con modo "monto", el
 * rendimiento mismo (negativo si se perdió).
 */
export async function registrarRendimiento(
  cuentaId: string,
  saldoActual: number,
  _: Resultado,
  form: FormData,
): Promise<Resultado> {
  const { supabase } = await requerirUsuario();
  const inversion = await leerInversion(supabase, cuentaId);
  if (!inversion) return { error: "No se encontró la inversión." };
  const fecha = texto(form, "fecha");
  if (!FECHA.test(fecha)) return { error: "Elegí la fecha." };
  const valor = pesosACentavos(texto(form, "valor"));
  if (valor === null) return { error: "Poné un número." };
  const diferencia = texto(form, "modo") === "valor" ? valor - saldoActual : valor;
  if (diferencia === 0) return { error: "No hay diferencia para registrar." };

  const tipo = diferencia > 0 ? "ingreso" : "egreso";
  const categoria = await categoriaDe(supabase, tipo);
  const { error } = await supabase.from("movimientos").insert({
    tipo,
    fecha,
    monto: Math.abs(diferencia),
    cuenta_id: cuentaId,
    ...categoria,
    descripcion:
      texto(form, "descripcion") ||
      `${tipo === "ingreso" ? "Rendimiento" : "Pérdida"} de ${inversion.nombre}`,
    estado: fecha > hoy() ? "planificado" : "real",
    conciliado: false,
  });
  if (error) return { error: `No se pudo guardar: ${error.message}` };
  revalidatePath("/", "layout");
  return { ok: true };
}
