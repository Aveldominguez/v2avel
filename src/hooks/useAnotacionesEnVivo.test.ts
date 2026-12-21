import { describe, it, expect } from 'vitest';
import { comoContarla, esDeOtro } from './useAnotacionesEnVivo';

const YO = '41778992-28da-42e9-94ab-4d0b66164c62';
const OTRO = '9ad32655-7d64-4ad0-8496-ee22d3cee3d2';

describe('esDeOtro', () => {
  it('lo mío no se cuenta', () => {
    expect(esDeOtro({ autor_id: YO }, YO)).toBe(false);
  });

  it('lo de otro sí', () => {
    expect(esDeOtro({ autor_id: OTRO }, YO)).toBe(true);
  });

  it('sin autor no se cuenta: no hay nada que contar', () => {
    expect(esDeOtro({}, YO)).toBe(false);
  });

  it('sin sesión propia, cualquier autor es otro', () => {
    expect(esDeOtro({ autor_id: OTRO }, undefined)).toBe(true);
  });
});

describe('comoContarla', () => {
  it('dice quién, dónde y qué', () => {
    expect(comoContarla({ autor_nombre: 'Abel', bloque: 'bodegas', campo: 'wizz-hold-a32111' }))
      .toBe('llegó en vivo una anotación de Abel en bodegas: wizz-hold-a32111');
  });

  it('sin nombre no deja un hueco', () => {
    expect(comoContarla({ bloque: 'bodegas', campo: 'x' }))
      .toBe('llegó en vivo una anotación de otra persona en bodegas: x');
  });

  it('un nombre en blanco cuenta como sin nombre', () => {
    expect(comoContarla({ autor_nombre: '   ', campo: 'x' }))
      .toBe('llegó en vivo una anotación de otra persona: x');
  });

  it('sin campo lo dice en vez de mentir', () => {
    expect(comoContarla({ autor_nombre: 'Abel' }))
      .toBe('llegó en vivo una anotación de Abel: sin campo');
  });
});
