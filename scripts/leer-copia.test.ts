import { describe, it, expect } from 'vitest';
import { aCsv, opciones, rutaOriginal, paginasDeclaradas } from './leer-copia.ts';

describe('los parámetros de la línea de órdenes', () => {
  it('coge los que llevan valor y los que no', () => {
    expect(opciones(['--carpeta', '/tmp/copia', '--csv', '--tabla', 'turnarounds']))
      .toEqual({ carpeta: '/tmp/copia', csv: true, tabla: 'turnarounds' });
  });

  it('un parámetro suelto al final no se come al siguiente', () => {
    expect(opciones(['--manifiesto', '--carpeta', '/tmp/c']))
      .toEqual({ manifiesto: true, carpeta: '/tmp/c' });
  });

  it('lo que no empieza por -- se ignora', () => {
    expect(opciones(['basura', '--csv'])).toEqual({ csv: true });
  });
});

describe('de qué ruta venía cada fichero', () => {
  it('se deduce del nombre de la carpeta descargada', () => {
    expect(rutaOriginal('/Descargas/copias/diaria/2026-03-01', 'turnarounds/0000.ndjson.enc'))
      .toBe('copias/diaria/2026-03-01/turnarounds/0000.ndjson.enc');
  });

  it('una barra de más al final no la estropea', () => {
    expect(rutaOriginal('/Descargas/copias/mensual/2026-03-01/', 'manifiesto.json.enc'))
      .toBe('copias/mensual/2026-03-01/manifiesto.json.enc');
  });

  it('se puede decir a mano cuando la carpeta se renombró', () => {
    /*
     * Bajar una copia a Descargas y cambiarle el nombre sin pensarlo es de lo
     * más normal. Sin esta salida, la copia no se abre el día que hace falta.
     */
    expect(rutaOriginal('/Descargas/lo-de-marzo', 'profiles/0000.ndjson.enc', 'copias/diaria/2026-03-01'))
      .toBe('copias/diaria/2026-03-01/profiles/0000.ndjson.enc');
  });
});

describe('el CSV para abrir en Excel', () => {
  it('pone todas las columnas que aparezcan, no sólo las de la primera fila', () => {
    // En JSONB no todas las filas traen las mismas claves.
    const csv = aCsv([{ a: 1 }, { b: 2 }]);
    expect(csv.split('\n')[0]).toBe('a;b');
    expect(csv.split('\n')[1]).toBe('1;');
  });

  it('una coma dentro de un campo no parte la columna', () => {
    expect(aCsv([{ t: 'llegó tarde, sin avisar' }]).split('\n')[1])
      .toBe('"llegó tarde, sin avisar"');
  });

  it('un salto de línea dentro de un campo va entrecomillado', () => {
    expect(aCsv([{ t: 'uno\ndos' }]).split('\n').slice(1).join('\n')).toBe('"uno\ndos"\n');
  });

  it('las comillas de dentro se doblan, como manda el formato', () => {
    expect(aCsv([{ t: 'dijo "no"' }]).split('\n')[1]).toBe('"dijo ""no"""');
  });

  it('el punto y coma es el separador, así que también se escapa', () => {
    // Se usa punto y coma porque es lo que espera un Excel en español.
    expect(aCsv([{ t: 'a;b' }]).split('\n')[1]).toBe('"a;b"');
  });

  it('un objeto dentro de la fila sale como JSON, no como [object Object]', () => {
    expect(aCsv([{ times: { tango: '70' } }]).split('\n')[1]).toBe('"{""tango"":""70""}"');
  });

  it('los nulos salen en blanco, no como «null»', () => {
    expect(aCsv([{ a: null, b: undefined, c: 'x' }]).split('\n')[1]).toBe(';;x');
  });

  it('sin filas no inventa una cabecera', () => {
    expect(aCsv([])).toBe('');
  });
});


describe('qué páginas forman una copia', () => {
  it('las nombra el manifiesto, con cuatro cifras', () => {
    expect(paginasDeclaradas(3)).toEqual([
      '0000.ndjson.enc', '0001.ndjson.enc', '0002.ndjson.enc',
    ]);
  });

  it('ninguna cuando la tabla no tiene filas', () => {
    expect(paginasDeclaradas(0)).toEqual([]);
  });

  it('ordenan bien como texto pasada la página 9', () => {
    /*
     * Con cuatro cifras, ordenar alfabéticamente es ordenar por número. Sin
     * ellas, «10» iría antes que «9» y las filas saldrían desordenadas al
     * juntar las páginas. `flight_cpm_data` tiene 24.
     */
    const p = paginasDeclaradas(24);
    expect([...p].sort()).toEqual(p);
    expect(p[9]).toBe('0009.ndjson.enc');
    expect(p[10]).toBe('0010.ndjson.enc');
  });

  it('detecta los restos de una ejecución anterior', () => {
    // Una copia que antes tenía 8 páginas y ahora 4 deja 4 huérfanas. El
    // lector las leía como datos buenos.
    const declaradas = paginasDeclaradas(4);
    const enDisco = paginasDeclaradas(8);
    expect(enDisco.filter((f) => !declaradas.includes(f))).toEqual([
      '0004.ndjson.enc', '0005.ndjson.enc', '0006.ndjson.enc', '0007.ndjson.enc',
    ]);
  });
});
