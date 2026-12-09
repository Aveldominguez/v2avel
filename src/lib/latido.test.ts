import { describe, it, expect, beforeEach, vi } from 'vitest';

const anotado: Array<{ tipo: string; texto: string }> = [];
vi.mock('@/lib/diario', () => ({
  anotar: (tipo: string, texto: string) => { anotado.push({ tipo, texto }); },
}));

let pulsoDelOtroHilo: number | null = null;
vi.mock('@/lib/pulsoAparte', () => ({
  latirAparte: () => () => undefined,
  leerPulsoAparte: () => Promise.resolve(pulsoDelOtroHilo),
}));

import { latir, revisarLatidoAnterior } from '@/lib/latido';

const CLAVE = 'v2avel.latido';
const ponLatido = (l: Record<string, unknown>) => localStorage.setItem(CLAVE, JSON.stringify(l));
const esperar = () => new Promise((r) => setTimeout(r, 0));
const bloqueos = () => anotado.filter(a => a.tipo === 'bloqueo').map(a => a.texto);

describe('el latido', () => {
  beforeEach(() => {
    anotado.length = 0;
    pulsoDelOtroHilo = null;
    localStorage.clear();
  });

  it('se calla si la app se cerró ordenadamente', async () => {
    ponLatido({ t: Date.now() - 600_000, visible: false });
    revisarLatidoAnterior();
    await esperar();
    expect(bloqueos()).toHaveLength(0);
  });

  it('se calla si volvió enseguida', async () => {
    ponLatido({ t: Date.now() - 5_000, visible: true });
    revisarLatidoAnterior();
    await esperar();
    expect(bloqueos()).toHaveLength(0);
  });

  it('cuenta dónde murió y cuánta memoria gastaba', async () => {
    ponLatido({
      t: Date.now() - 420_000, visible: true,
      ruta: '/turnaround/abc', memoria: 412, techo: 448,
    });
    revisarLatidoAnterior();
    await esperar();
    expect(bloqueos()[0]).toContain('/turnaround/abc');
    expect(bloqueos()[0]).toContain('412 MB');
    expect(bloqueos()[0]).toContain('de 448 MB');
    expect(bloqueos()[0]).toContain('7 min después');
  });

  it('culpa al hilo principal si el otro hilo le sobrevivió', async () => {
    const muerte = Date.now() - 600_000;
    ponLatido({ t: muerte, visible: true });
    pulsoDelOtroHilo = muerte + 120_000;      // siguió latiendo 2 min más
    revisarLatidoAnterior();
    await esperar();
    expect(bloqueos()[1]).toContain('se atascó el hilo principal');
    expect(bloqueos()[1]).toContain('120 s');
  });

  it('culpa a la memoria si los dos hilos murieron juntos', async () => {
    const muerte = Date.now() - 600_000;
    ponLatido({ t: muerte, visible: true });
    pulsoDelOtroHilo = muerte + 3_000;        // murieron a la vez
    revisarLatidoAnterior();
    await esperar();
    expect(bloqueos()[1]).toContain('mató la pestaña entera');
  });

  it('en el primer arranque de todos no inventa nada', async () => {
    revisarLatidoAnterior();
    await esperar();
    expect(bloqueos()).toHaveLength(0);
  });

  it('con el pulso guardado corrupto no revienta', () => {
    localStorage.setItem(CLAVE, 'esto no es json');
    expect(() => revisarLatidoAnterior()).not.toThrow();
  });

  it('late mientras la app vive', () => {
    vi.useFakeTimers();
    try {
      const parar = latir();
      const primero = JSON.parse(localStorage.getItem(CLAVE)!);
      vi.advanceTimersByTime(15_000);
      const despues = JSON.parse(localStorage.getItem(CLAVE)!);
      expect(despues.t).toBeGreaterThan(primero.t);
      parar();
    } finally {
      vi.useRealTimers();
    }
  });

  it('al esconderse la app deja de contar como «en pantalla»', () => {
    const parar = latir();
    expect(JSON.parse(localStorage.getItem(CLAVE)!).visible).toBe(true);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(JSON.parse(localStorage.getItem(CLAVE)!).visible).toBe(false);
    parar();
    vi.restoreAllMocks();
  });

  it('no inventa veredicto si no hay pulso del otro hilo', async () => {
    ponLatido({ t: Date.now() - 600_000, visible: true });
    pulsoDelOtroHilo = null;
    revisarLatidoAnterior();
    await esperar();
    expect(bloqueos()).toHaveLength(1);
  });
});
