import { describe, expect, it } from "vitest";
import { cuentaDesdeCentavos, evaluar, mostrarCuenta, teclear } from "./calculadora";

const escribir = (teclas: string, desde = "") => [...teclas].reduce(teclear, desde);

describe("calculadora", () => {
  it("suma los ítems de un ticket", () => {
    expect(evaluar(escribir("1250,5+830+99,99"))).toBeCloseTo(2180.49);
  });

  it("resuelve × y ÷ antes que + y −", () => {
    expect(evaluar(escribir("100+3×2"))).toBe(106);
    expect(evaluar(escribir("100−50÷2"))).toBe(75);
    expect(evaluar(escribir("10*3/4"))).toBe(7.5);
  });

  it("ignora un operador colgando al final", () => {
    expect(evaluar("100+")).toBe(100);
  });

  it("no divide por cero", () => {
    expect(evaluar("5÷0")).toBeNull();
  });

  it("reemplaza un operador repetido y limita la coma", () => {
    expect(escribir("5+−3")).toBe("5−3");
    expect(escribir("1,2,3")).toBe("1,23");
    expect(escribir("1,234")).toBe("1,23");
    expect(escribir(",5")).toBe("0,5");
    expect(escribir("007")).toBe("7");
  });

  it("borra de a un carácter", () => {
    expect(escribir("12+3⌫⌫")).toBe("12");
  });

  it("parte del monto que ya estaba en el campo", () => {
    expect(cuentaDesdeCentavos(125050)).toBe("1250,5");
    expect(cuentaDesdeCentavos(125005)).toBe("1250,05");
    expect(cuentaDesdeCentavos(100000)).toBe("1000");
    expect(evaluar(escribir("+500", cuentaDesdeCentavos(125050)))).toBe(1750.5);
  });

  it("muestra la cuenta con punto de miles", () => {
    expect(mostrarCuenta("1250000,5+830×2")).toBe("1.250.000,5 + 830 × 2");
    expect(mostrarCuenta("−5+1")).toBe("−5 + 1");
  });
});
