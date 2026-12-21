/**
 * Fase 2 de PLAN_POR_BLOQUES.md.
 *
 * El riesgo de esta fase es uno solo y es grave: que una fila que llega del
 * servidor pise una bodega que el agente está escribiendo en ese momento. Las
 * pruebas de aquí van casi todas a eso.
 */
import { describe, it, expect } from 'vitest';
import type { FieldValue } from '@/types/turnaround';
import {
  mezclarConElRegistro,
  vigentesDeBodega,
  type AnotacionDeBodega,
} from './bodegasDelRegistro';

const YO = '3730e0e9-1a29-4b00-b972-88de1ae78000';
const OTRO = '41778992-28da-42e9-94ab-4d0b66164c62';

const T = (iso: string) => new Date(iso).getTime();
const AYER = '2026-12-20T09:10:00.000Z';
const HOY = '2026-12-21T07:45:00.000Z';
const LUEGO = '2026-12-21T07:46:00.000Z';

const campo = (id: string, valor: string, cuando: string): FieldValue =>
  ({ fieldDefinitionId: id, value: valor, updatedAt: new Date(cuando) }) as FieldValue;

const anotación = (
  id: string,
  valor: string,
  cuando: string,
  autor = OTRO,
  nombre: string | null = 'Abel',
): AnotacionDeBodega => ({
  campo: id,
  valor,
  anotado_en: cuando,
  autor_id: autor,
  autor_nombre: nombre,
});

const mezcla = (valores: FieldValue[], anotaciones: AnotacionDeBodega[], yo = YO) =>
  mezclarConElRegistro(valores, vigentesDeBodega(anotaciones), yo);

describe('vigentesDeBodega', () => {
  it('de dos anotaciones del mismo campo gana la más reciente', () => {
    const v = vigentesDeBodega([
      anotación('wizz-hold-a32133', '1DAA 1BG DAA', HOY),
      anotación('wizz-hold-a32133', '3DAA 2BG DAA', LUEGO),
    ]);
    expect(v.get('wizz-hold-a32133')?.valor).toBe('3DAA 2BG DAA');
  });

  it('no se fía del orden en que llegan', () => {
    const v = vigentesDeBodega([
      anotación('wizz-hold-a32133', '3DAA 2BG DAA', LUEGO),
      anotación('wizz-hold-a32133', '1DAA 1BG DAA', HOY),
    ]);
    expect(v.get('wizz-hold-a32133')?.valor).toBe('3DAA 2BG DAA');
  });

  it('conserva el autor, que es para lo que sirve la fase', () => {
    const v = vigentesDeBodega([anotación('wizz-hold-a32111', 'NIL', HOY)]);
    expect(v.get('wizz-hold-a32111')?.autor_id).toBe(OTRO);
    expect(v.get('wizz-hold-a32111')?.autor_nombre).toBe('Abel');
  });
});

describe('mezclarConElRegistro: lo que está en pantalla no se pisa', () => {
  it('una anotación más VIEJA no toca lo tecleado', () => {
    const { valores, delRegistro, firmas } = mezcla(
      [campo('wizz-hold-a32133', '3DAA 2BG DAA', LUEGO)],
      [anotación('wizz-hold-a32133', '1DAA 1BG DAA', HOY)],
    );
    expect(valores[0].value).toBe('3DAA 2BG DAA');
    expect(delRegistro).toBe(0);
    expect(firmas.size).toBe(0);
  });

  it('a la misma hora gana la pantalla: es el mismo toque, no dos', () => {
    const { valores, delRegistro } = mezcla(
      [campo('wizz-hold-a32111', 'NIL', HOY)],
      [anotación('wizz-hold-a32111', 'NIL', HOY)],
    );
    expect(valores[0].value).toBe('NIL');
    expect(delRegistro).toBe(0);
  });

  it('una anotación más NUEVA sí gana', () => {
    const { valores, delRegistro } = mezcla(
      [campo('wizz-hold-a32133', '1DAA 1BG DAA', HOY)],
      [anotación('wizz-hold-a32133', '3DAA 2BG DAA', LUEGO)],
    );
    expect(valores[0].value).toBe('3DAA 2BG DAA');
    expect(valores[0].updatedAt.getTime()).toBe(T(LUEGO));
    expect(delRegistro).toBe(1);
  });

  it('un campo que el registro no conoce se queda como está', () => {
    const { valores, delRegistro } = mezcla([campo('wizz-hold-a32112', '5BG', HOY)], []);
    expect(valores).toHaveLength(1);
    expect(valores[0].value).toBe('5BG');
    expect(delRegistro).toBe(0);
  });

  it('una fecha de anotación ilegible no pisa nada', () => {
    const { valores, delRegistro } = mezcla(
      [campo('wizz-hold-a32111', 'NIL', HOY)],
      [anotación('wizz-hold-a32111', 'BASURA', 'no es una fecha')],
    );
    expect(valores[0].value).toBe('NIL');
    expect(delRegistro).toBe(0);
  });

  it('no muta la lista que recibe', () => {
    const original = [campo('wizz-hold-a32133', 'viejo', HOY)];
    mezcla(original, [anotación('wizz-hold-a32133', 'nuevo', LUEGO)]);
    expect(original[0].value).toBe('viejo');
  });
});

describe('mezclarConElRegistro: los campos que sólo existen en el registro', () => {
  it('un campo que llenó otro móvil y este nunca tocó se añade', () => {
    const { valores, delRegistro, firmas } = mezcla(
      [campo('wizz-hold-a32111', 'NIL', HOY)],
      [anotación('wizz-hold-a32121', '2DAA', LUEGO)],
    );
    expect(valores).toHaveLength(2);
    expect(valores[1].fieldDefinitionId).toBe('wizz-hold-a32121');
    expect(valores[1].value).toBe('2DAA');
    expect(delRegistro).toBe(1);
    expect(firmas.get('wizz-hold-a32121')).toBe('Abel');
  });

  it('con la pantalla vacía se pinta el registro entero', () => {
    const { valores, delRegistro } = mezcla(
      [],
      [
        anotación('wizz-hold-a32111', 'NIL', HOY),
        anotación('wizz-hold-a32112', 'NIL', HOY),
      ],
    );
    expect(valores).toHaveLength(2);
    expect(delRegistro).toBe(2);
  });
});

describe('mezclarConElRegistro: la firma', () => {
  it('lo mío no se firma aunque venga del registro', () => {
    const { firmas, delRegistro } = mezcla(
      [campo('wizz-hold-a32133', 'viejo', HOY)],
      [anotación('wizz-hold-a32133', 'nuevo', LUEGO, YO, 'Pruebas')],
    );
    expect(delRegistro).toBe(1);
    expect(firmas.size).toBe(0);
  });

  it('lo de otro se firma con su nombre', () => {
    const { firmas } = mezcla(
      [campo('wizz-hold-a32133', 'viejo', HOY)],
      [anotación('wizz-hold-a32133', 'nuevo', LUEGO, OTRO, 'Abel')],
    );
    expect(firmas.get('wizz-hold-a32133')).toBe('Abel');
  });

  it('sin nombre guardado no se deja un hueco', () => {
    const { firmas } = mezcla(
      [campo('wizz-hold-a32133', 'viejo', HOY)],
      [anotación('wizz-hold-a32133', 'nuevo', LUEGO, OTRO, null)],
    );
    expect(firmas.get('wizz-hold-a32133')).toBe('otra persona');
  });

  it('un nombre en blanco cuenta como sin nombre', () => {
    const { firmas } = mezcla(
      [campo('wizz-hold-a32133', 'viejo', HOY)],
      [anotación('wizz-hold-a32133', 'nuevo', LUEGO, OTRO, '   ')],
    );
    expect(firmas.get('wizz-hold-a32133')).toBe('otra persona');
  });

  it(
    'si yo escribí encima DESPUÉS, no se firma con el nombre del compañero: ' +
      'esa bodega la cargué yo',
    () => {
      const { valores, firmas } = mezcla(
        [campo('wizz-hold-a32133', 'lo mío', LUEGO)],
        [anotación('wizz-hold-a32133', 'lo suyo', HOY, OTRO, 'Abel')],
      );
      expect(valores[0].value).toBe('lo mío');
      expect(firmas.size).toBe(0);
    },
  );

  it('sin sesión propia, todo lo anotado es de otro', () => {
    const { firmas } = mezcla(
      [campo('wizz-hold-a32133', 'viejo', AYER)],
      [anotación('wizz-hold-a32133', 'nuevo', HOY, OTRO, 'Abel')],
      undefined,
    );
    expect(firmas.get('wizz-hold-a32133')).toBe('Abel');
  });

  it('una anotación sin autor no firma a nadie', () => {
    const { firmas, delRegistro } = mezcla(
      [campo('wizz-hold-a32133', 'viejo', HOY)],
      [{ campo: 'wizz-hold-a32133', valor: 'nuevo', anotado_en: LUEGO }],
    );
    expect(delRegistro).toBe(1);
    expect(firmas.size).toBe(0);
  });
});

describe('mezclarConElRegistro: la escala del 21/12, tal cual pasó', () => {
  /*
   * Once bodegas de un A321 de Wizz, diez NIL y la 33 con contenido, corregida
   * más tarde. El registro guarda las dos versiones; lo que se pinta es la
   * última, y el valor viejo no reaparece.
   */
  const once = Array.from({ length: 11 }, (_, i) =>
    campo(`wizz-hold-a321${i}`, 'NIL', HOY),
  );

  it('con todo coincidiendo, no se repinta ni un campo', () => {
    const anotaciones = once.map((c) => anotación(c.fieldDefinitionId, 'NIL', HOY, YO, 'Pruebas'));
    const { valores, delRegistro, firmas } = mezcla(once, anotaciones);
    expect(valores).toHaveLength(11);
    expect(delRegistro).toBe(0);
    expect(firmas.size).toBe(0);
  });

  it('la corrección de la 33 se pinta con el último valor', () => {
    const { valores } = mezcla(
      [campo('wizz-hold-a32133', '1DAA 1BG DAA', AYER)],
      [
        anotación('wizz-hold-a32133', '1DAA 1BG DAA', HOY, OTRO),
        anotación('wizz-hold-a32133', '3DAA 2BG DAA', LUEGO, OTRO),
      ],
    );
    expect(valores[0].value).toBe('3DAA 2BG DAA');
  });
});
