import { describe, it, expect } from 'vitest';
import {
  diagnosticar, comoContarlo, comoContarElAlmacen, esMarca, APRETADO,
  type Marca,
} from './marcaDeInstalacion';

/**
 * El 19/12/2026 a las 09:25 la app dejó de responder, y a las 09:26:15
 * arrancó con el diario vacío: anoche tenía sus 400 anotaciones de tope.
 * Se perdió entero el almacenamiento local, y con él toda la prueba de lo que
 * había pasado un minuto antes.
 *
 * Nada de la app lo borra. Las dos explicaciones posibles piden respuestas
 * contrarias —si el usuario quitó el icono, hay que avisarle de lo que eso se
 * lleva; si lo tiró iOS, es un fallo que arreglar— y desde el diario no se
 * distinguen. Por eso la marca se escribe en dos almacenes con vidas
 * distintas.
 */

const marca = (desde = '2026-11-20T08:00:00.000Z', arranques = 120): Marca =>
  ({ desde, arranques });

describe('qué le ha pasado al almacenamiento', () => {
  it('con las dos marcas puestas, no ha pasado nada', () => {
    expect(diagnosticar(marca(), marca())).toBe('normal');
    expect(comoContarlo('normal', marca())).toBeNull();
  });

  it('LA CLAVE: sin datos pero con el paquete precargado, NO se reinstaló', () => {
    // Quitar el icono de la pantalla de inicio se lleva los dos almacenes.
    // Que quede uno significa que la instalación sigue viva y los datos no.
    expect(diagnosticar(null, marca())).toBe('almacen-borrado');
    const texto = comoContarlo('almacen-borrado', marca());
    expect(texto).toContain('NO se ha reinstalado');
    expect(texto).toContain('se ha perdido');
  });

  it('y dice desde cuándo estaba instalada, que es lo que lo demuestra', () => {
    expect(comoContarlo('almacen-borrado', marca('2026-11-20T08:00:00.000Z', 120)))
      .toContain('2026-11-20');
    expect(comoContarlo('almacen-borrado', marca('2026-11-20T08:00:00.000Z', 120)))
      .toContain('120 arranques');
  });

  it('sin ninguna de las dos, o es nueva o la borraron entera', () => {
    expect(diagnosticar(null, null)).toBe('primera-vez');
    expect(comoContarlo('primera-vez', null)).toContain('volvió a añadir');
  });

  it('con datos pero sin paquete, lo desalojado fue la caché', () => {
    expect(diagnosticar(marca(), null)).toBe('cache-borrada');
    expect(comoContarlo('cache-borrada', null)).toContain('caché');
  });
});

describe('qué se acepta como marca', () => {
  it('la buena vale', () => {
    expect(esMarca({ desde: '2026-11-20T08:00:00.000Z', arranques: 1 })).toBe(true);
  });

  it('basura, no', () => {
    expect(esMarca(null)).toBe(false);
    expect(esMarca({ desde: 123, arranques: 1 })).toBe(false);
    expect(esMarca({ desde: 'x' })).toBe(false);
    expect(esMarca('x')).toBe(false);
  });
});

describe('el aviso de almacén apretado', () => {
  const MB = 1024 * 1024;

  it('con sitio de sobra no se dice nada: una línea por arranque es ruido', () => {
    expect(comoContarElAlmacen(10 * MB, 100 * MB)).toBeNull();
  });

  it('al 85 % avisa, con las cifras', () => {
    const t = comoContarElAlmacen(85 * MB, 100 * MB);
    expect(t).toContain('85 %');
    expect(t).toContain('85.0 MB de 100.0 MB');
  });

  it('justo en el umbral ya avisa', () => {
    expect(comoContarElAlmacen(APRETADO * 100 * MB, 100 * MB)).not.toBeNull();
  });

  it('sin medidor no se inventa nada', () => {
    expect(comoContarElAlmacen(0, 0)).toBeNull();
  });
});
