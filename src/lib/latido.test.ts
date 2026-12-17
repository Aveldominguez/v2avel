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

import { latir, revisarLatidoAnterior, contarTiempo } from '@/lib/latido';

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

describe('contarTiempo', () => {
  it('no suelta números que no se leen', () => {
    // Lo que salió en el diario del 12/12/2026 fue «4803 min».
    expect(contarTiempo(4803 * 60_000)).toBe('3 días y 8 h');
    expect(contarTiempo(45_000)).toBe('45 s');
    expect(contarTiempo(7 * 60_000)).toBe('7 min');
    expect(contarTiempo(150 * 60_000)).toBe('2 h y 30 min');
    expect(contarTiempo(24 * 60 * 60_000)).toBe('1 día');
  });
});

describe('un hueco de días no se cuenta como congelación medida', () => {
  const CLAVE2 = 'v2avel.latido';
  it('dice que no se volvió a abrir, y que la duración no informa', async () => {
    localStorage.clear();
    anotado.length = 0;
    pulsoDelOtroHilo = null;
    localStorage.setItem(CLAVE2, JSON.stringify({
      t: Date.now() - 4803 * 60_000, visible: true, ruta: '/',
    }));
    revisarLatidoAnterior();
    await esperar();
    const linea = anotado.filter(a => a.tipo === 'bloqueo')[0].texto;
    expect(linea).toContain('no se volvió a abrir hasta 3 días y 8 h después');
    expect(linea).toContain('no se sabe cuánto estuvo colgada');
    expect(linea).not.toContain('4803');
  });

  it('pero una congelación de minutos sí se cuenta como tal', async () => {
    localStorage.clear();
    anotado.length = 0;
    pulsoDelOtroHilo = null;
    localStorage.setItem(CLAVE2, JSON.stringify({ t: Date.now() - 7 * 60_000, visible: true }));
    revisarLatidoAnterior();
    await esperar();
    const linea = anotado.filter(a => a.tipo === 'bloqueo')[0].texto;
    expect(linea).toContain('dejó de responder');
    expect(linea).toContain('no volvió hasta 7 min después');
  });
});

/*
 * EL SILENCIO DEL 16/12/2026.
 *
 * Ese día la app se quedó sin responder a ningún toque y el agente tuvo que
 * cerrarla entera. Aquí no se escribió una sola línea, y el silencio
 * encajaba igual de bien con dos explicaciones opuestas: que el hilo
 * principal siguiera vivo —y entonces el problema es algo tapando la
 * interfaz, no un atasco— o que el móvil llevara un paquete sin detector.
 *
 * Una línea al arrancar separa las dos.
 */
describe('al arrancar siempre dice cómo acabó la sesión anterior', () => {
  const avisos = () => anotado.filter(a => a.tipo === 'aviso').map(a => a.texto);

  beforeEach(() => { anotado.length = 0; localStorage.clear(); });

  it('si el hilo llegó vivo al final, lo dice y descarta el atasco', () => {
    ponLatido({ t: Date.now() - 3000, visible: true });
    revisarLatidoAnterior();
    expect(avisos().join()).toMatch(/hilo principal seguía vivo/);
    expect(avisos().join()).toMatch(/NO fue un atasco/);
    expect(bloqueos()).toHaveLength(0);
  });

  it('sin latido guardado avisa de que puede no haber detector', () => {
    revisarLatidoAnterior();
    expect(avisos().join()).toMatch(/no había latido anterior/);
    expect(avisos().join()).toMatch(/paquete sin detector/);
  });

  it('en segundo plano lo dice y no lo llama congelación', () => {
    ponLatido({ t: Date.now() - 600_000, visible: false });
    revisarLatidoAnterior();
    expect(avisos().join()).toMatch(/segundo plano/);
    expect(bloqueos()).toHaveLength(0);
  });

  it('una congelación de verdad sigue saliendo como bloqueo', () => {
    ponLatido({ t: Date.now() - 240_000, visible: true });
    revisarLatidoAnterior();
    expect(bloqueos().join()).toMatch(/dejó de responder/);
  });
});
