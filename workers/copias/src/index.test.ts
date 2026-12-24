import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import worker, { cadenciaDe, hacerCopia } from './index.ts';
import { claveDesdeBase64, descifrar } from './cifrado.ts';
import { TABLAS, tablasDe } from './volcado.ts';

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
 * paginando como lo hace PostgREST: «lo que va después de esta fila».
 */
const supabaseFalso = (
  filasPorTabla: Record<string, number>,
  opciones: {
    fallaEn?: string;
    /** Tope de filas por respuesta del servidor, pida lo que pida el cliente.
     *  PostgREST tiene el suyo, y ahí estuvo el fallo. */
    tope?: number;
    /** Para fingir que el total que declara la base de datos no cuadra. */
    totalDeclarado?: Record<string, number>;
    /** Se llama antes de contestar, para tocar la tabla a mitad de copia. */
    antesDe?: (tabla: string, numero: number) => void;
  } = {},
) => {
  const peticiones: { url: string; prefer: string | null }[] = [];
  const porTabla: Record<string, number> = {};
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    const prefer = new Headers(init?.headers).get('prefer');
    peticiones.push({ url, prefer });
    const u = new URL(url);
    const tabla = u.pathname.split('/').pop()!;
    porTabla[tabla] = (porTabla[tabla] ?? 0) + 1;
    opciones.antesDe?.(tabla, porTabla[tabla]);
    if (tabla === opciones.fallaEn) return new Response('permission denied', { status: 403 });

    const total = filasPorTabla[tabla] ?? 0;
    const pedidas = Number(u.searchParams.get('limit'));
    // El número de la última fila que ya se tiene, sacado del propio filtro.
    const columnas = TABLAS.find((t) => t.nombre === tabla)!.clave.split(',');
    const filtro = u.searchParams.get(columnas[0]) ?? u.searchParams.get('or');
    const desde = filtro ? Number(/-(\d+)"?\)*$/.exec(filtro)![1]) + 1 : 0;
    const limite = opciones.tope ? Math.min(pedidas, opciones.tope) : pedidas;
    const cuantas = Math.max(0, Math.min(limite, total - desde));
    const filas = Array.from({ length: cuantas }, (_, i) => (
      Object.fromEntries(columnas.map((c) => [c, `${tabla}-${desde + i}`]))));

    const cabeceras: Record<string, string> = { 'content-type': 'application/json' };
    if (prefer === 'count=exact') {
      const declarado = opciones.totalDeclarado?.[tabla] ?? total;
      cabeceras['content-range'] = `${desde}-${desde + Math.max(0, cuantas - 1)}/${declarado}`;
    }
    return new Response(JSON.stringify(filas), { status: 200, headers: cabeceras });
  });
  return { fn, peticiones, urls: () => peticiones.map((p) => p.url) };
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
    expect(claves).toContain('copias/diaria/2026-12-23T0100/COMPLETA');
    // Lo último que se escribe: así su presencia prueba que lo demás está.
    expect(claves.at(-1)).toBe('copias/diaria/2026-12-23T0100/COMPLETA');
  });

  it('si una tabla falla NO deja la marca, para que la copia a medias se note', async () => {
    /*
     * Esto es lo que separa una copia buena de una inútil. Sin la marca, una
     * copia truncada tiene el mismo aspecto que una completa, y eso se
     * descubre el día que hace falta restaurar.
     */
    const cubo = cuboFalso();
    const { fn } = supabaseFalso({ turnarounds: 3 }, { fallaEn: 'profiles' });
    vi.stubGlobal('fetch', fn);

    await expect(hacerCopia(entorno(cubo), 'diaria')).rejects.toThrow(/profiles: 403/);
    expect([...cubo.objetos.keys()].some((k) => k.endsWith('/COMPLETA'))).toBe(false);
  });

  it('lo que llegó a subirse antes del fallo se queda', async () => {
    // Media copia sirve de algo el día malo. Y el cubo debe estar bloqueado
    // contra borrados, así que intentar limpiar fallaría igualmente.
    const cubo = cuboFalso();
    const { fn } = supabaseFalso({ turnarounds: 3 }, { fallaEn: 'profiles' });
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

    const ruta = 'copias/diaria/2026-12-23T0100/turnarounds/0000.ndjson.enc';
    const claro = await descifrar(await claveDesdeBase64(CLAVE), cubo.objetos.get(ruta)!, ruta);
    const lineas = new TextDecoder().decode(claro).trim().split('\n');
    expect(lineas).toHaveLength(2);
    expect(JSON.parse(lineas[0])).toEqual({ id: 'turnarounds-0' });
  });
});

describe('el reloj espera a que la copia termine', () => {
  it('cuando scheduled() vuelve, la copia ya está entera', async () => {
    /*
     * La primera versión metía la copia en `ctx.waitUntil()` y devolvía al
     * instante. Cloudflare daba la invocación por terminada y CORTABA la
     * copia a media subida. No lo vio ninguna prueba ni el despliegue: sólo
     * se vio disparando una copia de verdad, y lo único que habría dado la
     * cara en producción es que la marca COMPLETA no aparecía jamás.
     *
     * Por eso esto comprueba lo único que importa: que al volver de
     * scheduled() el trabajo ESTÁ HECHO, no encargado.
     */
    const cubo = cuboFalso();
    vi.stubGlobal('fetch', supabaseFalso({ turnarounds: 3 }).fn);
    const ctx = { waitUntil: vi.fn(), passThroughOnException: vi.fn() };

    await worker.scheduled(
      { cron: '0 1 * * *' } as never,
      entorno(cubo) as never,
      ctx as never,
    );

    expect([...cubo.objetos.keys()].some((k) => k.endsWith('/COMPLETA'))).toBe(true);
    // Y no se ha delegado en waitUntil, que es lo que lo rompía.
    expect(ctx.waitUntil).not.toHaveBeenCalled();
  });

  it('si la copia falla, scheduled() lo lanza para que Cloudflare lo apunte', async () => {
    // Unas copias que fallan en silencio son peor que ninguna.
    const cubo = cuboFalso();
    vi.stubGlobal('fetch', supabaseFalso({ turnarounds: 1 }, { fallaEn: 'profiles' }).fn);

    await expect(
      worker.scheduled({ cron: '0 1 * * *' } as never, entorno(cubo) as never, {} as never),
    ).rejects.toThrow(/profiles: 403/);
  });
});

describe('la paginación', () => {
  it('trae todas las filas aunque no quepan en una página', async () => {
    const cubo = cuboFalso();
    // 900 filas con páginas de 400: 400 + 400 + 100.
    const { fn } = supabaseFalso({ turnarounds: 900 });
    vi.stubGlobal('fetch', fn);

    const m = await hacerCopia(entorno(cubo), 'diaria', new Date('2026-12-23T01:00:00Z'));
    const resumen = m.tablas.find((t) => t.tabla === 'turnarounds')!;
    expect(resumen.filas).toBe(900);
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

  it('una tabla que cabe en una página se pide una sola vez', async () => {
    // Si la primera página ya trae el total no se pregunta «¿hay más?», y esa
    // consulta ahorrada se nota en 28 tablas.
    const cubo = cuboFalso();
    const { fn, urls } = supabaseFalso({ turnarounds: 150 });
    vi.stubGlobal('fetch', fn);

    await hacerCopia(entorno(cubo), 'diaria');
    expect(urls().filter((u) => u.includes('/turnarounds'))).toHaveLength(1);
  });

  it('cada tabla se pide ordenada por su clave', async () => {
    const cubo = cuboFalso();
    const { fn, urls } = supabaseFalso({ catalog_airlines: 1, equipment_state: 1 });
    vi.stubGlobal('fetch', fn);

    await hacerCopia(entorno(cubo), 'diaria');
    expect(urls().find((u) => u.includes('/catalog_airlines'))).toContain('order=code');
    expect(urls().find((u) => u.includes('/equipment_state'))).toContain('order=unit_id');
  });

  it('la clave compuesta va con su coma escapada', async () => {
    const cubo = cuboFalso();
    const { fn, urls } = supabaseFalso({ equipment_review_checks: 1 });
    vi.stubGlobal('fetch', fn);

    await hacerCopia(entorno(cubo), 'diaria');
    expect(urls().find((u) => u.includes('/equipment_review_checks')))
      .toContain('order=session_id%2Cunit_id');
  });
});

describe('que la tabla se copie ENTERA, que es de lo que iba todo esto', () => {
  it('si el servidor devuelve menos filas de las pedidas, NO se da por terminada', async () => {
    /*
     * Este es el fallo que casi cuela una copia incompleta como buena.
     *
     * Se pedían 5.000 filas, PostgREST devolvía su tope, y el bucle entendía
     * «han venido menos de las pedidas, luego se acabó». `flight_cpm_data`,
     * con 23.817 filas, se quedó en 1.000 y la copia se marcó COMPLETA.
     *
     * Aquí el servidor finge ese tope: pida lo que pida, da 1.000.
     */
    const cubo = cuboFalso();
    const { fn } = supabaseFalso({ flight_cpm_data: 23817 }, { tope: 1000 });
    vi.stubGlobal('fetch', fn);

    const m = await hacerCopia(entorno(cubo), 'diaria', new Date('2026-12-23T01:00:00Z'));
    const r = m.tablas.find((x) => x.tabla === 'flight_cpm_data')!;
    expect(r.filas).toBe(23817);
    expect(r.paginas).toBe(24);
  });

  it('se avanza por las filas que vienen, no por las que se piden', async () => {
    // Si se avanzara por el tamaño pedido, con un tope del servidor se
    // saltarían filas entre página y página sin que nadie lo notase.
    const cubo = cuboFalso();
    const { fn } = supabaseFalso({ turnarounds: 1000 }, { tope: 300 });
    vi.stubGlobal('fetch', fn);

    await hacerCopia(entorno(cubo), 'diaria', new Date('2026-12-23T01:00:00Z'));
    const ruta = 'copias/diaria/2026-12-23T0100/turnarounds/0001.ndjson.enc';
    const claro = await descifrar(await claveDesdeBase64(CLAVE), cubo.objetos.get(ruta)!, ruta);
    // La segunda página tiene que empezar justo donde acabó la primera.
    expect(JSON.parse(new TextDecoder().decode(claro).split('\n')[0]))
      .toEqual({ id: 'turnarounds-300' });
  });

  it('si lo copiado no cuadra con lo que dice la base de datos, la copia FALLA', async () => {
    /*
     * La red de seguridad. Más vale quedarse sin copia esta noche y
     * enterarse, que tener treinta copias a medias dadas por buenas.
     */
    const cubo = cuboFalso();
    const { fn } = supabaseFalso(
      { turnarounds: 10 },
      { totalDeclarado: { turnarounds: 999 } },
    );
    vi.stubGlobal('fetch', fn);

    await expect(hacerCopia(entorno(cubo), 'diaria')).rejects
      .toThrow(/turnarounds: la base de datos dice 999 filas y se han copiado 10/);
    expect([...cubo.objetos.keys()].some((k) => k.endsWith('/COMPLETA'))).toBe(false);
  });

  it('el total se pide una sola vez por tabla, en la primera página', async () => {
    // Pedirlo en cada página hace contar la tabla entera una vez por página.
    const cubo = cuboFalso();
    const { fn, peticiones } = supabaseFalso({ turnarounds: 1000 }, { tope: 300 });
    vi.stubGlobal('fetch', fn);

    await hacerCopia(entorno(cubo), 'diaria');
    const deTurnarounds = peticiones.filter((p) => p.url.includes('/turnarounds'));
    expect(deTurnarounds.filter((p) => p.prefer === 'count=exact')).toHaveLength(1);
    expect(deTurnarounds[0].prefer).toBe('count=exact');
  });

  it('si el servidor no manda el total, no se inventa una comprobación', async () => {
    // Sin `Content-Range` no hay nada que cotejar: se copia y punto, en vez
    // de fallar por una comprobación que no se puede hacer.
    const cubo = cuboFalso();
    const fn = vi.fn(async () => new Response('[]', {
      status: 200, headers: { 'content-type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fn);

    const m = await hacerCopia(entorno(cubo), 'diaria');
    expect(m.tablas.every((x) => x.esperadas === null)).toBe(true);
  });
});

describe('la app sigue viva mientras se copia', () => {
  const turnaroundsDe = async (cubo: ReturnType<typeof cuboFalso>) => {
    const clave = await claveDesdeBase64(CLAVE);
    const ids: string[] = [];
    for (const [ruta, sobre] of cubo.objetos) {
      if (!ruta.includes('/turnarounds/')) continue;
      const claro = new TextDecoder().decode(await descifrar(clave, sobre, ruta));
      ids.push(...claro.trim().split('\n').map((l) => JSON.parse(l).id));
    }
    return ids;
  };

  it('si entra una fila a mitad de copia, la copia sale y no repite ninguna', async () => {
    const cubo = cuboFalso();
    const filas = { turnarounds: 900 };
    const { fn } = supabaseFalso(filas, {
      antesDe: (t, n) => { if (t === 'turnarounds' && n === 2) filas.turnarounds = 901; },
    });
    vi.stubGlobal('fetch', fn);

    await hacerCopia(entorno(cubo), 'diaria');
    const ids = await turnaroundsDe(cubo);
    expect(ids).toHaveLength(901);
    expect(new Set(ids).size).toBe(901);
  });

  it('se pide lo que va detrás de la última fila, nunca por posición', async () => {
    // Por posición, una fila nueva corre a las demás un sitio: una se copia
    // dos veces y otra ninguna, y la cuenta puede hasta cuadrar.
    const cubo = cuboFalso();
    const { fn, urls } = supabaseFalso({ turnarounds: 900 });
    vi.stubGlobal('fetch', fn);

    await hacerCopia(entorno(cubo), 'diaria');
    expect(urls().some((u) => u.includes('offset='))).toBe(false);
    expect(urls().filter((u) => u.includes('/turnarounds'))[1]).toContain('id=gt.turnarounds-399');
  });
});

describe('un corte pasajero no cuesta la copia de la noche', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const conCortes = (respuestas: (() => Response | never)[]) => {
    const { fn: buena } = supabaseFalso({ turnarounds: 3 });
    const fn = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/turnarounds')) {
        const corte = respuestas.shift();
        if (corte) return corte();
      }
      return buena(url, init);
    });
    vi.stubGlobal('fetch', fn);
    return fn;
  };

  it('un 503 y un corte de red se reintentan, y la copia sale entera', async () => {
    const cubo = cuboFalso();
    conCortes([
      () => new Response('ocupado', { status: 503 }),
      () => { throw new TypeError('se cortó la red'); },
    ]);
    const copia = hacerCopia(entorno(cubo), 'diaria');
    await vi.runAllTimersAsync();
    expect((await copia).tablas.find((t) => t.tabla === 'turnarounds')!.filas).toBe(3);
  });

  it('si no se recupera, falla diciendo por qué', async () => {
    const cubo = cuboFalso();
    conCortes(Array.from({ length: 9 }, () => () => new Response('caída', { status: 500 })));
    const copia = expect(hacerCopia(entorno(cubo), 'diaria')).rejects.toThrow(/turnarounds: 500 caída/);
    await vi.runAllTimersAsync();
    await copia;
  });

  it('un permiso denegado no se reintenta: va a contestar lo mismo', async () => {
    const cubo = cuboFalso();
    const fn = conCortes(Array.from({ length: 9 }, () => () => new Response('no', { status: 403 })));
    await expect(hacerCopia(entorno(cubo), 'diaria')).rejects.toThrow(/403/);
    expect(fn).toHaveBeenCalledTimes(1);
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
      new Request('https://copias.example/copias/diaria/2026-12-23T0100/turnarounds/0000.ndjson.enc'),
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
