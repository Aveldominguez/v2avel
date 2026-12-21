/**
 * Fase 2 de PLAN_POR_BLOQUES.md: el nombre al lado del valor.
 *
 * El comportamiento de blog se ve aquí por primera vez en pantalla. Lo que se
 * comprueba es que el nombre sale donde tiene que salir, que no sale solo
 * (sin firmas la pantalla queda exactamente como estaba) y que el campo sigue
 * siendo editable con la firma debajo: una bodega que no se puede escribir
 * porque el nombre de un compañero estorba sería peor que no poner el nombre.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { CompartmentsTable } from './CompartmentsTable';
import { getCompartmentsByAirline } from '@/data/compartmentDefinitions';
import type { FieldValue } from '@/types/turnaround';

const valor = (id: string, v: string): FieldValue =>
  ({ fieldDefinitionId: id, value: v, updatedAt: new Date() }) as FieldValue;

const pintarWizz = (valores: FieldValue[], firmas?: Map<string, string>) => {
  const onChange = vi.fn();
  render(
    <CompartmentsTable
      compartments={getCompartmentsByAirline('WIZZ', 'A321')}
      values={valores}
      onChange={onChange as never}
      airline="WIZZ"
      firmas={firmas}
    />,
  );
  return onChange;
};

describe('la firma en las bodegas', () => {
  afterEach(cleanup);

  it('sin firmas no aparece ningún nombre', () => {
    pintarWizz([valor('wizz-hold-a32111', 'NIL')]);
    expect(screen.queryByText(/anotado por/)).toBeNull();
  });

  it('un mapa vacío tampoco pinta nada', () => {
    pintarWizz([valor('wizz-hold-a32111', 'NIL')], new Map());
    expect(screen.queryByText(/anotado por/)).toBeNull();
  });

  it('con firma sale el nombre de quien lo escribió', () => {
    pintarWizz(
      [valor('wizz-hold-a32111', '2DAA')],
      new Map([['wizz-hold-a32111', 'Abel']]),
    );
    expect(screen.getByText('Abel')).toBeTruthy();
    expect(screen.getByText(/anotado por/)).toBeTruthy();
  });

  it('sólo firma los campos firmados, no todos', () => {
    pintarWizz(
      [valor('wizz-hold-a32111', '2DAA'), valor('wizz-hold-a32112', 'NIL')],
      new Map([['wizz-hold-a32111', 'Abel']]),
    );
    expect(screen.getAllByText(/anotado por/)).toHaveLength(1);
  });

  it('el campo firmado se sigue pudiendo escribir', () => {
    const onChange = pintarWizz(
      [valor('wizz-hold-a32111', '2DAA')],
      new Map([['wizz-hold-a32111', 'Abel']]),
    );
    const campo = screen.getByDisplayValue('2DAA');
    fireEvent.change(campo, { target: { value: '3DAA' } });
    expect(onChange).toHaveBeenCalledWith('wizz-hold-a32111', '3DAA');
  });

  it('dos compañeros distintos salen cada uno en el suyo', () => {
    pintarWizz(
      [valor('wizz-hold-a32111', '2DAA'), valor('wizz-hold-a32112', '1BG')],
      new Map([
        ['wizz-hold-a32111', 'Abel'],
        ['wizz-hold-a32112', 'otra persona'],
      ]),
    );
    expect(screen.getByText('Abel')).toBeTruthy();
    expect(screen.getByText('otra persona')).toBeTruthy();
  });
});
