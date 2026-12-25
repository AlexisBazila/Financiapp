import { describe, expect, it } from "vitest";
import { porcentajeRendimiento, resumirInversion, sumarDias } from "./inversiones";
import { calcularPrevision } from "./prevision";
import type { Cuenta, Datos, Movimiento } from "./tipos";

const banco: Cuenta = { id: "banco", nombre: "Banco", tipo: "banco", disponibilidad: "inmediata", saldoInicial: 1_000_000_00 };
const fci: Cuenta = { id: "fci", nombre: "FCI", tipo: "inversion", disponibilidad: "48h", saldoInicial: 0 };
const cuentas = new Map([banco, fci].map((c) => [c.id, c]));

const mov = (m: Partial<Movimiento> & Pick<Movimiento, "id" | "tipo" | "monto" | "cuentaId" | "fecha">): Movimiento => ({
  descripcion: "",
  estado: "real",
  origen: { tipo: "manual" },
  ...m,
});

describe("sumarDias", () => {
  it("en días hábiles saltea el fin de semana", () => {
    // Jueves 24/12/2026 + 2 hábiles = lunes 28/12.
    expect(sumarDias("2026-12-24", 2, true)).toBe("2026-12-28");
    // Pedido un sábado: cuenta desde el lunes.
    expect(sumarDias("2026-12-26", 1, true)).toBe("2026-12-29");
    expect(sumarDias("2026-12-26", 0, true)).toBe("2026-12-28");
  });

  it("en días corridos suma de corrido", () => {
    expect(sumarDias("2026-12-24", 30, false)).toBe("2027-01-23");
    expect(sumarDias("2026-12-26", 0, false)).toBe("2026-12-26");
  });
});

describe("resumirInversion", () => {
  const movimientos = [
    mov({ id: "a", tipo: "transferencia", monto: 500_000_00, cuentaId: "banco", cuentaDestinoId: "fci", fecha: "2026-11-02" }),
    mov({ id: "r", tipo: "ingreso", monto: 15_000_00, cuentaId: "fci", fecha: "2026-11-30" }),
    mov({ id: "p", tipo: "egreso", monto: 2_000_00, cuentaId: "fci", fecha: "2026-12-10" }),
    mov({ id: "s", tipo: "transferencia", monto: 100_000_00, cuentaId: "fci", cuentaDestinoId: "banco", fecha: "2026-12-15" }),
    mov({
      id: "c",
      tipo: "transferencia",
      monto: 50_000_00,
      cuentaId: "fci",
      cuentaDestinoId: "banco",
      fecha: "2026-12-29",
      estado: "planificado",
    }),
  ];

  it("separa aportes, retiros, rendimientos y lo que está en camino", () => {
    expect(resumirInversion("fci", movimientos, cuentas)).toEqual({
      aportado: 500_000_00,
      retirado: 100_000_00,
      rendimientos: 13_000_00,
      aportesEnCamino: 0,
      retirosEnCamino: 50_000_00,
    });
  });

  it("calcula el porcentaje sobre lo invertido neto", () => {
    expect(porcentajeRendimiento({ aportado: 500_000_00, retirado: 100_000_00, rendimientos: 20_000_00 })).toBe(5);
    expect(porcentajeRendimiento({ aportado: 0, retirado: 0, rendimientos: 0 })).toBeNull();
  });
});

describe("inversiones en la previsión", () => {
  const datos = (movimientos: Movimiento[]): Datos => ({
    cuentas: [banco, fci],
    movimientos,
    planesCuotas: [],
    prestamos: [],
    recurrentes: [],
  });

  it("el saldo de la inversión es disponible no inmediato y el rendimiento es ahorro del mes", () => {
    const [nov] = calcularPrevision(
      datos([
        mov({ id: "a", tipo: "transferencia", monto: 300_000_00, cuentaId: "banco", cuentaDestinoId: "fci", fecha: "2026-11-02" }),
        mov({ id: "r", tipo: "ingreso", monto: 9_000_00, cuentaId: "fci", fecha: "2026-11-30" }),
      ]),
      { desde: "2026-11", meses: 1 },
    );
    expect(nov.disponible).toBe(700_000_00);
    expect(nov.disponible48h).toBe(309_000_00);
    expect(nov.ahorroDelMes).toBe(309_000_00);
  });

  it("una pérdida baja el ahorro del mes, no la plata para gastar", () => {
    const [nov] = calcularPrevision(
      datos([
        mov({ id: "a", tipo: "transferencia", monto: 300_000_00, cuentaId: "banco", cuentaDestinoId: "fci", fecha: "2026-11-02" }),
        mov({ id: "p", tipo: "egreso", monto: 5_000_00, cuentaId: "fci", fecha: "2026-11-30" }),
      ]),
      { desde: "2026-11", meses: 1 },
    );
    expect(nov.disponible).toBe(700_000_00);
    expect(nov.disponible48h).toBe(295_000_00);
    expect(nov.ahorroDelMes).toBe(295_000_00);
    // El resto (lo que queda para gastar) es lo que hay en el banco.
    expect(nov.resto).toBe(700_000_00);
  });
});
