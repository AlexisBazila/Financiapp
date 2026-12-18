import { describe, expect, it } from "vitest";
import { endeudamientoDe, formatoPorcentaje } from "./endeudamiento";
import { calcularPrevision } from "./prevision";
import type { Cuenta, Datos, Prestamo, Recurrente } from "./tipos";

const banco: Cuenta = { id: "banco", nombre: "Banco", tipo: "banco", disponibilidad: "inmediata", saldoInicial: 0 };
const sueldo: Recurrente = {
  id: "sueldo",
  descripcion: "Sueldo",
  tipo: "ingreso",
  categoria: "Sueldo",
  cuentaId: "banco",
  montoEstimado: 1_000_000_00,
  diaDelMes: 1,
  desde: "2026-01",
  requiereConfirmacion: false,
};
const prestamo: Prestamo = {
  id: "macro",
  descripcion: "Préstamo Macro",
  categoria: "Préstamos",
  cuentaId: "banco",
  capital: 300_000_00,
  primeraCuota: "2027-01-08",
  cantidad: 2,
  tasaAnual: 0,
  sistema: "manual",
  cuotasManuales: [350_000_00, 350_000_00],
  ingreso: { mes: "2026-12", monto: 300_000_00 },
};
const datos: Datos = {
  cuentas: [banco],
  movimientos: [],
  planesCuotas: [],
  prestamos: [prestamo],
  recurrentes: [sueldo],
};

describe("endeudamiento", () => {
  it("cuotas del mes sobre ingresos, sin contar la plata del préstamo como ingreso", () => {
    const [dic, ene, , mar] = calcularPrevision(datos, { desde: "2026-12", meses: 4 }).map(endeudamientoDe);
    expect(dic).toMatchObject({ cuotas: 0, ingresos: 1_000_000_00, porcentaje: 0, nivel: "sin-deudas" });
    expect(ene).toMatchObject({ cuotas: 350_000_00, ingresos: 1_000_000_00, porcentaje: 35, nivel: "alto" });
    expect(ene.margen).toBe(-50_000_00);
    expect(mar.nivel).toBe("sin-deudas");
  });

  it("avisa desde el 25% y se pasa del límite arriba del 30%", () => {
    const de = (cuotas: number) => endeudamientoDe({ cuotasDelMes: cuotas, ingresos: 100_00, ingresosPrestamos: 0 });
    expect(de(20_00).nivel).toBe("sano");
    expect(de(25_00).nivel).toBe("cerca");
    expect(de(30_00)).toMatchObject({ nivel: "cerca", margen: 0 });
    expect(de(31_00).nivel).toBe("alto");
  });

  it("sin ingresos no hay porcentaje", () => {
    expect(endeudamientoDe({ cuotasDelMes: 10_00, ingresos: 0, ingresosPrestamos: 0 })).toMatchObject({
      porcentaje: null,
      nivel: "sin-ingresos",
    });
  });

  it("formatea con coma decimal", () => {
    expect(formatoPorcentaje(23.456)).toBe("23,5 %");
  });
});
