/**
 * Lo que fija esta prueba es el caso real del 18/12/2026 a las 15:41:50:
 * una ventana de -62px de alto, con la pantalla intacta a la vista y ni un
 * toque que llegue a ningún sitio.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  medir,
  ventanaImposible,
  describir,
  empujarLaVentana,
  vigilarVentanaRota,
  CADA_MS,
} from './ventanaRota';

vi.mock('@/lib/diario', () => ({ anotar: vi.fn() }));
import { anotar } from '@/lib/diario';

describe('ventanaImposible', () => {
  it('la ventana del 18/12 a las 15:41 es imposible', () => {
    expect(ventanaImposible({ alto: -62, altoVisible: -62, ancho: 393 })).toBe(true);
  });

  it('una ventana sana no lo es', () => {
    expect(ventanaImposible({ alto: 894, altoVisible: 894, ancho: 393 })).toBe(false);
  });

  it('con el teclado abierto la ventana se encoge y eso es normal', () => {
    // 506px de 894px: sale tal cual en el diario del 18/12 y no es un fallo.
    expect(ventanaImposible({ alto: 894, altoVisible: 506, ancho: 393 })).toBe(false);
  });

  it('cero también es imposible: no queda superficie', () => {
    expect(ventanaImposible({ alto: 0, altoVisible: 0, ancho: 393 })).toBe(true);
  });

  it('un ancho de cero cuenta igual', () => {
    expect(ventanaImposible({ alto: 894, altoVisible: 894, ancho: 0 })).toBe(true);
  });
});

describe('medir y describir', () => {
  it('lee el alto visible de visualViewport cuando lo hay', () => {
    const w = { innerHeight: 894, innerWidth: 393, visualViewport: { height: 506.4 } } as unknown as Window;
    expect(medir(w)).toEqual({ alto: 894, altoVisible: 506, ancho: 393 });
  });

  it('sin visualViewport se queda con innerHeight', () => {
    const w = { innerHeight: 894, innerWidth: 393 } as unknown as Window;
    expect(medir(w).altoVisible).toBe(894);
  });

  it('lo cuenta en una línea legible', () => {
    expect(describir({ alto: -62, altoVisible: -62, ancho: 393 })).toBe('393x-62px (visible -62px)');
  });
});

describe('empujarLaVentana', () => {
  const crearVentana = () => {
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'viewport');
    meta.setAttribute('content', 'width=device-width, initial-scale=1.0');
    document.head.appendChild(meta);
    return meta;
  };

  afterEach(() => {
    document.head.querySelectorAll('meta[name="viewport"]').forEach((m) => m.remove());
    document.body.innerHTML = '';
  });

  it('suelta el campo que tenía el foco: es lo que retira el teclado', () => {
    const campo = document.createElement('input');
    document.body.appendChild(campo);
    campo.focus();
    expect(document.activeElement).toBe(campo);

    empujarLaVentana(window);

    expect(document.activeElement).not.toBe(campo);
  });

  it('toca la etiqueta viewport y la devuelve como estaba', async () => {
    const meta = crearVentana();
    const original = meta.getAttribute('content');

    empujarLaVentana(window);
    // Durante el empujón la etiqueta ha cambiado: es lo que obliga a
    // recalcular. Lo que importa es que vuelva.
    expect(meta.getAttribute('content')).not.toBe(original);

    await new Promise((r) => requestAnimationFrame(() => r(null)));
    expect(meta.getAttribute('content')).toBe(original);
  });

  it('no revienta si no hay etiqueta viewport ni foco', () => {
    expect(() => empujarLaVentana(window)).not.toThrow();
  });
});

describe('vigilarVentanaRota', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(anotar).mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Una ventana de mentira cuyo alto se puede cambiar a mano. */
  const ventanaFalsa = (alto: number) => {
    const w = {
      innerHeight: alto,
      innerWidth: 393,
      visualViewport: undefined,
      document,
      setInterval: globalThis.setInterval.bind(globalThis),
      clearInterval: globalThis.clearInterval.bind(globalThis),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      scrollTo: vi.fn(),
      requestAnimationFrame: vi.fn(),
    };
    return w as unknown as Window & { innerHeight: number; scrollTo: ReturnType<typeof vi.fn> };
  };

  it('una ventana sana no escribe nada en el diario', () => {
    const w = ventanaFalsa(894);
    const parar = vigilarVentanaRota(w);
    vi.advanceTimersByTime(CADA_MS * 5);
    parar();
    expect(anotar).not.toHaveBeenCalled();
  });

  it('apunta la ventana imposible y la empuja', () => {
    const w = ventanaFalsa(-62);
    const parar = vigilarVentanaRota(w);
    vi.advanceTimersByTime(CADA_MS);
    parar();

    expect(anotar).toHaveBeenCalledWith('bloqueo', expect.stringContaining('393x-62px'));
    expect(anotar).toHaveBeenCalledWith('bloqueo', expect.stringContaining('imposible'));
    expect(w.scrollTo).toHaveBeenCalled();
  });

  it('sólo apunta una vez por episodio, aunque siga rota', () => {
    const w = ventanaFalsa(-62);
    const parar = vigilarVentanaRota(w);
    vi.advanceTimersByTime(CADA_MS * 8);
    parar();

    const bloqueos = vi.mocked(anotar).mock.calls.filter((c) => c[0] === 'bloqueo');
    expect(bloqueos).toHaveLength(1);
  });

  it('no insiste con el empujón más de una vez cada diez segundos', () => {
    const w = ventanaFalsa(-62);
    const parar = vigilarVentanaRota(w);
    vi.advanceTimersByTime(CADA_MS * 25);
    parar();

    // 25 s rota: el primero y dos más. Nunca uno por segundo.
    expect(w.scrollTo.mock.calls.length).toBeLessThanOrEqual(3);
    expect(w.scrollTo.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('cuenta cuándo se recuperó y con cuántos empujones', () => {
    const w = ventanaFalsa(-62);
    const parar = vigilarVentanaRota(w);
    vi.advanceTimersByTime(CADA_MS * 3);
    w.innerHeight = 894;
    vi.advanceTimersByTime(CADA_MS);
    parar();

    const avisos = vi.mocked(anotar).mock.calls.filter((c) => c[0] === 'aviso');
    expect(avisos).toHaveLength(1);
    expect(avisos[0][1]).toContain('volvió a medir 393x894px');
    expect(avisos[0][1]).toContain('empujón');
  });

  it('parar deja de mirar', () => {
    const w = ventanaFalsa(-62);
    const parar = vigilarVentanaRota(w);
    parar();
    vi.advanceTimersByTime(CADA_MS * 5);
    expect(anotar).not.toHaveBeenCalled();
  });
});
