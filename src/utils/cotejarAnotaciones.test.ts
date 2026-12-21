/**
 * Fase 1 de PLAN_POR_BLOQUES.md: la comprobación que tiene que pasar con datos
 * reales antes de que la fase 2 lea de la tabla nueva.
 */
import { describe, it, expect } from 'vitest';
import { cotejar, valoresVigentes, resumirCotejo } from './cotejarAnotaciones';
import type { AnotacionLeida, CampoDelJson } from './cotejarAnotaciones';

const a = (campo: string, valor: string, cuando: string): AnotacionLeida =>
  ({ campo, valor, anotado_en: cuando });

const j = (fieldDefinitionId: string, value: string): CampoDelJson =>
  ({ fieldDefinitionId, value });

describe('valoresVigentes', () => {
  it('se queda con la anotación más reciente de cada campo', () => {
    const v = valoresVigentes([
      a('x', 'viejo', '2026-12-20T08:00:00Z'),
      a('x', 'nuevo', '2026-12-20T09:00:00Z'),
    ]);
    expect(v.get('x')!.valor).toBe('nuevo');
  });

  it('manda la hora del móvil aunque llegue en otro orden', () => {
    const v = valoresVigentes([
      a('x', 'nuevo', '2026-12-20T09:00:00Z'),
      a('x', 'viejo', '2026-12-20T08:00:00Z'),
    ]);
    expect(v.get('x')!.valor).toBe('nuevo');
  });
});

describe('cotejar', () => {
  it('los once campos del 20/12, bien escritos por los dos lados', () => {
    const json = Array.from({ length: 11 }, (_, i) => j(`wizz-hold-a3211${i}`, 'NIL'));
    const reg = json.map((c, i) =>
      a(c.fieldDefinitionId, 'NIL', new Date(1766217000000 + i * 1000).toISOString()));
    expect(cotejar(json, reg)).toEqual([]);
  });

  it('un campo escrito en el JSON sin anotación sale como falta', () => {
    const fallos = cotejar([j('x', '1DAA')], []);
    expect(fallos).toEqual([{ campo: 'x', motivo: 'falta-anotacion', enElJson: '1DAA' }]);
  });

  it('un campo vacío y sin anotación no es discrepancia: nunca se tocó', () => {
    expect(cotejar([j('x', '')], [])).toEqual([]);
  });

  it('valores distintos salen con los dos lados', () => {
    const fallos = cotejar([j('x', '1DAA')], [a('x', '2DAA', '2026-12-20T09:00:00Z')]);
    expect(fallos).toEqual([
      { campo: 'x', motivo: 'valor-distinto', enElJson: '1DAA', enElRegistro: '2DAA' },
    ]);
  });

  it('una anotación de un campo que el JSON ya no tiene sale como sobrante', () => {
    const fallos = cotejar([], [a('x', '1DAA', '2026-12-20T09:00:00Z')]);
    expect(fallos).toEqual([
      { campo: 'x', motivo: 'sobra-anotacion', enElRegistro: '1DAA' },
    ]);
  });

  it('un campo borrado en el JSON y anotado vacío cuadra', () => {
    expect(cotejar([j('x', '')], [a('x', '', '2026-12-20T09:00:00Z')])).toEqual([]);
  });

  it('un campo borrado en el JSON pero con valor viejo en el registro no cuadra', () => {
    const fallos = cotejar([j('x', '')], [a('x', '1DAA', '2026-12-20T09:00:00Z')]);
    expect(fallos[0].motivo).toBe('valor-distinto');
  });
});

describe('resumirCotejo', () => {
  it('cuando cuadra, lo dice con el número de campos', () => {
    expect(resumirCotejo([], 11)).toBe('las dos escrituras coinciden en los 11 campos');
  });

  it('cuando no cuadra, agrupa por motivo', () => {
    const fallos = cotejar([j('x', '1'), j('y', '2')], [a('y', '3', '2026-12-20T09:00:00Z')]);
    expect(resumirCotejo(fallos, 2)).toBe('2 de 2 campos no cuadran: 1 falta-anotacion, 1 valor-distinto');
  });
});
