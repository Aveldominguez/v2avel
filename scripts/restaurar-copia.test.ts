import { describe, it, expect } from 'vitest';
import { entreDolares, nombreSeguro, sqlDeEntrada, sqlDeSalida, sqlDeTabla } from './restaurar-copia.ts';

describe('el SQL que restaura una copia', () => {
  it('antes de borrar nada, mira si ya hay escalas o usuarios', () => {
    // Es lo que impide que, lanzado contra producción, se la lleve por delante.
    const sql = sqlDeEntrada(['turnarounds', 'profiles'], 'una prueba');
    expect(sql.indexOf('YA TIENE escalas')).toBeGreaterThan(0);
    expect(sql.indexOf('YA TIENE escalas')).toBeLessThan(sql.indexOf('TRUNCATE'));
    expect(sql).toContain('ON_ERROR_STOP on');
  });

  it('todo va en una sola transacción, y se cuenta antes de confirmar', () => {
    expect(sqlDeEntrada(['turnarounds'], 'x')).toContain('BEGIN;');
    const fin = sqlDeSalida([{ tabla: 'turnarounds', filas: 3 }]);
    expect(fin.indexOf('Se deshace todo')).toBeLessThan(fin.indexOf('COMMIT;'));
  });

  it('un texto con las comillas de dólar dentro no se sale de su sitio', () => {
    const texto = 'a $copia$ b $copia0$ c';
    const sql = entreDolares(texto);
    const marca = /^\$copia\d*\$/.exec(sql)![0];
    expect(texto).not.toContain(marca);
    expect(sql).toBe(`${marca}${texto}${marca}`);
  });

  it('un nombre de tabla que no lo parece no llega al SQL', () => {
    expect(() => nombreSeguro('x; DROP TABLE y')).toThrow(/raro/);
  });

  it('comprueba las columnas de TODAS las filas, no sólo las de la primera', () => {
    const sql = [...sqlDeTabla('informes', ['{"id":1}', '{"id":2,"nueva":3}'])].join('');
    expect(sql).toContain("'nueva'");
  });

  it('una tabla vacía no genera nada', () => {
    expect([...sqlDeTabla('informes', [])]).toEqual([]);
  });
});
