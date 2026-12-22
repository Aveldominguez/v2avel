/**
 * El envío automático del diario al calzar.
 *
 * Lo que hay que defender aquí no es que mande, sino que NO mande de más:
 * esto se dispara desde un efecto que corre en cada render del formulario,
 * con el guardado automático pasando cada tres segundos por encima. Un fallo
 * de cuenta no se nota en pantalla —el agente no ve nada— y aparece una
 * semana después como doscientos reportes en el panel.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const enviar = vi.fn(
  async (..._a: unknown[]) => 'enviado' as const,
);
vi.mock('@/lib/enviarElDiario', () => ({
  enviarElDiario: (...a: unknown[]) => enviar(...a),
}));

import { diarioAlCalzar, esCalzo, yaSeMandó, CALZOS } from './diarioAlCalzar';
import { ponerInterruptor } from './interruptores';

const YO = { id: 'u1', email: 'a@b.c' };
const ESCALA = 'e1';

describe('a qué horas se engancha', () => {
  it('a las dos de calzos, la de llegada y la de salida', () => {
    expect(Object.keys(CALZOS).sort()).toEqual(['chocksOff', 'chocksOnArrival']);
    expect(esCalzo('chocksOnArrival')).toBe(true);
    expect(esCalzo('chocksOff')).toBe(true);
  });

  it('y a ninguna otra', () => {
    expect(esCalzo('loadingStart')).toBe(false);
    expect(esCalzo('dock2')).toBe(false);
    expect(esCalzo('')).toBe(false);
  });
});

describe('cuándo manda el diario solo', () => {
  beforeEach(() => {
    localStorage.clear();
    enviar.mockClear();
  });
  afterEach(() => vi.restoreAllMocks());

  it('al pasar de no tener hora a tenerla', () => {
    expect(diarioAlCalzar(YO, ESCALA, 'chocksOff', '', '10:25', 'W9002')).toBe(true);
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(enviar.mock.calls[0][1]).toEqual({
      tipo: 'calzos', cuál: 'Calzos Salida', vuelo: 'W9002',
    });
  });

  it('una hora que no estaba puesta y sigue sin estarlo no manda nada', () => {
    expect(diarioAlCalzar(YO, ESCALA, 'chocksOff', '', '', 'W9002')).toBe(false);
    expect(diarioAlCalzar(YO, ESCALA, 'chocksOff', undefined, null, 'W9002')).toBe(false);
    expect(enviar).not.toHaveBeenCalled();
  });

  /*
   * Corregir es lo normal: se apunta 10:25, se ve que eran 10:27 y se
   * cambia. Eso no es calzar otra vez.
   */
  it('corregir una hora ya puesta no manda nada', () => {
    expect(diarioAlCalzar(YO, ESCALA, 'chocksOff', '10:25', '10:27', 'W9002')).toBe(false);
    expect(enviar).not.toHaveBeenCalled();
  });

  it('borrar la hora tampoco', () => {
    expect(diarioAlCalzar(YO, ESCALA, 'chocksOff', '10:25', '', 'W9002')).toBe(false);
    expect(enviar).not.toHaveBeenCalled();
  });

  it('una hora que no es de calzos no manda nada', () => {
    expect(diarioAlCalzar(YO, ESCALA, 'loadingStart', '', '09:45', 'W9002')).toBe(false);
    expect(enviar).not.toHaveBeenCalled();
  });

  it('sin sesión no manda nada', () => {
    expect(diarioAlCalzar(null, ESCALA, 'chocksOff', '', '10:25', 'W9002')).toBe(false);
    expect(diarioAlCalzar({ id: '' }, ESCALA, 'chocksOff', '', '10:25', 'W9002')).toBe(false);
    expect(enviar).not.toHaveBeenCalled();
  });

  it('sin escala no manda nada', () => {
    expect(diarioAlCalzar(YO, '', 'chocksOff', '', '10:25', 'W9002')).toBe(false);
    expect(enviar).not.toHaveBeenCalled();
  });

  it('con el interruptor apagado no manda nada', () => {
    ponerInterruptor('diario-al-calzar', false);
    expect(diarioAlCalzar(YO, ESCALA, 'chocksOff', '', '10:25', 'W9002')).toBe(false);
    expect(enviar).not.toHaveBeenCalled();
  });
});

describe('una vez por calzo y por escala, y no más', () => {
  beforeEach(() => {
    localStorage.clear();
    enviar.mockClear();
  });

  it('el segundo intento del mismo calzo no manda', () => {
    diarioAlCalzar(YO, ESCALA, 'chocksOff', '', '10:25', 'W9002');
    expect(diarioAlCalzar(YO, ESCALA, 'chocksOff', '', '10:25', 'W9002')).toBe(false);
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  /*
   * Se apunta ANTES de mandar. El insert tarda, y mientras tanto el efecto
   * del formulario puede volver a pasar por aquí con la misma hora: si la
   * cuenta se llevara al terminar, saldrían dos reportes de la misma hora.
   */
  it('queda apuntado nada más disparar, sin esperar a que el envío acabe', () => {
    diarioAlCalzar(YO, ESCALA, 'chocksOff', '', '10:25', 'W9002');
    expect(yaSeMandó(ESCALA, 'chocksOff')).toBe(true);
  });

  it('el calzo de llegada y el de salida se cuentan por separado', () => {
    diarioAlCalzar(YO, ESCALA, 'chocksOnArrival', '', '09:00', 'W9001');
    diarioAlCalzar(YO, ESCALA, 'chocksOff', '', '10:25', 'W9002');
    expect(enviar).toHaveBeenCalledTimes(2);
    expect(enviar.mock.calls.map((c) => (c[1] as { cuál: string }).cuál))
      .toEqual(['Calzos Llegada', 'Calzos Salida']);
  });

  it('otra escala vuelve a tener sus dos envíos', () => {
    diarioAlCalzar(YO, ESCALA, 'chocksOff', '', '10:25', 'W9002');
    diarioAlCalzar(YO, 'e2', 'chocksOff', '', '11:30', 'W9004');
    expect(enviar).toHaveBeenCalledTimes(2);
  });

  /*
   * Sin almacén no hay forma de llevar la cuenta, y entonces lo sensato es
   * callarse: un reporte que falta se pide, doscientos que sobran tapan el
   * panel justo el día que hace falta mirarlo.
   */
  it('si no se puede llevar la cuenta, no manda', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    expect(diarioAlCalzar(YO, ESCALA, 'chocksOff', '', '10:25', 'W9002')).toBe(false);
    expect(enviar).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});

describe('lo que no puede pasar nunca', () => {
  beforeEach(() => {
    localStorage.clear();
    enviar.mockClear();
  });

  it('un envío que falla no revienta ni devuelve nada raro', async () => {
    enviar.mockImplementationOnce(async () => {
      throw new Error('sin cobertura');
    });
    expect(() => diarioAlCalzar(YO, ESCALA, 'chocksOff', '', '10:25', 'W9002')).not.toThrow();
    await Promise.resolve();
  });

  it('no espera al envío: devuelve antes de que el insert conteste', () => {
    let resolver: (v: 'enviado') => void = () => {};
    enviar.mockImplementationOnce(() => new Promise((r) => { resolver = r; }));
    expect(diarioAlCalzar(YO, ESCALA, 'chocksOff', '', '10:25', 'W9002')).toBe(true);
    resolver('enviado');
  });
});
