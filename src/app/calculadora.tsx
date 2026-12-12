"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { cuentaDesdeCentavos, evaluar, mostrarCuenta, teclear } from "@/lib/calculadora";
import { pesosACentavos } from "@/lib/datos/formularios";
import { pesosExactos } from "./formato";

const TECLAS: { tecla: string; texto?: string; clase?: string }[] = [
  { tecla: "C", clase: "text-red-600 dark:text-red-400" },
  { tecla: "⌫", texto: "⌫" },
  { tecla: "÷", clase: "bg-black/5 dark:bg-white/10" },
  { tecla: "×", clase: "bg-black/5 dark:bg-white/10" },
  { tecla: "7" },
  { tecla: "8" },
  { tecla: "9" },
  { tecla: "−", clase: "bg-black/5 dark:bg-white/10" },
  { tecla: "4" },
  { tecla: "5" },
  { tecla: "6" },
  { tecla: "+", clase: "bg-black/5 dark:bg-white/10" },
  { tecla: "1" },
  { tecla: "2" },
  { tecla: "3" },
  { tecla: "=", clase: "row-span-2 bg-black/5 dark:bg-white/10" },
  { tecla: "0", clase: "col-span-2" },
  { tecla: "," },
];

/**
 * Botón 🧮 junto a un campo de monto: abre una calculadora chica (+ − × ÷) que arranca con lo que ya
 * tiene el campo y, al tocar "Usar", vuelca el resultado ahí. Sirve para sumar los ítems de un ticket sin
 * salir del formulario. Con teclado: números, + - * /, coma o punto, Enter para usar, Esc para cerrar.
 */
export function BotonCalculadora({ valor, alUsar }: { valor: string; alUsar: (texto: string) => void }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label="Abrir calculadora"
        title="Calculadora"
        onClick={() => setAbierta(true)}
        className="shrink-0 rounded-lg border border-black/15 px-2.5 text-lg leading-none hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
      >
        🧮
      </button>
      {abierta &&
        createPortal(
          <Calculadora
            inicial={valor}
            alUsar={(texto) => {
              alUsar(texto);
              setAbierta(false);
            }}
            alCerrar={() => setAbierta(false)}
          />,
          document.body,
        )}
    </>
  );
}

function Calculadora({
  inicial,
  alUsar,
  alCerrar,
}: {
  inicial: string;
  alUsar: (texto: string) => void;
  alCerrar: () => void;
}) {
  const [cuenta, setCuenta] = useState(() => {
    const centavos = pesosACentavos(inicial);
    return centavos ? cuentaDesdeCentavos(centavos) : "";
  });
  const panel = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const ventana = panel.current;
    if (!ventana) return;
    // Sin cerrarlo al desmontar: sacarlo del DOM ya lo cierra, y un close() dispararía onClose.
    if (!ventana.open) ventana.showModal();
    ventana.focus();
  }, []);

  const resultado = evaluar(cuenta);
  const centavos = resultado === null ? null : Math.round(resultado * 100);
  const sePuedeUsar = centavos !== null && centavos >= 0;
  const usar = () => {
    if (sePuedeUsar) alUsar(pesosExactos(centavos));
  };

  const pulsar = (tecla: string) => {
    if (tecla === "C") setCuenta("");
    else if (tecla === "=") setCuenta(centavos === null ? cuenta : cuentaDesdeCentavos(centavos));
    else setCuenta(teclear(cuenta, tecla));
  };

  const conTeclado = (e: KeyboardEvent) => {
    let tecla: string | null = null;
    // Esc lo maneja el propio <dialog> (cierra solo este, no el formulario de abajo).
    if (e.key === "Escape") {
      e.stopPropagation();
      return;
    } else if (e.key === "Enter") usar();
    else if (e.key === "Backspace") tecla = "⌫";
    else if (e.key === "Delete") tecla = "C";
    else if (e.key === "=") tecla = "=";
    else if (/^[\d+\-*/x,.]$/.test(e.key)) tecla = e.key;
    else return;
    e.preventDefault();
    e.stopPropagation();
    if (tecla) pulsar(tecla);
  };

  return (
    // Un <dialog> modal propio: así queda arriba también cuando se abre desde otro modal (el formulario del
    // movimiento se muestra con showModal, en la capa superior, y tapa cualquier cosa con z-index).
    <dialog
      ref={panel}
      aria-label="Calculadora"
      tabIndex={-1}
      onKeyDown={conTeclado}
      onClose={(e) => {
        // Que no le llegue al <dialog> del formulario (React propaga por el árbol, aunque esté en un portal).
        e.stopPropagation();
        alCerrar();
      }}
      onCancel={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === panel.current) panel.current.close();
      }}
      className="mx-auto mt-auto mb-0 w-full max-w-sm rounded-t-2xl bg-background p-4 text-foreground shadow-xl outline-none backdrop:bg-black/40 sm:m-auto sm:w-80 sm:rounded-2xl print:hidden"
      style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
    >
      <div className="mb-3 rounded-lg border border-black/10 px-3 py-2 text-right dark:border-white/15">
        <p className="min-h-5 text-sm break-all opacity-70 tabular-nums">{mostrarCuenta(cuenta) || "0"}</p>
        <p className="text-2xl font-semibold tabular-nums" aria-live="polite">
          {centavos === null ? (cuenta ? "—" : "$ 0,00") : `$ ${pesosExactos(centavos)}`}
        </p>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {TECLAS.map(({ tecla, texto, clase = "" }) => (
          <button
            key={tecla}
            type="button"
            aria-label={tecla === "⌫" ? "Borrar" : tecla === "C" ? "Borrar todo" : undefined}
            onClick={() => pulsar(tecla)}
            className={`h-12 rounded-lg border border-black/10 text-xl tabular-nums active:bg-black/10 sm:h-11 dark:border-white/15 dark:active:bg-white/15 hover:bg-black/5 dark:hover:bg-white/10 ${clase}`}
          >
            {texto ?? tecla}
          </button>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => panel.current?.close()}
          className="rounded-lg border border-black/15 px-4 py-2.5 text-sm hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={!sePuedeUsar}
          onClick={usar}
          className="flex-1 rounded-lg bg-foreground px-4 py-2.5 text-sm font-medium text-background hover:opacity-90 disabled:opacity-50"
        >
          {sePuedeUsar ? `Usar $ ${pesosExactos(centavos)}` : "Usar"}
        </button>
      </div>
    </dialog>
  );
}
