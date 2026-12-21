/**
 * Fase 1 de PLAN_POR_BLOQUES.md.
 *
 * Lo que más importa aquí es que la marca de agua NO avance si la inserción no
 * entró: si avanzara, esas anotaciones se perderían para siempre y el registro
 * dejaría de valer como testigo. Es el mismo fallo que ya costó caro con
 * Supabase, que devuelve el error en vez de lanzarlo.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { FieldValue } from '@/types/turnaround';

const insert = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: () => ({ insert }) },
}));

const alcanzable = vi.fn(() => true);
vi.mock('@/lib/backendReachability', () => ({
  isBackendReachable: () => alcanzable(),
}));

vi.mock('@/lib/cabeceraDelMovil', () => ({
  nombreDelAparato: () => 'iPhone 18.7',
}));

import {
  bloqueDelCampo,
  camposPorAnotar,
  marcaMasAlta,
  marcaDeLaEscala,
  guardarMarca,
  registrarAnotaciones,
} from './anotaciones';

const ESCALA = '30151736-09e4-48d3-be62-e1642a271529';
const AGENTE = '41778992-28da-42e9-94ab-4d0b66164c62';

const campo = (id: string, valor: string, cuando: number): FieldValue =>
  ({ fieldDefinitionId: id, value: valor, updatedAt: new Date(cuando) }) as FieldValue;

describe('bloqueDelCampo', () => {
  it('las bodegas reales del 20/12 caen en bodegas', () => {
    expect(bloqueDelCampo('wizz-hold-a32111')).toBe('bodegas');
    expect(bloqueDelCampo('wizz-hold-a32133')).toBe('bodegas');
  });

  it('los compartimentos y el granel también', () => {
    expect(bloqueDelCampo('wizz-a321-comp2')).toBe('bodegas');
    expect(bloqueDelCampo('aegean-a320-bulk5')).toBe('bodegas');
    expect(bloqueDelCampo('aircanada-a333-aft')).toBe('bodegas');
    expect(bloqueDelCampo('wizz-hold-a32111-modo')).toBe('bodegas');
  });

  it('los pesos de Air Est van a pesos', () => {
    expect(bloqueDelCampo('airest-340f-w-b3')).toBe('pesos');
  });

  it('los códigos de equipaje se resuelven con la lista de la aerolínea', () => {
    const lista = new Set(['wizz-bt', 'wizz-by', 'wizz-daa']);
    expect(bloqueDelCampo('wizz-bt', lista)).toBe('equipaje');
    expect(bloqueDelCampo('wizz-daa', lista)).toBe('equipaje');
  });

  it('lo que no se reconoce no se inventa: va a otros', () => {
    expect(bloqueDelCampo('algo-nuevo-de-mañana')).toBe('otros');
  });

  it('la lista de la aerolínea manda sobre el patrón', () => {
    // Si algún día una aerolínea tuviera un código que parece compartimento,
    // la lista real decide.
    expect(bloqueDelCampo('rara-comp1', new Set(['rara-comp1']))).toBe('equipaje');
  });
});

describe('la marca de agua', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('sin marca previa vale cero y entra todo', () => {
    expect(marcaDeLaEscala(ESCALA)).toBe(0);
    const valores = [campo('a', '1', 1000), campo('b', '2', 2000)];
    expect(camposPorAnotar(valores, 0)).toHaveLength(2);
  });

  it('sólo entra lo tocado después de la marca', () => {
    const valores = [campo('a', '1', 1000), campo('b', '2', 5000)];
    const pendientes = camposPorAnotar(valores, 1000);
    expect(pendientes.map((v) => v.fieldDefinitionId)).toEqual(['b']);
  });

  it('la marca sube a la hora más alta de lo anotado', () => {
    const valores = [campo('a', '1', 1000), campo('b', '2', 5000)];
    expect(marcaMasAlta(valores)).toBe(5000);
  });

  it('la marca nunca baja', () => {
    expect(marcaMasAlta([campo('a', '1', 1000)], 9000)).toBe(9000);
  });

  it('una hora en texto se entiende igual', () => {
    const fv = { fieldDefinitionId: 'a', value: '1', updatedAt: '2026-12-20T08:09:48.659Z' } as unknown as FieldValue;
    expect(camposPorAnotar([fv], 0)).toHaveLength(1);
  });

  it('una basura por hora no rompe ni se cuela', () => {
    const fv = { fieldDefinitionId: 'a', value: '1', updatedAt: 'manzanas' } as unknown as FieldValue;
    expect(camposPorAnotar([fv], 0)).toHaveLength(0);
  });

  it('lo guardado se vuelve a leer', () => {
    guardarMarca(ESCALA, 1766221234567);
    expect(marcaDeLaEscala(ESCALA)).toBe(1766221234567);
  });
});

describe('registrarAnotaciones', () => {
  beforeEach(() => {
    localStorage.clear();
    insert.mockReset();
    insert.mockResolvedValue({ error: null });
    alcanzable.mockReturnValue(true);
  });

  const once = () =>
    Array.from({ length: 11 }, (_, i) => campo(`wizz-hold-a3211${i}`, 'NIL', 1766217000000 + i * 1000));

  it('anota los once campos de bodega y mueve la marca', async () => {
    const valores = once();
    const n = await registrarAnotaciones(ESCALA, valores, AGENTE, 'Abel');
    expect(n).toBe(11);
    expect(marcaDeLaEscala(ESCALA)).toBe(1766217000000 + 10 * 1000);

    const filas = insert.mock.calls[0][0];
    expect(filas).toHaveLength(11);
    expect(filas[0]).toMatchObject({
      escala_id: ESCALA,
      bloque: 'bodegas',
      autor_id: AGENTE,
      autor_nombre: 'Abel',
      dispositivo: 'iPhone 18.7',
    });
    expect(filas[0].anotado_en).toBe(new Date(1766217000000).toISOString());
  });

  it('el segundo guardado no repite lo ya anotado', async () => {
    const valores = once();
    await registrarAnotaciones(ESCALA, valores, AGENTE, 'Abel');
    insert.mockClear();
    const n = await registrarAnotaciones(ESCALA, valores, AGENTE, 'Abel');
    expect(n).toBe(0);
    expect(insert).not.toHaveBeenCalled();
  });

  it('si Supabase devuelve error, la marca NO avanza', async () => {
    insert.mockResolvedValue({ error: { message: 'rls' } });
    const n = await registrarAnotaciones(ESCALA, once(), AGENTE, 'Abel');
    expect(n).toBe(0);
    expect(marcaDeLaEscala(ESCALA)).toBe(0);
  });

  it('si la inserción revienta, la marca NO avanza', async () => {
    insert.mockRejectedValue(new Error('sin red'));
    const n = await registrarAnotaciones(ESCALA, once(), AGENTE, 'Abel');
    expect(n).toBe(0);
    expect(marcaDeLaEscala(ESCALA)).toBe(0);
  });

  it('tras un fallo, el siguiente intento manda todo otra vez', async () => {
    insert.mockResolvedValue({ error: { message: 'rls' } });
    await registrarAnotaciones(ESCALA, once(), AGENTE, 'Abel');
    insert.mockResolvedValue({ error: null });
    const n = await registrarAnotaciones(ESCALA, once(), AGENTE, 'Abel');
    expect(n).toBe(11);
  });

  it('sin servidor no se intenta siquiera', async () => {
    alcanzable.mockReturnValue(false);
    const n = await registrarAnotaciones(ESCALA, once(), AGENTE, 'Abel');
    expect(n).toBe(0);
    expect(insert).not.toHaveBeenCalled();
    expect(marcaDeLaEscala(ESCALA)).toBe(0);
  });

  it('sin autor no se anota: la firma es el sentido de esto', async () => {
    const n = await registrarAnotaciones(ESCALA, once(), undefined, null);
    expect(n).toBe(0);
    expect(insert).not.toHaveBeenCalled();
  });

  it('sin escala no se anota', async () => {
    const n = await registrarAnotaciones('', once(), AGENTE, 'Abel');
    expect(n).toBe(0);
    expect(insert).not.toHaveBeenCalled();
  });

  it('un campo vaciado se anota como vacío, no se omite', async () => {
    const borrado = [campo('wizz-hold-a32111', '', 1766217000000)];
    const n = await registrarAnotaciones(ESCALA, borrado, AGENTE, 'Abel');
    expect(n).toBe(1);
    expect(insert.mock.calls[0][0][0].valor).toBe('');
  });
});
