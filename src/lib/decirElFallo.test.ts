import { describe, it, expect } from 'vitest';
import { decirElFallo } from '@/lib/decirElFallo';

describe('decirElFallo', () => {
  it('saca el mensaje de un Error', () => {
    expect(decirElFallo(new Error('se cayó'))).toBe('se cayó');
  });

  it('entiende un error de Supabase, que no es un Error', () => {
    const texto = decirElFallo({ message: 'JWT expired', code: 'PGRST301', details: '', hint: '' });
    expect(texto).toContain('JWT expired');
    expect(texto).toContain('PGRST301');
    expect(texto).not.toContain('[object Object]');
  });

  it('nunca devuelve [object Object]', () => {
    expect(decirElFallo({ raro: true })).not.toContain('[object Object]');
    expect(decirElFallo(null)).not.toContain('[object Object]');
  });
});

/*
 * El «Error saving: [object Object]» del 22/12/2026, a las 09:21:34.
 *
 * Un `Error` también puede traer de mensaje el resultado de pegar un objeto a
 * un texto, y entonces la primera línea de `decirElFallo` lo devolvía tal
 * cual. Esa línea del diario cayó justo en el instante en que nació la
 * W61701 —la escala SÍ entró en el servidor— y no hubo manera de saber qué
 * había fallado.
 */
describe('un Error cuyo mensaje no dice nada', () => {
  it('no se conforma con [object Object]', () => {
    const e = new Error(String({}));
    expect(e.message).toBe('[object Object]');
    expect(decirElFallo(e)).not.toBe('[object Object]');
  });

  it('dice lo que el fallo lleve encima: nombre y código', () => {
    const e = new Error('[object Object]');
    e.name = 'PostgrestError';
    (e as unknown as Record<string, unknown>).code = '23505';
    const texto = decirElFallo(e);
    expect(texto).toContain('PostgrestError');
    expect(texto).toContain('23505');
  });

  it('un mensaje vacío tampoco pasa por bueno', () => {
    const e = new Error('');
    e.name = 'AbortError';
    expect(decirElFallo(e)).toContain('AbortError');
  });

  it('si no lleva nada encima, lo dice en palabras', () => {
    const e = new Error('[object Object]');
    Object.defineProperty(e, 'name', { value: '' });
    expect(decirElFallo(e)).toBe('fallo sin descripción');
  });

  it('un mensaje normal se devuelve intacto, mayúsculas incluidas', () => {
    expect(decirElFallo(new Error('Load failed'))).toBe('Load failed');
    expect(decirElFallo(new Error('AbortError: Fetch is aborted')))
      .toBe('AbortError: Fetch is aborted');
  });
});
