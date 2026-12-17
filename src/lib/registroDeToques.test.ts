import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  pantallaMuerta, toquesRecientes, mismoSitio, hayDesajuste, describir,
  leerVentana, describirVentana, vigilarToques,
  TOQUES_MINIMOS, VENTANA_MS, type Toque,
} from './registroDeToques';
import { borrarDiario, diarioComoTexto } from './diario';

const t0 = 1_700_000_000_000;
const serie = (n: number, cada = 1000, x = 100, y = 200): Toque[] =>
  Array.from({ length: n }, (_, i) => ({ t: t0 + i * cada, x, y }));

beforeEach(() => { borrarDiario(); localStorage.clear(); });

describe('cuándo se considera la pantalla muerta', () => {
  it('cuatro toques en seis segundos sin un solo click: muerta', () => {
    const ts = serie(TOQUES_MINIMOS);
    expect(pantallaMuerta(ts, 0, ts[ts.length - 1].t)).toBe(true);
  });

  it('tres toques no bastan: puede ser trabajo normal', () => {
    const ts = serie(TOQUES_MINIMOS - 1);
    expect(pantallaMuerta(ts, 0, ts[ts.length - 1].t)).toBe(false);
  });

  it('si hubo un click después del primer toque, la pantalla responde', () => {
    const ts = serie(TOQUES_MINIMOS);
    expect(pantallaMuerta(ts, ts[0].t + 10, ts[ts.length - 1].t)).toBe(false);
  });

  it('un click ANTERIOR a la tanda no salva nada: eso es justo el caso', () => {
    const ts = serie(TOQUES_MINIMOS);
    expect(pantallaMuerta(ts, ts[0].t - 1, ts[ts.length - 1].t)).toBe(true);
  });

  it('cuatro toques repartidos en media hora no son nada', () => {
    const ts = serie(TOQUES_MINIMOS, 10 * 60 * 1000);
    expect(pantallaMuerta(ts, 0, ts[ts.length - 1].t)).toBe(false);
  });

  it('sólo cuenta lo que cae dentro de la ventana', () => {
    const viejos = serie(10, 5000);
    const ahora = viejos[viejos.length - 1].t;
    expect(toquesRecientes(viejos, ahora).every((x) => ahora - x.t <= VENTANA_MS)).toBe(true);
  });
});

describe('insistir en el mismo sitio', () => {
  it('cuatro veces en el mismo botón', () => {
    expect(mismoSitio([
      { t: 1, x: 100, y: 200 }, { t: 2, x: 110, y: 205 },
      { t: 3, x: 95, y: 190 }, { t: 4, x: 120, y: 215 },
    ])).toBe(true);
  });

  it('repartido por la pantalla, no', () => {
    expect(mismoSitio([
      { t: 1, x: 20, y: 40 }, { t: 2, x: 300, y: 700 },
    ])).toBe(false);
  });
});

describe('el desajuste entre lo tocado y lo pintado', () => {
  it('si coinciden, no hay desajuste', () => {
    const a = document.createElement('button');
    expect(hayDesajuste(a, a)).toBe(false);
  });

  it('tocar el texto de dentro de un botón es normal', () => {
    const boton = document.createElement('button');
    const span = document.createElement('span');
    boton.appendChild(span);
    expect(hayDesajuste(boton, span)).toBe(false);
    expect(hayDesajuste(span, boton)).toBe(false);
  });

  it('dos elementos sin parentesco SÍ son desajuste: el toque aterrizó en otro sitio', () => {
    expect(hayDesajuste(document.createElement('button'), document.createElement('input'))).toBe(true);
  });

  it('con un hueco no se inventa nada', () => {
    expect(hayDesajuste(null, document.createElement('div'))).toBe(false);
  });
});

describe('cómo se describe lo que había bajo el dedo', () => {
  it('saca etiqueta, papel y rótulo sin soltar datos de nadie', () => {
    const b = document.createElement('button');
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-label', 'Quitar a Fulano');
    b.id = 'x';
    expect(describir(b)).toContain('button');
    expect(describir(b)).toContain('role=tab');
    expect(describir(b)).toContain('#x');
  });

  it('sin elemento dice «nada», que también informa', () => {
    expect(describir(null)).toBe('nada');
  });
});

describe('la ventana visible', () => {
  const vent = (vv: Partial<{ height: number; offsetTop: number; scale: number }> | null) =>
    ({ innerHeight: 800, visualViewport: vv } as unknown as Window);

  it('con el teclado abierto es más baja, y eso es normal', () => {
    expect(describirVentana(leerVentana(vent({ height: 420, offsetTop: 0, scale: 1 }))))
      .toBe('ventana 420px de 800px');
  });

  it('ampliada se dice', () => {
    expect(describirVentana(leerVentana(vent({ height: 800, offsetTop: 0, scale: 1.4 }))))
      .toMatch(/ampliada x1\.4/);
  });

  it('corrida se dice', () => {
    expect(describirVentana(leerVentana(vent({ height: 800, offsetTop: 120, scale: 1 }))))
      .toMatch(/corrida 120px/);
  });

  it('sin visualViewport no revienta', () => {
    expect(leerVentana(vent(null)).altoVisible).toBe(800);
  });
});

describe('lo que acaba en el diario', () => {
  const tocar = (x = 100, y = 200) => {
    const ev = new Event('touchstart', { bubbles: true });
    Object.defineProperty(ev, 'touches', { value: [{ clientX: x, clientY: y }] });
    document.body.dispatchEvent(ev);
  };

  it('tras cuatro toques sin respuesta lo apunta, UNA sola vez', () => {
    const parar = vigilarToques();
    for (let i = 0; i < 6; i++) tocar();
    const texto = diarioComoTexto();
    expect(texto).toMatch(/los toques SÍ llegan pero no hacen nada/);
    expect(texto.match(/los toques SÍ llegan/g)!.length).toBe(1);
    parar();
  });

  it('dice si se insistía en el mismo sitio', () => {
    const parar = vigilarToques();
    for (let i = 0; i < 4; i++) tocar(100, 200);
    expect(diarioComoTexto()).toMatch(/insistiendo en el mismo sitio/);
    parar();
  });

  it('con tres toques no dice nada: no se ensucia el diario', () => {
    const parar = vigilarToques();
    for (let i = 0; i < 3; i++) tocar();
    expect(diarioComoTexto()).not.toMatch(/los toques SÍ llegan/);
    parar();
  });

  it('un click entre medias impide la falsa alarma', () => {
    const parar = vigilarToques();
    for (let i = 0; i < 3; i++) tocar();
    document.body.dispatchEvent(new Event('click', { bubbles: true }));
    for (let i = 0; i < 3; i++) tocar();
    expect(diarioComoTexto()).not.toMatch(/los toques SÍ llegan/);
    parar();
  });

  it('cuando vuelve a responder, lo apunta con cuánto duró', () => {
    const parar = vigilarToques();
    for (let i = 0; i < 4; i++) tocar();
    document.body.dispatchEvent(new Event('click', { bubbles: true }));
    expect(diarioComoTexto()).toMatch(/la pantalla volvió a responder tras \d+ s muerta/);
    parar();
  });

  it('al parar deja de escuchar', () => {
    const parar = vigilarToques();
    parar();
    for (let i = 0; i < 8; i++) tocar();
    expect(diarioComoTexto()).not.toMatch(/los toques SÍ llegan/);
  });
});
