/**
 * Lógica de la calculadora de los campos de monto: una cuenta escrita como texto ("1250,5+830×2"), con
 * coma decimal y las cuatro operaciones. × y ÷ se resuelven antes que + y −, como en una calculadora común.
 */

export const OPERADORES = ["+", "−", "×", "÷"] as const;
export type Operador = (typeof OPERADORES)[number];

const esOperador = (c: string): c is Operador => (OPERADORES as readonly string[]).includes(c);

/** El número que se está escribiendo al final de la cuenta ("" si termina en un operador). */
function ultimoNumero(cuenta: string): string {
  const partes = cuenta.split(/[+−×÷]/);
  return partes[partes.length - 1];
}

/** La cuenta con una tecla más: un dígito, la coma, un operador o el borrado del último carácter. */
export function teclear(cuenta: string, tecla: string): string {
  if (tecla === "⌫") return cuenta.slice(0, -1);
  if (/^\d$/.test(tecla)) {
    const numero = ultimoNumero(cuenta);
    // Sin ceros de más a la izquierda: "0" seguido de "5" queda "5".
    if (numero === "0") return cuenta.slice(0, -1) + tecla;
    if (/,\d{2}$/.test(numero)) return cuenta; // Hasta centavos.
    return cuenta + tecla;
  }
  if (tecla === "," || tecla === ".") {
    const numero = ultimoNumero(cuenta);
    if (numero.includes(",")) return cuenta;
    return cuenta + (numero === "" ? "0," : ",");
  }
  if (tecla === "-") tecla = "−";
  if (tecla === "*" || tecla === "x") tecla = "×";
  if (tecla === "/") tecla = "÷";
  if (esOperador(tecla)) {
    if (cuenta === "") return tecla === "−" ? "−" : "";
    if (cuenta === "−") return cuenta;
    const ultimo = cuenta[cuenta.length - 1];
    // Un operador seguido reemplaza al anterior; una coma suelta se descarta.
    if (esOperador(ultimo) || ultimo === ",") return cuenta.slice(0, -1) + tecla;
    return cuenta + tecla;
  }
  return cuenta;
}

/** Resultado de la cuenta en pesos, sin contar un operador colgando al final; null si no se puede. */
export function evaluar(cuenta: string): number | null {
  let texto = cuenta.replace(/[+−×÷,]+$/, "");
  if (!texto || texto === "−") return null;
  let negativo = false;
  if (texto.startsWith("−")) {
    negativo = true;
    texto = texto.slice(1);
  }
  const tokens = texto.split(/([+−×÷])/);
  const numeros: number[] = [];
  const operadores: Operador[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (i % 2 === 0) {
      if (!/^\d+(,\d*)?$/.test(tokens[i])) return null;
      numeros.push(Number(tokens[i].replace(",", ".")));
    } else operadores.push(tokens[i] as Operador);
  }
  if (negativo) numeros[0] = -numeros[0];

  // Primero × y ÷ …
  const sumandos = [numeros[0]];
  const signos: Operador[] = [];
  for (let i = 0; i < operadores.length; i++) {
    const op = operadores[i];
    const n = numeros[i + 1];
    if (op === "×") sumandos[sumandos.length - 1] *= n;
    else if (op === "÷") {
      if (n === 0) return null;
      sumandos[sumandos.length - 1] /= n;
    } else {
      signos.push(op);
      sumandos.push(n);
    }
  }
  // … después + y −.
  let total = sumandos[0];
  signos.forEach((s, i) => (total += s === "+" ? sumandos[i + 1] : -sumandos[i + 1]));
  return Number.isFinite(total) ? total : null;
}

/** Centavos como punto de partida de una cuenta: 125050 → "1250,5". */
export function cuentaDesdeCentavos(centavos: number): string {
  const negativo = centavos < 0;
  const abs = Math.abs(Math.round(centavos));
  const enteros = Math.floor(abs / 100);
  const resto = abs % 100;
  const decimales = resto === 0 ? "" : "," + String(resto).padStart(2, "0").replace(/0$/, "");
  return (negativo ? "−" : "") + enteros + decimales;
}

/** La cuenta para mostrar, con punto de miles en cada número: "1.250,5 + 830". */
export function mostrarCuenta(cuenta: string): string {
  return cuenta
    .split(/([+−×÷])/)
    .map((parte, i) => {
      if (i % 2 === 1) return ` ${parte} `;
      const [enteros, decimales] = parte.split(",");
      const conMiles = enteros.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
      return decimales === undefined ? conMiles : `${conMiles},${decimales}`;
    })
    .join("")
    .replace(/^ − /, "−");
}
