/**
 * Fase 0 de PLAN_POR_BLOQUES.md: cada campo que se escribe queda firmado.
 *
 * Lo que fija esta prueba es el caso de la escala W46729 del 20/12/2026, en la
 * que los once campos de bodega se guardaron sin autor porque `updatedBy`
 * estaba cableado de punta a punta y no lo rellenaba nadie.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent, screen, cleanup } from '@testing-library/react';
import { AirlineTabs } from './AirlineTabs';
import { fijarFirmante, olvidarFirmante } from '@/lib/autoria';
import type { FieldValue } from '@/types/turnaround';

const AGENTE = '41778992-28da-42e9-94ab-4d0b66164c62';

/** Escribe en el primer campo de texto que encuentre y devuelve lo guardado. */
const escribirAlgo = (valores: FieldValue[] = []): FieldValue[] => {
  // Dos escrituras en la misma prueba dejarían dos árboles montados y el
  // primer campo sería el del árbol viejo, con su onChange viejo.
  cleanup();
  const onChange = vi.fn();
  render(
    <AirlineTabs
      airline="WIZZ"
      aircraftModel="A321"
      fieldValues={valores}
      onChange={onChange}
    />,
  );
  const campos = screen.getAllByRole('textbox');
  expect(campos.length).toBeGreaterThan(0);
  fireEvent.change(campos[0], { target: { value: '2DAA' } });
  fireEvent.blur(campos[0]);
  expect(onChange).toHaveBeenCalled();
  return onChange.mock.calls[onChange.mock.calls.length - 1][0] as FieldValue[];
};

describe('la firma de quien escribe', () => {
  beforeEach(() => {
    olvidarFirmante();
  });

  it('con sesión, el campo escrito sale firmado', () => {
    fijarFirmante(AGENTE);
    const guardado = escribirAlgo();
    const tocado = guardado.find((v) => v.value === '2DAA');
    expect(tocado).toBeDefined();
    expect(tocado!.updatedBy).toBe(AGENTE);
  });

  it('sin sesión no se firma en falso', () => {
    const guardado = escribirAlgo();
    const tocado = guardado.find((v) => v.value === '2DAA');
    expect(tocado).toBeDefined();
    expect(tocado!.updatedBy).toBeUndefined();
  });

  it('la firma va junto a la hora, no en lugar de ella', () => {
    fijarFirmante(AGENTE);
    const guardado = escribirAlgo();
    const tocado = guardado.find((v) => v.value === '2DAA')!;
    expect(tocado.updatedAt).toBeInstanceOf(Date);
    expect(tocado.updatedBy).toBe(AGENTE);
  });

  it('si se pierde la sesión no se borra la firma que ya había', () => {
    // El agente escribió con sesión; luego el móvil se queda sin ella y se
    // vuelve a tocar el mismo campo. Antes que dejarlo sin autor, se conserva
    // el que tenía: perder la firma sería perder información.
    const previos: FieldValue[] = [];
    fijarFirmante(AGENTE);
    const primera = escribirAlgo(previos);
    const campo = primera.find((v) => v.value === '2DAA')!;

    olvidarFirmante();
    const segunda = escribirAlgo([{ ...campo, value: '1DAA' }]);
    const otraVez = segunda.find((v) => v.fieldDefinitionId === campo.fieldDefinitionId)!;
    expect(otraVez.updatedBy).toBe(AGENTE);
  });
});
