import { describe, expect, it } from "vitest";
import type { MesPrevision } from "./prevision";
import { calcularTendencia } from "./tendencia";

function mes(m: string, ingresos: number, egresos: number, disponible = 0): MesPrevision {
  return { mes: m, ingresos, ingresosPrestamos: 0, egresos, disponible, disponible48h: 0, reserva: 0, deudaTarjetas: 0 } as MesPrevision;
}

describe("tendencia", () => {
  it("sin meses cerrados con datos no hay tendencia", () => {
    expect(calcularTendencia([mes("2026-12", 100, 50)], "2026-12", ["2027-01"])).toBeNull();
    expect(calcularTendencia([mes("2026-11", 0, 0), mes("2026-12", 100, 50)], "2026-12", ["2027-01"])).toBeNull();
  });

  it("con menos de tres meses usa el promedio y arranca del balance real del último mes cerrado", () => {
    const real = [mes("2026-10", 0, 0), mes("2026-11", 1000, 600, 500), mes("2026-12", 3000, 100)];
    const t = calcularTendencia(real, "2026-12", ["2026-12", "2027-01"])!;
    expect(t.metodo).toBe("promedio");
    expect(t.base).toEqual(["2026-11"]);
    expect(t.desde).toEqual({ mes: "2026-11", balance: 500 });
    expect(t.meses).toEqual([
      { mes: "2026-12", ingresos: 1000, egresos: 600, balance: 900 },
      { mes: "2027-01", ingresos: 1000, egresos: 600, balance: 1300 },
    ]);
  });

  it("con tres meses o más sigue la recta: si los gastos suben, siguen subiendo", () => {
    const real = [mes("2026-09", 1000, 500), mes("2026-10", 1000, 600), mes("2026-11", 1000, 700, 2000)];
    const t = calcularTendencia(real, "2026-12", ["2026-12", "2027-01"])!;
    expect(t.metodo).toBe("recta");
    expect(t.meses.map((m) => m.egresos)).toEqual([800, 900]);
    expect(t.meses.map((m) => m.balance)).toEqual([2200, 2300]);
  });

  it("la plata de un préstamo no cuenta como ingreso que se repite", () => {
    const conPrestamo = { ...mes("2026-11", 1300, 0), ingresosPrestamos: 300 };
    const t = calcularTendencia([conPrestamo], "2026-12", ["2026-12"])!;
    expect(t.meses[0].ingresos).toBe(1000);
  });

  it("usa como mucho los últimos seis meses", () => {
    const real = Array.from({ length: 9 }, (_, i) => mes(`2026-0${i + 1}`, 1000, 500));
    const t = calcularTendencia(real, "2026-10", ["2026-10"])!;
    expect(t.base).toEqual(["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09"]);
  });
});
