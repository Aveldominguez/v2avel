import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { TurnaroundTimes } from '@/types/turnaround';

/*
 * Que el aviso SE PINTE, no sólo que la función lo devuelva.
 *
 * Con Atlas ya pasó: la aerolínea estaba en el catálogo, el texto estaba en el
 * paquete, y la tabla salía vacía en el móvil del agente.
 */
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => {
      const c: Record<string, unknown> = {};
      ['select', 'eq', 'order', 'limit'].forEach(m => { c[m] = () => c; });
      c.maybeSingle = () => Promise.resolve({ data: null, error: null });
      (c as { then?: unknown }).then = (f: (v: unknown) => unknown) =>
        Promise.resolve({ data: [], error: null }).then(f);
      return c;
    },
  },
}));

import { AirlineTimesBlock } from './AirlineTimesBlock';

const pintar = (chocksOff: string | null) =>
  render(
    <AirlineTimesBlock
      airline="WIZZ"
      aircraftModel="A321"
      isRemote={false}
      times={{ chocksOnArrival: '08:00', chocksOff } as unknown as TurnaroundTimes}
      onChange={() => undefined}
      errors={[]}
    />,
  );

describe('el aviso de escala imposible, en pantalla', () => {
  it('sale cuando de calzos a calzos van 10 minutos', () => {
    pintar('08:10');
    expect(screen.getByText(/De calzos a calzos salen 10 min/)).toBeTruthy();
    expect(screen.getByText(/se manda a la compañía/)).toBeTruthy();
  });

  it('no sale en una escala rápida pero posible', () => {
    pintar('08:52');
    expect(screen.queryByText(/De calzos a calzos/)).toBeNull();
  });

  it('no sale mientras no haya calzos de salida', () => {
    pintar(null);
    expect(screen.queryByText(/De calzos a calzos/)).toBeNull();
  });
});
