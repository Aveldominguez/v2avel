/**
 * Lo que fija esta prueba es el caso real del 18/12/2026 a las 15:41:50:
 * una ventana de -62px de alto, con la pantalla intacta a la vista y ni un
 * toque que llegue a ningún sitio.
 */
import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  medir,
  ventanaImposible,
  describir,
  empujarLaVentana,
  rehacerElArbol,
  sePuedeMedir,
  ponerCartel,
  vigilarVentanaRota,
  CADA_MS,
  CARTEL_TRAS_MS,
  INTENTOS_MAXIMOS,
  AVISAR_CADA_MS,
  ID_CARTEL,
  ETIQUETA_CAMBIADA_MS,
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

  it('sólo lo visible estropeado NO lo es: en iOS 27.3 los toques llegan', () => {
    expect(ventanaImposible({ alto: 894, altoVisible: -62, ancho: 440 })).toBe(false);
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

  it('pide que el teclado no cuente, y devuelve la etiqueta', () => {
    vi.useFakeTimers();
    try {
      const meta = crearVentana();
      const original = meta.getAttribute('content');

      empujarLaVentana(window);
      expect(meta.getAttribute('content')).toContain('interactive-widget=overlays-content');

      // Un fotograma después sigue cambiada: si no, iOS no llega a verlo.
      vi.advanceTimersByTime(50);
      expect(meta.getAttribute('content')).not.toBe(original);

      vi.advanceTimersByTime(ETIQUETA_CAMBIADA_MS);
      expect(meta.getAttribute('content')).toBe(original);
    } finally {
      vi.useRealTimers();
    }
  });

  it('no devuelve nunca resizes-content, que es quien rompe la ventana', () => {
    vi.useFakeTimers();
    try {
      const meta = crearVentana();
      meta.setAttribute('content', 'width=device-width, interactive-widget=resizes-content');
      empujarLaVentana(window);
      vi.advanceTimersByTime(ETIQUETA_CAMBIADA_MS);
      expect(meta.getAttribute('content')).toBe('width=device-width');
    } finally {
      vi.useRealTimers();
    }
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
      setTimeout: globalThis.setTimeout.bind(globalThis),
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

    // 25 s rota: el primero y otro. Nunca uno por segundo.
    expect(w.scrollTo.mock.calls.length).toBe(2);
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

/**
 * Lo del 20/12/2026 a las 09:14:41: 440x-33554432px, o sea -2^25, el tope por
 * abajo de la unidad de maquetación de WebKit. El empujón suave no la sacó de
 * ahí en 13 minutos, y el usuario tuvo que cerrar la app a mano.
 */
describe('el caso del 20/12: la unidad de maquetación saturada', () => {
  const SATURADO = -33554432;

  it('-2^25 es una ventana imposible', () => {
    expect(ventanaImposible({ alto: SATURADO, altoVisible: SATURADO, ancho: 440 })).toBe(true);
  });

  it('se cuenta tal cual salió en el informe', () => {
    expect(describir({ alto: SATURADO, altoVisible: SATURADO, ancho: 440 })).toBe(
      '440x-33554432px (visible -33554432px)',
    );
  });
});

describe('rehacerElArbol', () => {
  afterEach(() => {
    document.getElementById('root')?.remove();
  });

  it('esconde y devuelve #root, dejándolo como estaba', () => {
    const raiz = document.createElement('div');
    raiz.id = 'root';
    raiz.style.display = 'flex';
    document.body.appendChild(raiz);

    rehacerElArbol(window);

    expect(raiz.style.display).toBe('flex');
  });

  it('si no había display puesto, no se inventa ninguno', () => {
    const raiz = document.createElement('div');
    raiz.id = 'root';
    document.body.appendChild(raiz);

    rehacerElArbol(window);

    expect(raiz.style.display).toBe('');
  });

  it('sin #root no revienta', () => {
    expect(() => rehacerElArbol(window)).not.toThrow();
  });
});

describe('los intentos, de principio a fin', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(anotar).mockClear();
    const raiz = document.createElement('div');
    raiz.id = 'root';
    document.body.appendChild(raiz);
  });
  afterEach(() => {
    vi.useRealTimers();
    document.getElementById('root')?.remove();
  });

  const ventanaFalsa = (alto: number) => {
    const w = {
      innerHeight: alto,
      innerWidth: 440,
      visualViewport: undefined,
      document,
      location: { reload: vi.fn() },
      setInterval: globalThis.setInterval.bind(globalThis),
      clearInterval: globalThis.clearInterval.bind(globalThis),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      scrollTo: vi.fn(),
      requestAnimationFrame: vi.fn(),
      setTimeout: globalThis.setTimeout.bind(globalThis),
    };
    return w as unknown as Window & {
      innerHeight: number;
      scrollTo: ReturnType<typeof vi.fn>;
      location: { reload: ReturnType<typeof vi.fn> };
    };
  };

  it('deja rastro cada medio minuto mientras sigue rota', () => {
    const w = ventanaFalsa(-33554432);
    const parar = vigilarVentanaRota(w);
    vi.advanceTimersByTime(AVISAR_CADA_MS + CADA_MS);
    parar();

    const bloqueos = vi.mocked(anotar).mock.calls.filter((c) => c[0] === 'bloqueo');
    expect(bloqueos.length).toBeGreaterThanOrEqual(2);
    expect(bloqueos[1][1]).toContain('sigue rota');
    expect(bloqueos[1][1]).toContain('empujón');
  });

  it('el segundo empujón ya rehace el árbol', () => {
    const raiz = document.getElementById('root')!;
    raiz.style.display = 'block';
    const w = ventanaFalsa(-33554432);
    const parar = vigilarVentanaRota(w);
    vi.advanceTimersByTime(CADA_MS * 12);
    parar();

    // Se devuelve siempre a como estaba, pase lo que pase.
    expect(raiz.style.display).toBe('block');
    expect(w.scrollTo.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});

/**
 * Lo del 21/12/2026 a las 17:14:48: el mismo -2^25 del 20/12, y sin embargo
 * ningún bloqueo. iOS devolvió una ventana saturada justo al suspender la
 * app. Lo que fijan estas pruebas es que una página oculta no se mide, y
 * sobre todo que no se recarga sola en el bolsillo de nadie.
 */
describe('el caso del 21/12: la app oculta no se mide', () => {
  const SATURADO = -33554432;

  const ocultar = (oculta: boolean) => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (oculta ? 'hidden' : 'visible'),
    });
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(anotar).mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
    delete (document as unknown as { visibilityState?: unknown }).visibilityState;
  });

  const ventanaFalsa = (alto: number) => {
    const w = {
      innerHeight: alto,
      innerWidth: 440,
      visualViewport: undefined,
      document,
      location: { reload: vi.fn() },
      setInterval: globalThis.setInterval.bind(globalThis),
      clearInterval: globalThis.clearInterval.bind(globalThis),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      scrollTo: vi.fn(),
      requestAnimationFrame: vi.fn(),
      setTimeout: globalThis.setTimeout.bind(globalThis),
    };
    return w as unknown as Window & {
      innerHeight: number;
      scrollTo: ReturnType<typeof vi.fn>;
      location: { reload: ReturnType<typeof vi.fn> };
    };
  };

  it('a la vista sí se puede medir', () => {
    expect(sePuedeMedir({ visibilityState: 'visible' })).toBe(true);
  });

  it('oculta no', () => {
    expect(sePuedeMedir({ visibilityState: 'hidden' })).toBe(false);
  });

  it('cualquier otro estado cuenta como a la vista', () => {
    // 'prerender' existe y no es estar dormida: en la duda, se mira.
    expect(sePuedeMedir({ visibilityState: 'prerender' as DocumentVisibilityState })).toBe(true);
  });

  it('la escala del 21/12 entera: ni una línea en el diario', () => {
    ocultar(true);
    const w = ventanaFalsa(SATURADO);
    const parar = vigilarVentanaRota(w);
    vi.advanceTimersByTime(60_000 * 3);
    parar();

    expect(anotar).not.toHaveBeenCalled();
    expect(w.scrollTo).not.toHaveBeenCalled();
  });

  it('con la app en el bolsillo NO se recarga, por mucho que tarde', () => {
    ocultar(true);
    const w = ventanaFalsa(SATURADO);
    const parar = vigilarVentanaRota(w);
    vi.advanceTimersByTime(60_000 * 5);
    parar();

    expect(w.location.reload).not.toHaveBeenCalled();
  });

  it('al volver a la vista, si de verdad sigue rota, entonces sí se apunta', () => {
    ocultar(true);
    const w = ventanaFalsa(SATURADO);
    const parar = vigilarVentanaRota(w);
    vi.advanceTimersByTime(CADA_MS * 5);
    expect(anotar).not.toHaveBeenCalled();

    ocultar(false);
    vi.advanceTimersByTime(CADA_MS);
    parar();

    expect(anotar).toHaveBeenCalledWith('bloqueo', expect.stringContaining('440x-33554432px'));
    expect(w.scrollTo).toHaveBeenCalled();
  });

  it('si se duerme con un episodio abierto, el episodio se descarta', () => {
    ocultar(false);
    const w = ventanaFalsa(-62);
    const parar = vigilarVentanaRota(w);
    vi.advanceTimersByTime(CADA_MS * 3);
    expect(vi.mocked(anotar).mock.calls.filter((c) => c[0] === 'bloqueo')).toHaveLength(1);

    ocultar(true);
    vi.advanceTimersByTime(CADA_MS);
    parar();

    const avisos = vi.mocked(anotar).mock.calls.filter((c) => c[0] === 'aviso');
    expect(avisos).toHaveLength(1);
    expect(avisos[0][1]).toContain('pasó a segundo plano');
    expect(avisos[0][1]).toContain('no cuenta como bloqueo');
  });

  it('y al volver sana no presume de una recuperación que no hubo', () => {
    ocultar(false);
    const w = ventanaFalsa(-62);
    const parar = vigilarVentanaRota(w);
    vi.advanceTimersByTime(CADA_MS * 3);

    ocultar(true);
    vi.advanceTimersByTime(CADA_MS);
    vi.mocked(anotar).mockClear();

    // Vuelve del bolsillo con la ventana perfecta: no hay nada que contar.
    w.innerHeight = 894;
    ocultar(false);
    vi.advanceTimersByTime(CADA_MS * 3);
    parar();

    expect(anotar).not.toHaveBeenCalled();
  });

  it('dormirse con la ventana sana no escribe nada', () => {
    ocultar(false);
    const w = ventanaFalsa(894);
    const parar = vigilarVentanaRota(w);
    vi.advanceTimersByTime(CADA_MS * 3);
    ocultar(true);
    vi.advanceTimersByTime(CADA_MS * 3);
    parar();

    expect(anotar).not.toHaveBeenCalled();
  });

  it('el reloj del cartel empieza de cero al despertar, no arrastra el sueño', () => {
    ocultar(false);
    const w = ventanaFalsa(SATURADO);
    const parar = vigilarVentanaRota(w);
    vi.advanceTimersByTime(CADA_MS * 2);

    // Media hora en el bolsillo, todavía rota.
    ocultar(true);
    vi.advanceTimersByTime(30 * 60_000);
    expect(document.getElementById(ID_CARTEL)).toBeNull();

    ocultar(false);
    vi.advanceTimersByTime(CARTEL_TRAS_MS - CADA_MS);
    expect(document.getElementById(ID_CARTEL)).toBeNull();

    vi.advanceTimersByTime(CADA_MS * 3);
    expect(document.getElementById(ID_CARTEL)).not.toBeNull();
    parar();
  });
});

/**
 * Lo del 25/12/2026 a las 19:34, vuelo W46671: quince empujones y una recarga
 * que no movieron el alto ni un píxel, y que el agente vio como una app que
 * «se reiniciaba constantemente».
 */
describe('el caso del 25/12: ni reinicios ni silencio', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(anotar).mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
    document.getElementById(ID_CARTEL)?.remove();
  });

  const ventanaFalsa = (alto: number) => ({
    innerHeight: alto,
    innerWidth: 440,
    screen: { height: 956 },
    visualViewport: undefined,
    document,
    location: { reload: vi.fn() },
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    scrollTo: vi.fn(),
    requestAnimationFrame: vi.fn(),
  }) as unknown as Window & {
    innerHeight: number;
    scrollTo: ReturnType<typeof vi.fn>;
    location: { reload: ReturnType<typeof vi.fn> };
  };

  it('en diez minutos rota no recarga nunca y sólo empuja dos veces', () => {
    const w = ventanaFalsa(-62);
    const parar = vigilarVentanaRota(w);
    vi.advanceTimersByTime(10 * 60_000);
    parar();

    expect(w.location.reload).not.toHaveBeenCalled();
    expect(w.scrollTo).toHaveBeenCalledTimes(INTENTOS_MAXIMOS);
  });

  it('a los pocos segundos dice qué hacer, y una sola vez', () => {
    const w = ventanaFalsa(-62);
    const parar = vigilarVentanaRota(w);
    vi.advanceTimersByTime(CADA_MS * 3);
    expect(document.getElementById(ID_CARTEL)).toBeNull();

    vi.advanceTimersByTime(60_000);
    expect(document.querySelectorAll(`#${ID_CARTEL}`)).toHaveLength(1);
    expect(document.getElementById(ID_CARTEL)!.textContent).toContain('Cierra la app');
    const veces = vi.mocked(anotar).mock.calls.filter((c) => String(c[1]).includes('cartel'));
    expect(veces).toHaveLength(1);
    parar();
  });

  it('si la ventana vuelve, el cartel se va', () => {
    const w = ventanaFalsa(-62);
    const parar = vigilarVentanaRota(w);
    vi.advanceTimersByTime(CARTEL_TRAS_MS + CADA_MS * 2);
    expect(document.getElementById(ID_CARTEL)).not.toBeNull();

    w.innerHeight = 894;
    vi.advanceTimersByTime(CADA_MS);
    expect(document.getElementById(ID_CARTEL)).toBeNull();
    parar();
  });

  it('el alto del cartel sale de la pantalla, no de la ventana rota', () => {
    ponerCartel(ventanaFalsa(-62));
    const c = document.getElementById(ID_CARTEL)!;
    expect(c.style.height).toBe('956px');
    expect(c.style.width).toBe('440px');
  });
});

describe('index.html: la etiqueta que rompía la ventana', () => {
  const html = readFileSync('index.html', 'utf8');
  const etiqueta = /<meta name="viewport" content="([^"]*)"/.exec(html)![1];
  const guion = /<script>\s*(try \{\s*if \(\/Android[\s\S]*?)<\/script>/.exec(html)![1];

  const conMovil = (ua: string) => {
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'viewport');
    meta.setAttribute('content', etiqueta);
    document.head.appendChild(meta);
    new Function('navigator', 'document', guion)({ userAgent: ua }, document);
    const queda = meta.getAttribute('content');
    meta.remove();
    return queda;
  };

  it('en iPhone el teclado no toca el alto de la app', () => {
    expect(conMovil('Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)')).not.toContain('interactive-widget');
  });

  it('en Android sigue como estaba', () => {
    expect(conMovil('Mozilla/5.0 (Linux; Android 10; K)')).toContain('interactive-widget=resizes-content');
  });
});
