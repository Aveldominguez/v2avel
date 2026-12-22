/**
 * Las horas en el registro por bloques.
 *
 * Lo que de verdad se fija aquí: que el «cuándo» de cada hora se pueda
 * averiguar comparando, porque `times` no lo guarda, y que una hora que no
 * cambia conserve su instante — si no, la marca de agua reenviaría la escala
 * entera en cada guardado.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import type { TimeFieldConfig } from '@/types/turnaround';
import {
  PREFIJO,
  campoDeTiempo,
  esCampoDeTiempo,
  claveDelCampo,
  textoDeTiempo,
  clavesDeTiempos,
  cambiosDeTiempos,
  leerMemoria,
  guardarMemoria,
  olvidarMemoria,
  CLAVE,
  TOPE_DE_CLAVES,
  type MemoriaDeTiempos,
} from './tiemposDelRegistro';

const campos = (...claves: string[]): Pick<TimeFieldConfig, 'key' | 'countKey'>[] =>
  claves.map((k) => ({ key: k as TimeFieldConfig['key'] }));

const AYER = 1_766_000_000_000;
const HOY = 1_766_300_000_000;

describe('el nombre del campo', () => {
  it('una hora se anota como tiempos.<clave>', () => {
    expect(campoDeTiempo('chocksOnArrival')).toBe('tiempos.chocksOnArrival');
    expect(PREFIJO).toBe('tiempos.');
  });

  it('se reconoce lo que es de este bloque y lo que no', () => {
    expect(esCampoDeTiempo('tiempos.chocksOff')).toBe(true);
    expect(esCampoDeTiempo('wizz-hold-a32111')).toBe(false);
    expect(esCampoDeTiempo('')).toBe(false);
  });

  it('se puede volver de la anotación a la clave de times', () => {
    expect(claveDelCampo('tiempos.loadingEnd')).toBe('loadingEnd');
    expect(claveDelCampo('otra-cosa')).toBeNull();
  });
});

describe('el valor como texto', () => {
  it('una hora es su texto, sin espacios de sobra', () => {
    expect(textoDeTiempo('  10:45 ')).toBe('10:45');
  });

  it('nada es cadena vacía, venga de null o de undefined', () => {
    expect(textoDeTiempo(null)).toBe('');
    expect(textoDeTiempo(undefined)).toBe('');
  });

  it('un sí se escribe en palabras, que es como se lee', () => {
    expect(textoDeTiempo(true)).toBe('sí');
  });

  it('una casilla sin marcar no es un dato: sale vacía, no «no»', () => {
    expect(textoDeTiempo(false)).toBe('');
  });

  it('un recuento es su número', () => {
    expect(textoDeTiempo(4)).toBe('4');
    expect(textoDeTiempo(0)).toBe('0');
  });

  it('un número imposible no se cuela', () => {
    expect(textoDeTiempo(NaN)).toBe('');
    expect(textoDeTiempo(Infinity)).toBe('');
  });
});

describe('qué claves son horas', () => {
  // `pushBackTime` sale siempre, venga o no en la rejilla: ver el describe
  // «el Fin Push Back, que tampoco sale en ninguna rejilla» más abajo. Por
  // eso aquí se descuenta, para que estas pruebas sigan hablando de lo suyo.
  const deLaRejilla = (...ks: string[]) =>
    clavesDeTiempos(campos(...ks)).filter((k) => k !== 'pushBackTime');

  it('las de la rejilla de la aerolínea', () => {
    expect(deLaRejilla('chocksOnArrival', 'chocksOff')).toEqual([
      'chocksOnArrival', 'chocksOff',
    ]);
  });

  it('y el recuento que acompaña a un sí/no, que vive en otra clave', () => {
    const c: Pick<TimeFieldConfig, 'key' | 'countKey'>[] = [
      { key: 'ropeCount' as TimeFieldConfig['key'], countKey: 'ringCount' as TimeFieldConfig['key'] },
    ];
    expect(clavesDeTiempos(c).filter((k) => k !== 'pushBackTime').sort())
      .toEqual(['ringCount', 'ropeCount']);
  });

  it('sin repetir, aunque dos filas apunten a lo mismo', () => {
    expect(deLaRejilla('chocksOff', 'chocksOff')).toEqual(['chocksOff']);
  });
});

describe('comparar las horas con las de la última vez', () => {
  it('la primera vez, lo que tenga valor se sella con la hora de ahora', () => {
    const r = cambiosDeTiempos(
      { chocksOnArrival: '10:30', chocksOff: null },
      campos('chocksOnArrival', 'chocksOff'),
      {}, HOY, 'yo',
    );
    expect(r.valores).toHaveLength(1);
    expect(r.valores[0]).toMatchObject({
      fieldDefinitionId: 'tiempos.chocksOnArrival',
      value: '10:30',
      updatedBy: 'yo',
    });
    expect(r.valores[0].updatedAt.getTime()).toBe(HOY);
    expect(r.cambiadas).toBe(1);
  });

  it('una hora que nunca ha tenido valor no se anota', () => {
    const r = cambiosDeTiempos({}, campos('chocksOff', 'loadingEnd'), {}, HOY, 'yo');
    expect(r.valores).toEqual([]);
    expect(r.cambiadas).toBe(0);
  });

  /*
   * Ésta es la que sostiene todo lo demás. Si una hora que no ha cambiado
   * volviera con la hora de ahora, su `updatedAt` pasaría por delante de la
   * marca de agua en CADA guardado y el registro se llenaría de filas
   * idénticas: exactamente el fallo de los duplicados del 21/12, otra vez.
   */
  it('una hora que no cambia conserva su instante', () => {
    const memoria: MemoriaDeTiempos = { 'tiempos.chocksOnArrival': { v: '10:30', t: AYER } };
    const r = cambiosDeTiempos({ chocksOnArrival: '10:30' }, campos('chocksOnArrival'), memoria, HOY, 'yo');
    expect(r.valores[0].updatedAt.getTime()).toBe(AYER);
    expect(r.cambiadas).toBe(0);
  });

  it('una hora corregida se sella con la hora de ahora', () => {
    const memoria: MemoriaDeTiempos = { 'tiempos.chocksOnArrival': { v: '10:30', t: AYER } };
    const r = cambiosDeTiempos({ chocksOnArrival: '10:35' }, campos('chocksOnArrival'), memoria, HOY, 'yo');
    expect(r.valores[0].value).toBe('10:35');
    expect(r.valores[0].updatedAt.getTime()).toBe(HOY);
    expect(r.cambiadas).toBe(1);
  });

  /*
   * Borrar una hora mal apuntada es media faena del turno. Si el borrado no se
   * anotara, el registro seguiría enseñando la hora que el agente quitó.
   */
  it('una hora BORRADA se anota, con el valor vacío', () => {
    const memoria: MemoriaDeTiempos = { 'tiempos.chocksOff': { v: '12:00', t: AYER } };
    const r = cambiosDeTiempos({ chocksOff: null }, campos('chocksOff'), memoria, HOY, 'yo');
    expect(r.valores).toHaveLength(1);
    expect(r.valores[0].value).toBe('');
    expect(r.valores[0].updatedAt.getTime()).toBe(HOY);
    expect(r.cambiadas).toBe(1);
  });

  it('y una vez borrada, seguir vacía ya no es un cambio', () => {
    const memoria: MemoriaDeTiempos = { 'tiempos.chocksOff': { v: '', t: HOY } };
    const r = cambiosDeTiempos({ chocksOff: null }, campos('chocksOff'), memoria, HOY + 9999, 'yo');
    expect(r.cambiadas).toBe(0);
    expect(r.valores[0].updatedAt.getTime()).toBe(HOY);
  });

  it('devuelve todas las conocidas, no sólo las que cambian: filtrar es cosa de la marca', () => {
    const memoria: MemoriaDeTiempos = {
      'tiempos.chocksOnArrival': { v: '10:30', t: AYER },
      'tiempos.loadingEnd': { v: '11:00', t: AYER },
    };
    const r = cambiosDeTiempos(
      { chocksOnArrival: '10:30', loadingEnd: '11:05' },
      campos('chocksOnArrival', 'loadingEnd'),
      memoria, HOY, 'yo',
    );
    expect(r.valores).toHaveLength(2);
    expect(r.cambiadas).toBe(1);
  });

  /*
   * Cambiar de modelo de avión a media escala cambia la rejilla. Una hora que
   * se apuntó cuando sí se pedía no puede desaparecer del registro por eso.
   */
  it('una hora que ya no está en la rejilla se conserva', () => {
    const memoria: MemoriaDeTiempos = { 'tiempos.stairsTime': { v: '10:40', t: AYER } };
    const r = cambiosDeTiempos({ chocksOff: '12:00' }, campos('chocksOff'), memoria, HOY, 'yo');
    const ids = r.valores.map((v) => v.fieldDefinitionId).sort();
    expect(ids).toEqual(['tiempos.chocksOff', 'tiempos.stairsTime']);
    expect(r.memoria['tiempos.stairsTime'].t).toBe(AYER);
  });

  it('sin times no revienta y no anota nada', () => {
    expect(cambiosDeTiempos(null, campos('chocksOff'), {}, HOY, 'yo').valores).toEqual([]);
    expect(cambiosDeTiempos(undefined, campos('chocksOff'), {}, HOY, 'yo').valores).toEqual([]);
  });

  it('un sí/no cuenta como cualquier otra hora', () => {
    const r = cambiosDeTiempos({ cargoArrival: true }, campos('cargoArrival'), {}, HOY, 'yo');
    expect(r.valores[0]).toMatchObject({ fieldDefinitionId: 'tiempos.cargoArrival', value: 'sí' });
  });

  // Desmarcar es un cambio y deja fila. Lo que cambió el 22/12 es el valor con
  // el que la deja: vacío, igual que una hora borrada. Ver la W61701, abajo.
  it('pasar de marcada a sin marcar es un cambio, no un olvido', () => {
    const memoria: MemoriaDeTiempos = { 'tiempos.cargoArrival': { v: 'sí', t: AYER } };
    const r = cambiosDeTiempos({ cargoArrival: false }, campos('cargoArrival'), memoria, HOY, 'yo');
    expect(r.valores[0].value).toBe('');
    expect(r.cambiadas).toBe(1);
  });

  it('la memoria que devuelve sirve tal cual para la vuelta siguiente', () => {
    const uno = cambiosDeTiempos({ chocksOff: '12:00' }, campos('chocksOff'), {}, AYER, 'yo');
    const dos = cambiosDeTiempos({ chocksOff: '12:00' }, campos('chocksOff'), uno.memoria, HOY, 'yo');
    expect(dos.cambiadas).toBe(0);
    expect(dos.valores[0].updatedAt.getTime()).toBe(AYER);
  });
});

/*
 * Lo que enseñó la primera escala real con esto encendido.
 *
 * W61701 del 22/12/2026, Wizz en puerta. 17 filas de horas, y el cotejo
 * contra la escala salió limpio: las 15 claves anotadas coincidían con lo
 * que tenía `times`. Pero seis de esas filas no decían nada.
 */
describe('la memoria que dejó la v4.942', () => {
  it('un «no» guardado por la versión anterior se lee como vacío', () => {
    localStorage.setItem('v2avel.tiempos.esc', JSON.stringify({
      'tiempos.aviArrival': { v: 'no', t: AYER },
      'tiempos.chocksOff': { v: '10:53', t: AYER },
    }));
    expect(leerMemoria('esc')).toEqual({
      'tiempos.aviArrival': { v: '', t: AYER },
      'tiempos.chocksOff': { v: '10:53', t: AYER },
    });
  });

  it('así no deja una fila de borrado por cada casilla sin tocar', () => {
    localStorage.setItem('v2avel.tiempos.esc', JSON.stringify({
      'tiempos.aviArrival': { v: 'no', t: AYER },
    }));
    const r = cambiosDeTiempos(
      { aviArrival: false } as unknown as Parameters<typeof cambiosDeTiempos>[0],
      campos('aviArrival'), leerMemoria('esc'), HOY, 'yo',
    );
    expect(r.cambiadas).toBe(0);
    expect(r.valores[0].updatedAt.getTime()).toBe(AYER);
  });
});

describe('los muelles de más', () => {
  it('pedir 1ª Muelle pide también el 2º, el 3º y el 4º', () => {
    expect(clavesDeTiempos(campos('dock1'))).toEqual(
      expect.arrayContaining(['dock1', 'dock2', 'dock3', 'dock4']),
    );
  });

  it('las horas de la W61701 que se habían quedado fuera', () => {
    const r = cambiosDeTiempos(
      { dock1: '09:58', dock2: '10:17', dock3: '10:24' } as unknown as Parameters<typeof cambiosDeTiempos>[0],
      campos('dock1'), {}, HOY, 'yo',
    );
    expect(r.valores.map((v) => `${v.fieldDefinitionId}=${v.value}`)).toEqual([
      'tiempos.dock1=09:58', 'tiempos.dock2=10:17', 'tiempos.dock3=10:24',
    ]);
  });

  it('los muelles que no se usan no dejan fila', () => {
    const r = cambiosDeTiempos(
      { dock1: '09:58' } as unknown as Parameters<typeof cambiosDeTiempos>[0],
      campos('dock1'), {}, HOY, 'yo',
    );
    expect(r.valores).toHaveLength(1);
  });
});

/**
 * El mismo agujero que los muelles, en otra hora.
 *
 * La W9001 de prueba del 22/12/2026 guardó `pushBackTime: "10:30"` en la
 * escala y no dejó fila en el registro: `getPushBackField()` es una función
 * suelta que ningún selector de rejilla llama.
 */
describe('el Fin Push Back, que tampoco sale en ninguna rejilla', () => {
  it('se pide siempre, aunque la rejilla no lo nombre', () => {
    expect(clavesDeTiempos(campos('chocksOff'))).toContain('pushBackTime');
  });

  it('la hora de la W9001 que se había quedado fuera', () => {
    const r = cambiosDeTiempos(
      { chocksOff: '10:25', pushBackTime: '10:30' } as unknown as Parameters<typeof cambiosDeTiempos>[0],
      campos('chocksOff'), {}, HOY, 'yo',
    );
    expect(r.valores.map((v) => `${v.fieldDefinitionId}=${v.value}`)).toEqual(
      expect.arrayContaining(['tiempos.pushBackTime=10:30']),
    );
  });

  it('una escala sin push back no se llena de filas vacías', () => {
    const r = cambiosDeTiempos(
      { chocksOff: '10:25' } as unknown as Parameters<typeof cambiosDeTiempos>[0],
      campos('chocksOff'), {}, HOY, 'yo',
    );
    expect(r.valores).toHaveLength(1);
  });
});

describe('la W61701: seis filas que no decían nada', () => {
  it('las casillas apagadas de una escala normal no dejan ni una fila', () => {
    const r = cambiosDeTiempos(
      {
        aviArrival: false, aviDeparture: false, acu: false, asu: false,
        mailArrival: false, cargoArrival: false, chocksOnArrival: '09:28',
      } as unknown as Parameters<typeof cambiosDeTiempos>[0],
      campos('aviArrival', 'aviDeparture', 'acu', 'asu', 'mailArrival',
             'cargoArrival', 'chocksOnArrival'),
      {}, HOY, 'yo',
    );
    expect(r.valores.map((v) => v.fieldDefinitionId)).toEqual(['tiempos.chocksOnArrival']);
    expect(r.cambiadas).toBe(1);
  });

  /*
   * Y lo que importa: no se pierde nada por esto. Desmarcar una casilla que
   * estaba marcada SÍ es un dato —dice «ya no»— y deja su fila, igual que una
   * hora borrada. Lo único que no deja fila es lo que nunca estuvo.
   */
  it('desmarcar una casilla que estaba marcada sí se anota, con valor vacío', () => {
    const memoria: MemoriaDeTiempos = { 'tiempos.aviArrival': { v: 'sí', t: AYER } };
    const r = cambiosDeTiempos(
      { aviArrival: false } as unknown as Parameters<typeof cambiosDeTiempos>[0],
      campos('aviArrival'), memoria, HOY, 'yo',
    );
    expect(r.valores).toHaveLength(1);
    expect(r.valores[0].value).toBe('');
    expect(r.valores[0].updatedAt.getTime()).toBe(HOY);
    expect(r.cambiadas).toBe(1);
  });

  it('una casilla marcada deja su fila', () => {
    const r = cambiosDeTiempos(
      { aviArrival: true } as unknown as Parameters<typeof cambiosDeTiempos>[0],
      campos('aviArrival'), {}, HOY, 'yo',
    );
    expect(r.valores[0].value).toBe('sí');
  });

  it('una casilla apagada que sigue apagada no vuelve a contar', () => {
    const memoria: MemoriaDeTiempos = { 'tiempos.aviArrival': { v: '', t: AYER } };
    const r = cambiosDeTiempos(
      { aviArrival: false } as unknown as Parameters<typeof cambiosDeTiempos>[0],
      campos('aviArrival'), memoria, HOY, 'yo',
    );
    expect(r.cambiadas).toBe(0);
    expect(r.valores[0].updatedAt.getTime()).toBe(AYER);
  });
});

describe('la memoria en el almacén del móvil', () => {
  const ESC = 'escala-de-prueba';
  beforeEach(() => { olvidarMemoria(ESC); });

  it('se guarda y se vuelve a leer igual', () => {
    const m: MemoriaDeTiempos = { 'tiempos.chocksOff': { v: '12:00', t: AYER } };
    guardarMemoria(ESC, m);
    expect(leerMemoria(ESC)).toEqual(m);
  });

  it('sin nada guardado, vacía', () => {
    expect(leerMemoria(ESC)).toEqual({});
  });

  it('un JSON a medias no revienta: se empieza de cero', () => {
    localStorage.setItem(CLAVE(ESC), '{esto no es json');
    expect(leerMemoria(ESC)).toEqual({});
  });

  it('se descarta la basura campo a campo, y lo bueno se queda', () => {
    localStorage.setItem(CLAVE(ESC), JSON.stringify({
      'tiempos.bueno': { v: '10:00', t: AYER },
      'tiempos.sinHora': { v: '10:00' },
      'tiempos.horaMala': { v: '10:00', t: 'ayer' },
      'tiempos.horaCero': { v: '10:00', t: 0 },
      'tiempos.sinValor': { t: AYER },
      'tiempos.nada': null,
    }));
    expect(leerMemoria(ESC)).toEqual({ 'tiempos.bueno': { v: '10:00', t: AYER } });
  });

  it('una lista en vez de un objeto se descarta entera', () => {
    localStorage.setItem(CLAVE(ESC), JSON.stringify([1, 2, 3]));
    expect(leerMemoria(ESC)).toEqual({});
  });

  it('olvidar la deja como si nunca hubiera existido', () => {
    guardarMemoria(ESC, { 'tiempos.chocksOff': { v: '12:00', t: AYER } });
    olvidarMemoria(ESC);
    expect(leerMemoria(ESC)).toEqual({});
  });

  it('si hay que recortar, se tiran las más viejas y no las últimas tocadas', () => {
    const m: MemoriaDeTiempos = {};
    for (let i = 0; i < TOPE_DE_CLAVES + 20; i++) m[`tiempos.c${i}`] = { v: 'x', t: AYER + i };
    guardarMemoria(ESC, m);
    const leída = leerMemoria(ESC);
    expect(Object.keys(leída)).toHaveLength(TOPE_DE_CLAVES);
    // La más nueva sigue; la más vieja no.
    expect(leída[`tiempos.c${TOPE_DE_CLAVES + 19}`]).toBeTruthy();
    expect(leída['tiempos.c0']).toBeUndefined();
  });

  it('cada escala tiene la suya', () => {
    guardarMemoria('a', { 'tiempos.chocksOff': { v: '1', t: AYER } });
    guardarMemoria('b', { 'tiempos.chocksOff': { v: '2', t: AYER } });
    expect(leerMemoria('a')['tiempos.chocksOff'].v).toBe('1');
    expect(leerMemoria('b')['tiempos.chocksOff'].v).toBe('2');
    olvidarMemoria('a'); olvidarMemoria('b');
  });
});
