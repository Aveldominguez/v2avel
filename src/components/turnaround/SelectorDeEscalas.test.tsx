import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { SelectorDeEscalas } from './SelectorDeEscalas';
import type { FilaArion } from '@/utils/escalasDelDia';

/**
 * El selector de escalas del día. Lo que importa de verdad aquí:
 *
 *  · que la lista esté lista ANTES de que la pida, y que si hay copia en el
 *    móvil se enseñe en el acto sin esperar a la red;
 *  · que al abrirlo, arriba del todo esté el avión que viene ahora;
 *  · que elegir rellene el vuelo y deje trabajar;
 *  · y que sin cobertura enseñe la lista del móvil en vez de nada.
 */

const { cargar, copia } = vi.hoisted(() => ({ cargar: vi.fn(), copia: vi.fn() }));

vi.mock('@/lib/vuelosDelDia', () => ({
  cargarVuelosDelDia: cargar,
  copiaGuardada: copia,
  limpiarCopiasViejas: vi.fn(),
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null }) }));

const dia = new Date(2026, 11, 17);

const fila = (n: string, hora: string, extra: Partial<FilaArion> = {}): FilaArion => ({
  flight_number: n,
  sdt: `17/12/2026 ${hora}`,
  synced_at: '2026-12-17T10:00:00Z',
  ...extra,
});

const respuesta = (filas: FilaArion[], deLaCopia = false) => ({
  filas, bajadaEl: '2026-12-17T10:00:00Z', deLaCopia,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 17, 14, 0));
  cargar.mockReset();
  cargar.mockResolvedValue(respuesta([]));
  copia.mockReset();
  copia.mockReturnValue(null);
});
afterEach(() => vi.useRealTimers());

const pulsar = async (boton: HTMLElement) => {
  // La carga es asíncrona: hay que dejar que React termine de asentarse o
  // salta el aviso de act() en cada prueba.
  await act(async () => { fireEvent.click(boton); });
};

const abrir = async () => {
  await pulsar(screen.getByRole('button', { name: /elegir del listado/i }));
  expect(cargar).toHaveBeenCalled();
};

describe('el selector de escalas del día', () => {
  /*
   * Esto antes decía lo contrario: «no gasta datos hasta que se abre». Era un
   * mal negocio. La lista son 113 filas y 37 KB una vez al día, y el precio
   * de bajarla tarde lo paga entero el operario, parado delante del botón
   * mirando la ruleta — y en rampa, con el tope de consulta en 20 s.
   */
  it('la lista se pide al abrir el formulario, antes de que la pidan', () => {
    render(<SelectorDeEscalas date={dia} onElegir={() => {}} />);
    expect(cargar).toHaveBeenCalledTimes(1);
  });

  it('si hay copia en el móvil se enseña YA, sin esperar a la red', async () => {
    copia.mockReturnValue(respuesta([fila('VY1820', '14:20')], true));
    // La red no contesta nunca en esta prueba.
    cargar.mockReturnValue(new Promise(() => {}));

    render(<SelectorDeEscalas date={dia} onElegir={() => {}} />);
    // El contador del botón ya sabe cuántas hay, con la bajada en curso.
    expect(screen.getByText('1 vuelos')).toBeInTheDocument();

    await abrir();
    expect(screen.getByText(/VY1820/)).toBeInTheDocument();
    // Y no se le enseña una ruleta teniendo la lista delante.
    expect(screen.queryByText(/Buscando los vuelos del día/)).not.toBeInTheDocument();
  });

  it('sin copia y con la red pensando, sí se enseña la ruleta', async () => {
    copia.mockReturnValue(null);
    cargar.mockReturnValue(new Promise(() => {}));

    render(<SelectorDeEscalas date={dia} onElegir={() => {}} />);
    await abrir();
    expect(screen.getByText(/Buscando los vuelos del día/)).toBeInTheDocument();
  });

  it('al abrirlo, arriba del todo va el avión que viene ahora', async () => {
    cargar.mockResolvedValue(respuesta([
      fila('TP1014', '06:10'),   // de madrugada, ya pasó
      fila('W47546', '20:30'),   // por la noche
      fila('VY1820', '14:20'),   // el de ahora mismo
    ]));
    render(<SelectorDeEscalas date={dia} onElegir={() => {}} />);
    await abrir();

    await vi.waitFor(() => expect(screen.getByText('VY1820')).toBeTruthy());
    const vuelos = screen.getAllByRole('button')
      .map((b) => b.textContent ?? '')
      .filter((t) => /\d{2}:\d{2}/.test(t));
    expect(vuelos[0]).toContain('VY1820');
  });

  it('elegir una escala entrega el vuelo de llegada y el de salida', async () => {
    const elegido = vi.fn();
    cargar.mockResolvedValue(respuesta([
      fila('TP 01014', '14:20', { departure_fn: 'TP 01015', registration: 'CSTTP', parking_code: 'T14' }),
    ]));
    render(<SelectorDeEscalas date={dia} onElegir={elegido} />);
    await abrir();

    await vi.waitFor(() => expect(screen.getByText('TP1014')).toBeTruthy());
    await pulsar(screen.getByText('TP1014'));

    expect(elegido).toHaveBeenCalledTimes(1);
    const e = elegido.mock.calls[0][0];
    expect(e.vuelo).toBe('TP1014');
    expect(e.vueloSalida).toBe('TP1015');
    expect(e.parking).toBe('T14');
  });

  it('sin cobertura lo dice y enseña la lista guardada', async () => {
    // Importa: una lista vieja sirve; una pantalla vacía hace pensar que no
    // hay vuelos y manda al operario a teclear el número a mano.
    cargar.mockResolvedValue(respuesta([fila('TP1014', '14:20')], true));
    render(<SelectorDeEscalas date={dia} onElegir={() => {}} />);
    await abrir();

    await vi.waitFor(() => expect(screen.getByText(/lista guardada en el móvil/i)).toBeTruthy());
    expect(screen.getByText('TP1014')).toBeTruthy();
  });

  it('sin vuelos ofrece reintentar, no deja al operario mirando el vacío', async () => {
    render(<SelectorDeEscalas date={dia} onElegir={() => {}} />);
    await abrir();
    await vi.waitFor(() => expect(screen.getByText(/no hay vuelos de este día/i)).toBeTruthy());

    await pulsar(screen.getByRole('button', { name: /volver a intentarlo/i }));
    expect(cargar).toHaveBeenCalledTimes(2);
  });

  it('avisa del vuelo del que ya hay escala', async () => {
    cargar.mockResolvedValue(respuesta([fila('TP1014', '14:20')]));
    render(<SelectorDeEscalas date={dia} vuelosConEscala={['TP01014']} onElegir={() => {}} />);
    await abrir();

    await vi.waitFor(() => expect(screen.getByText(/ya la tienes/i)).toBeTruthy());
  });

  it('el buscador filtra por matrícula', async () => {
    cargar.mockResolvedValue(respuesta([
      fila('TP1014', '14:20', { registration: 'CSTTP' }),
      fila('W47546', '15:20', { registration: '9HWMN' }),
    ]));
    render(<SelectorDeEscalas date={dia} onElegir={() => {}} />);
    await abrir();
    await vi.waitFor(() => expect(screen.getByText('W47546')).toBeTruthy());

    await act(async () => {
      fireEvent.change(screen.getByPlaceholderText(/matrícula/i), { target: { value: '9hwmn' } });
    });
    expect(screen.queryByText('TP1014')).toBeNull();
    expect(screen.getByText('W47546')).toBeTruthy();
  });

  it('cerrar y volver a abrir no vuelve a pedir la lista', async () => {
    // En rampa cada petición cuesta; la lista del día no cambia por segundos.
    cargar.mockResolvedValue(respuesta([fila('TP1014', '14:20')]));
    render(<SelectorDeEscalas date={dia} onElegir={() => {}} />);
    await abrir();
    await vi.waitFor(() => expect(screen.getByText('TP1014')).toBeTruthy());

    await pulsar(screen.getByRole('button', { name: /elegir del listado/i }));
    await pulsar(screen.getByRole('button', { name: /elegir del listado/i }));
    expect(cargar).toHaveBeenCalledTimes(1);
  });
});
