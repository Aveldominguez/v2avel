import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import worker, { cadenciaDe, hacerCopia } from './index.ts';
import { claveDesdeBase64, descifrar } from './cifrado.ts';
import { tablasDe } from './volcado.ts';

const CLAVE = 'bfQ0mXh8kZ2pL5vR7tY9cA1dE3gJ6nM4qS8wU0xB2zI=';

/** Un cubo de R2 de mentira, que se queda con lo que le echen. */
const cuboFalso = () => {
  const objetos = new Map<string, Uint8Array>();
  return {
    objetos,
    put: async (k: string, v: Uint8Array) => { objetos.set(k, v); },
    head: async (k: string) => (objetos.has(k) ? {} : null),
    list: async () => ({ delimitedPrefixes: [] as string[] }),
  };
};

/**
 * Supabase de mentira. Devuelve `filas` filas de la tabla que se le pida,
 * paginando como lo hace PostgREST.
 */
const supabaseFalso = (filasPorTabla: Record<string, number>, fallaEn?: string) => {
  const peticiones: string[] = [];
  const fn = vi.fn(async (url: string) => {
    peticiones.push(url);
    const tabla = new URL(url).pathname.split('/').pop()!;
    if (tabla === fallaEn) {
      return new Response('permission denied', { status: 403 });
    }
    const total = filasPorTabla[tabla] ?? 0;
    const u = new URL(url);
    const limite = Number(u.searchParams.get('limit'));
    const desde = Number(u.searchParams.get('offset'));
    const cuantas = Math.max(0, Math.min(limite, total - desde));
    const filas = Array.from({ length: cuantas }, (_, i) => ({ id: `${tabla}-${desde + i}` }));
    return new Response(JSON.stringify(filas), {
      status: 200, headers: { 'content-type': 'application/json' },
    });
  });
  return { fn, peticiones };
};

const entorno = (cubo: ReturnType<typeof cuboFalso>, clave = CLAVE) => ({
  COPIAS: cubo as never,
  SUPABASE_URL: 'https://ejemplo.supabase.co',
  SUPABASE_SERVICE_ROLE: 'clave-de-servicio-de-mentira',
  COPIAS_CLAVE: clave,
});

beforeEach(() => { vi.stubGlobal('fetch', vi.fn()); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('qué cadencia dispara cada reloj', () => {
  it('el del día 1 a las 3 es la mensual', () => {
    expect(cadenciaDe('0 3 1 * *')).toBe('mensual');
  });
  it('el del domingo a las 2 es la semanal', () => {
    expect(cadenciaDe('0 2 * * SUN')).toBe('semanal');
  });

  it('da igual cómo se escriba el domingo', () => {
    /*
     * Cloudflare rechaza el «0» (allí el día de la semana va de 1 a 7, con
     * 1 = domingo). Si esto comparase la cadena, cambiar «0» por «SUN» habría
     * archivado la copia del domingo como diaria, sin fallar y sin avisar.
     */
    for (const domingo of ['SUN', 'sun', '1', '7']) {
      expect(cadenciaDe(`0 2 * * ${domingo}`)).toBe('semanal');
    }
  });

  it('da igual la hora a la que se muevan', () => {
    expect(cadenciaDe('30 5 * * SUN')).toBe('semanal');
    expect(cadenciaDe('15 4 1 * *')).toBe('mensual');
    expect(cadenciaDe('45 23 * * *')).toBe('diaria');
  });
  it('el de todos los días es la diaria', () => {
    expect(cadenciaDe('0 1 * * *')).toBe('diaria');
  });
  it('lo que acota el día del mes manda sobre lo demás', () => {
    // El día 1 que caiga en domingo dispara los dos relojes; cada uno a su
    // carpeta, y el del día 1 es el mensual.
    expect(cadenciaDe('0 3 1 * SUN')).toBe('mensual');
  });

  it('un cron raro o vacío hace una diaria, no se queda sin hacer nada', () => {
    // Más vale una copia de más que ninguna por no saber clasificarla.
    expect(cadenciaDe('')).toBe('diaria');
    expect(cadenciaDe('0 4')).toBe('diaria');
  });
});

describe('una copia entera', () => {
  it('deja la marca COMPLETA, y la deja la última', async () => {
    const cubo = cuboFalso();
    const { fn } = supabaseFalso({ turnarounds: 3 });
    vi.stubGlobal('fetch', fn);

    await hacerCopia(entorno(cubo), 'diaria', new Date('2026-12-23T01:00:00Z'));

    const claves = [...cubo.objetos.keys()];
    expect(claves).toContain('copias/diaria/2026-12-23/COMPLETA');
    // Lo último que se escribe: así su presencia prueba que lo demás está.
    expect(claves.at(-1)).toBe('copias/diaria/2026-12-23/COMPLETA');
  });

  it('si una tabla falla NO deja la marca, para que la copia a medias se note', async () => {
    /*
     * Esto es lo que separa una copia buena de una inútil. Sin la marca, una
     * copia truncada tiene el mismo aspecto que una completa, y eso se
     * descubre el día que hace falta restaurar.
     */
    const cubo = cuboFalso();
    const { fn } = supabaseFalso({ turnarounds: 3 }, 'profiles');
    vi.stubGlobal('fetch', fn);

    await expect(hacerCopia(entorno(cubo), 'diaria')).rejects.toThrow(/profiles: 403/);
    expect([...cubo.objetos.keys()].some((k) => k.endsWith('/COMPLETA'))).toBe(false);
  });

  it('lo que llegó a subirse antes del fallo se queda', async () => {
    // Media copia sirve de algo el día malo. Y el cubo debe estar bloqueado
    // contra borrados, así que intentar limpiar fallaría igualmente.
    const cubo = cuboFalso();
    const { fn } = supabaseFalso({ turnarounds: 3 }, 'profiles');
    vi.stubGlobal('fetch', fn);

    await expect(hacerCopia(entorno(cubo), 'diaria')).rejects.toThrow();
    expect([...cubo.objetos.keys()].some((k) => k.includes('/turnarounds/'))).toBe(true);
  });

  it('nada sale del Worker sin cifrar', async () => {
    const cubo = cuboFalso();
    const { fn } = supabaseFalso({ turnarounds: 2 });
    vi.stubGlobal('fetch', fn);

    await hacerCopia(entorno(cubo), 'diaria', new Date('2026-12-23T01:00:00Z'));

    for (const [ruta, bytes] of cubo.objetos) {
      if (ruta.endsWith('/COMPLETA')) continue; // sólo lleva una fecha
      expect(new TextDecoder().decode(bytes.subarray(0, 8))).toBe('V2AVELC1');
    }
  });

  it('lo subido se puede volver a leer con la clave', async () => {
    const cubo = cuboFalso();
    const { fn } = supabaseFalso({ turnarounds: 2 });
    vi.stubGlobal('fetch', fn);

    await hacerCopia(entorno(cubo), 'diaria', new Date('2026-12-23T01:00:00Z'));

    const ruta = 'copias/diaria/2026-12-23/turnarounds/0000.ndjson.enc';
    const claro = await descifrar(await claveDesdeBase64(CLAVE), cubo.objetos.get(ruta)!, ruta);
    const lineas = new TextDecoder().decode(claro).trim().split('\n');
    expect(lineas).toHaveLength(2);
    expect(JSON.parse(lineas[0])).toEqual({ id: 'turnarounds-0' });
  });
});

describe('la paginación', () => {
  it('trae todas las filas aunque no quepan en una página', async () => {
    const cubo = cuboFalso();
    // 450 filas con páginas de 200: 200 + 200 + 50.
    const { fn } = supabaseFalso({ turnarounds: 450 });
    vi.stubGlobal('fetch', fn);

    const m = await hacerCopia(entorno(cubo), 'diaria', new Date('2026-12-23T01:00:00Z'));
    const resumen = m.tablas.find((t) => t.tabla === 'turnarounds')!;
    expect(resumen.filas).toBe(450);
    expect(resumen.paginas).toBe(3);
  });

  it('una tabla vacía no deja ficheros ni rompe la copia', async () => {
    const cubo = cuboFalso();
    const { fn } = supabaseFalso({});
    vi.stubGlobal('fetch', fn);

    const m = await hacerCopia(entorno(cubo), 'diaria', new Date('2026-12-23T01:00:00Z'));
    expect(m.tablas.every((t) => t.filas === 0 && t.paginas === 0)).toBe(true);
    expect([...cubo.objetos.keys()].some((k) => k.endsWith('/COMPLETA'))).toBe(true);
  });

  it('si la última página viene justa no pide una de más', async () => {
    // Con 200 filas exactas hay que preguntar otra vez: no se sabe que
    // acabó. Con 150 no, y esa consulta ahorrada se nota en 29 tablas.
    const cubo = cuboFalso();
    const { fn, peticiones } = supabaseFalso({ turnarounds: 150 });
    vi.stubGlobal('fetch', fn);

    await hacerCopia(entorno(cubo), 'diaria');
    expect(peticiones.filter((u) => u.includes('/turnarounds'))).toHaveLength(1);
  });

  it('cada tabla se pide ordenada por su clave', async () => {
    const cubo = cuboFalso();
    const { fn, peticiones } = supabaseFalso({ catalog_airlines: 1, equipment_state: 1 });
    vi.stubGlobal('fetch', fn);

    await hacerCopia(entorno(cubo), 'diaria');
    expect(peticiones.find((u) => u.includes('/catalog_airlines'))).toContain('order=code');
    expect(peticiones.find((u) => u.includes('/equipment_state'))).toContain('order=unit_id');
  });

  it('la clave compuesta va con su coma escapada', async () => {
    const cubo = cuboFalso();
    const { fn, peticiones } = supabaseFalso({ equipment_review_checks: 1 });
    vi.stubGlobal('fetch', fn);

    await hacerCopia(entorno(cubo), 'diaria');
    expect(peticiones.find((u) => u.includes('/equipment_review_checks')))
      .toContain('order=session_id%2Cunit_id');
  });
});

describe('el manifiesto', () => {
  it('dice qué se copió y qué se dejó fuera, y por qué', async () => {
    const cubo = cuboFalso();
    const { fn } = supabaseFalso({ turnarounds: 1 });
    vi.stubGlobal('fetch', fn);

    const m = await hacerCopia(entorno(cubo), 'diaria', new Date('2026-12-23T01:00:00Z'));
    expect(m.tablas).toHaveLength(tablasDe('diaria').length);
    expect(m.fuera.map((f) => f.tabla)).toContain('arion_credentials');
  });

  it('avisa de lo que la copia NO lleva aunque lo parezca', async () => {
    /*
     * Las cuentas de acceso viven en el esquema `auth`, que esta vía no ve.
     * Quien abra la copia dentro de tres años tiene que leerlo ahí dentro y
     * no depender de acordarse.
     */
    const cubo = cuboFalso();
    vi.stubGlobal('fetch', supabaseFalso({}).fn);

    const m = await hacerCopia(entorno(cubo), 'diaria');
    expect(m.avisos.join(' ')).toMatch(/cuentas de acceso/i);
    expect(m.avisos.join(' ')).toMatch(/fotos no están aquí/i);
  });
});

describe('la consulta de estado, que es lo único que contesta por HTTP', () => {
  const pedir = (cabeceras: Record<string, string> = {}, secreto?: string) => {
    const cubo = cuboFalso();
    return worker.fetch(
      new Request('https://copias.example/estado', { headers: cabeceras }),
      { ...entorno(cubo), ESTADO_SECRETO: secreto } as never,
    );
  };

  it('sin secreto configurado no existe, ni siquiera para quien acierte', async () => {
    expect((await pedir({ 'x-copias-clave': 'loquesea' })).status).toBe(404);
  });

  it('con secreto, pero sin darlo, tampoco', async () => {
    expect((await pedir({}, 'abracadabra')).status).toBe(404);
  });

  it('con el secreto equivocado responde igual que si no existiera', async () => {
    // El mismo 404 en los tres casos: no se dice cuál de ellos es.
    expect((await pedir({ 'x-copias-clave': 'otro' }, 'abracadabra')).status).toBe(404);
  });

  it('con el secreto bueno contesta', async () => {
    const r = await pedir({ 'x-copias-clave': 'abracadabra' }, 'abracadabra');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ diaria: null, semanal: null, mensual: null });
  });

  it('cualquier otra ruta no existe', async () => {
    const cubo = cuboFalso();
    const r = await worker.fetch(
      new Request('https://copias.example/copias/diaria/2026-12-23/turnarounds/0000.ndjson.enc'),
      { ...entorno(cubo), ESTADO_SECRETO: 'abracadabra' } as never,
    );
    // No hay forma de bajarse una copia por aquí. No es un olvido.
    expect(r.status).toBe(404);
  });
});

describe('lo que no se hace', () => {
  it('sin clave de cifrado no se copia nada, en vez de copiar en claro', async () => {
    const cubo = cuboFalso();
    vi.stubGlobal('fetch', supabaseFalso({ turnarounds: 5 }).fn);

    await expect(hacerCopia(entorno(cubo, ''), 'diaria')).rejects.toThrow(/falta la clave/);
    expect(cubo.objetos.size).toBe(0);
  });

  it('la clave se comprueba ANTES de pedir ningún dato', async () => {
    // Si se comprobara después, los datos ya habrían salido de Supabase para
    // acabar sin poder escribirse. Mejor no sacarlos.
    const cubo = cuboFalso();
    const { fn } = supabaseFalso({ turnarounds: 5 });
    vi.stubGlobal('fetch', fn);

    await expect(hacerCopia(entorno(cubo, 'no-es-base64 ñ'), 'diaria')).rejects.toThrow();
    expect(fn).not.toHaveBeenCalled();
  });
});
