import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import {
  decidirActualizacion,
  esArranqueEnFrio,
  arranqueEnFrio,
  olvidarArranque,
  esRutaDeEscala,
  leerIntentoPrevio,
  apuntarIntento,
  olvidarIntento,
  recargarConElPaqueteNuevo,
  actualizarAlArrancar,
  CLAVE_SESION_VIVA,
  CLAVE_INTENTO,
  type Circunstancias,
} from './actualizacionEnArranque';
import { borrarDiario, diarioComoTexto } from './diario';

/** Un caso en el que SÍ se actualizaría; cada test rompe una cosa. */
const todoListo: Circunstancias = {
  arranqueEnFrio: true,
  versionLocal: '4.918',
  versionRemota: '4.920',
  ruta: '/rampa',
  servidorAlcanzable: true,
  intentoPrevio: null,
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  borrarDiario();
});

describe('cuándo se coge sola la versión nueva', () => {
  it('con todo en su sitio, se actualiza', () => {
    expect(decidirActualizacion(todoListo)).toEqual({ aplicar: true });
  });

  it('si ya está en la última, no hace nada', () => {
    const d = decidirActualizacion({ ...todoListo, versionRemota: '4.918' });
    expect(d.aplicar).toBe(false);
  });

  it('si no se pudo leer la versión del servidor, no hace nada', () => {
    expect(decidirActualizacion({ ...todoListo, versionRemota: '' }).aplicar).toBe(false);
  });

  it('con la app ya abierta NO recarga, aunque haya versión nueva', () => {
    const d = decidirActualizacion({ ...todoListo, arranqueEnFrio: false });
    expect(d.aplicar).toBe(false);
    expect(d.aplicar === false && d.porque).toMatch(/trabajo a medias/);
  });

  it('con una escala abierta NO recarga, ni en arranque en frío', () => {
    for (const ruta of ['/turnaround/new', '/turnaround/abc-123']) {
      const d = decidirActualizacion({ ...todoListo, ruta });
      expect(d.aplicar, ruta).toBe(false);
      expect(d.aplicar === false && d.porque).toMatch(/escala abierta/);
    }
  });

  it('sin llegar al servidor NO recarga: se quedaría sin paquete', () => {
    const d = decidirActualizacion({ ...todoListo, servidorAlcanzable: false });
    expect(d.aplicar).toBe(false);
    expect(d.aplicar === false && d.porque).toMatch(/no se llega al servidor/);
  });

  it('no se mete en bucle: si ya se intentó esa versión y seguimos aquí, se rinde', () => {
    const d = decidirActualizacion({ ...todoListo, intentoPrevio: '4.920' });
    expect(d.aplicar).toBe(false);
    expect(d.aplicar === false && d.porque).toMatch(/ya se intentó saltar a la v4\.920/);
  });

  it('un intento de OTRA versión no frena el salto a la nueva', () => {
    expect(decidirActualizacion({ ...todoListo, intentoPrevio: '4.919' })).toEqual({ aplicar: true });
  });
});

describe('la ruta de una escala', () => {
  it('reconoce las escalas y no confunde otras pantallas', () => {
    expect(esRutaDeEscala('/turnaround/new')).toBe(true);
    expect(esRutaDeEscala('/turnaround/7f3')).toBe(true);
    expect(esRutaDeEscala('/turnaround')).toBe(true);
    expect(esRutaDeEscala('/rampa')).toBe(false);
    expect(esRutaDeEscala('/select')).toBe(false);
    expect(esRutaDeEscala('/admin')).toBe(false);
    // Que no pique con algo que sólo empiece parecido.
    expect(esRutaDeEscala('/turnarounds-viejos')).toBe(false);
  });
});

describe('arranque en frío', () => {
  it('la primera vez sí, y a partir de ahí no', () => {
    expect(esArranqueEnFrio()).toBe(true);
    expect(sessionStorage.getItem(CLAVE_SESION_VIVA)).toBe('1');
    expect(esArranqueEnFrio()).toBe(false);
    expect(esArranqueEnFrio()).toBe(false);
  });
});

describe('la misma respuesta durante toda la carga', () => {
  beforeEach(() => olvidarArranque());

  it('aunque React monte el efecto dos veces, sigue diciendo que es arranque en frío', () => {
    expect(arranqueEnFrio()).toBe(true);
    expect(arranqueEnFrio()).toBe(true);
    expect(arranqueEnFrio()).toBe(true);
  });

  it('si la app ya estaba abierta, dice que no y no cambia de idea', () => {
    sessionStorage.setItem(CLAVE_SESION_VIVA, '1');
    expect(arranqueEnFrio()).toBe(false);
    expect(arranqueEnFrio()).toBe(false);
  });
});

describe('la memoria del intento', () => {
  it('se apunta y se lee', () => {
    expect(leerIntentoPrevio()).toBe(null);
    apuntarIntento('4.920');
    expect(leerIntentoPrevio()).toBe('4.920');
    expect(localStorage.getItem(CLAVE_INTENTO)).toBe('4.920');
  });

  it('se olvida en cuanto esa versión ya está corriendo', () => {
    apuntarIntento('4.920');
    olvidarIntento('4.920');
    expect(leerIntentoPrevio()).toBe(null);
  });

  it('NO se olvida si sigue corriendo la vieja: ese es el freno del bucle', () => {
    apuntarIntento('4.920');
    olvidarIntento('4.918');
    expect(leerIntentoPrevio()).toBe('4.920');
  });
});

describe('qué deja escrito en el diario', () => {
  it('cuando no actualiza, dice por qué y con qué versiones', async () => {
    await actualizarAlArrancar({ ...todoListo, arranqueEnFrio: false });
    const t = diarioComoTexto();
    expect(t).toMatch(/hay la v4\.920 y este móvil va por la v4\.918/);
    expect(t).toMatch(/trabajo a medias/);
  });

  it('cuando ya está en la última, no ensucia el diario', async () => {
    await actualizarAlArrancar({ ...todoListo, versionRemota: '4.918' });
    expect(diarioComoTexto()).not.toMatch(/actualiz/i);
  });

  it('no recarga aunque la decisión sea que no', async () => {
    const fue = await actualizarAlArrancar({ ...todoListo, servidorAlcanzable: false });
    expect(fue).toBe(false);
  });
});

describe('la recarga en sí', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  const serviceWorkerFalso = (opciones: { registro: unknown; relevo: boolean }) => {
    const oyentes: Record<string, Array<() => void>> = {};
    vi.stubGlobal('navigator', {
      ...navigator,
      serviceWorker: {
        getRegistration: async () => opciones.registro,
        addEventListener: (ev: string, cb: () => void) => {
          (oyentes[ev] ||= []).push(cb);
          // El relevo llega en cuanto alguien se pone a escuchar.
          if (ev === 'controllerchange' && opciones.relevo) queueMicrotask(cb);
        },
        removeEventListener: () => {},
      },
    });
    return oyentes;
  };

  it('si no hay service worker registrado, se rinde sin recargar', async () => {
    serviceWorkerFalso({ registro: undefined, relevo: false });
    const recargar = vi.fn();
    expect(await recargarConElPaqueteNuevo(recargar)).toBe(false);
    expect(recargar).not.toHaveBeenCalled();
  });

  it('pide la actualización y recarga cuando el nuevo toma el mando', async () => {
    const update = vi.fn(async () => {});
    serviceWorkerFalso({ registro: { update }, relevo: true });
    const recargar = vi.fn();
    expect(await recargarConElPaqueteNuevo(recargar)).toBe(true);
    expect(update).toHaveBeenCalledOnce();
    expect(recargar).toHaveBeenCalledOnce();
  });

  it('si el relevo no llega a tiempo, NO recarga: deja el banner', async () => {
    vi.useFakeTimers();
    const update = vi.fn(async () => {});
    serviceWorkerFalso({ registro: { update }, relevo: false });
    const recargar = vi.fn();
    const prometido = recargarConElPaqueteNuevo(recargar);
    await vi.advanceTimersByTimeAsync(21_000);
    expect(await prometido).toBe(false);
    expect(recargar).not.toHaveBeenCalled();
  });
});
