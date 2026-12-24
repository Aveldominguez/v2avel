/**
 * Copias de seguridad de v2avel, fuera de Supabase.
 *
 * Toda la operación vive hoy en un solo sitio. Las copias que hace Supabase
 * están DENTRO de Supabase, así que no protegen del caso del que hay que
 * protegerse: que el problema sea la propia cuenta. Una copia que vive en la
 * misma casa que el original no es una copia de seguridad.
 *
 * Esto saca los datos por la API de Supabase y los deja cifrados en un cubo
 * de R2, que es otro proveedor. Lo lanza el reloj de Cloudflare: diaria,
 * semanal y mensual (ver `wrangler.toml`).
 *
 * No tiene ninguna ruta HTTP salvo una comprobación de estado que no toca los
 * datos. Un Worker que escribe copias no necesita atender a nadie, y cada
 * ruta que no existe es una ruta que no se puede usar.
 */
import { claveDesdeBase64, cifrar } from './cifrado.ts';
import {
  AVISOS, FUERA, aNdjson, cuadra, filtroDespuesDe, rutaDeCompleta, rutaDePagina, rutaDelManifiesto, selloDe,
  tablasDe, taparColumnas, type Cadencia, type Manifiesto, type ResumenDeTabla, type Tabla,
} from './volcado.ts';

interface Entorno {
  COPIAS: R2Bucket;
  SUPABASE_URL: string;
  /** Secreto. Hace falta para leer TODAS las filas, saltándose las políticas
   *  de fila, que es justo lo que no puede hacer la app. */
  SUPABASE_SERVICE_ROLE: string;
  /** Secreto. 32 bytes en base64. Vive aquí y NO en el cubo: la llave no se
   *  deja puesta al lado de la puerta. */
  COPIAS_CLAVE: string;
  /**
   * Secreto, opcional. Quien lo sepa puede preguntar por `/estado`.
   *
   * Sin él, `/estado` NO contesta a nadie. Es a propósito: por defecto
   * cerrado. Aunque sólo devuelva fechas, decirle al mundo qué días hay
   * copias y cuáles salieron a medias es decirle qué día atacar.
   */
  ESTADO_SECRETO?: string;
}

/**
 * Qué cadencia toca según el reloj que haya disparado.
 *
 * Se leen los CAMPOS del cron, no se compara la cadena entera. La primera
 * versión hacía lo segundo y buscaba literalmente «0 2 * * 0». Cloudflare
 * rechazó ese reloj —en Workers el día de la semana va de 1 a 7 con 1 =
 * domingo, y el 0 no existe—, y al cambiarlo por «SUN» la comparación habría
 * dejado de encajar: la copia del domingo se habría archivado como diaria y
 * la semanal no habría existido jamás. Sin fallar, sin avisar, y con el aviso
 * de estado diciendo que todo va bien.
 *
 * Así da igual cómo se escriba el domingo (SUN, sun, 1) o a qué hora se
 * mueva: lo que define la cadencia es QUÉ campo está acotado.
 */
export function cadenciaDe(cron: string): Cadencia {
  const campos = cron.trim().split(/\s+/);
  const diaDelMes = campos[2] ?? '*';
  const diaDeLaSemana = campos[4] ?? '*';
  if (diaDelMes !== '*') return 'mensual';
  if (diaDeLaSemana !== '*') return 'semanal';
  return 'diaria';
}

const hoy = (ahora = new Date()): string => ahora.toISOString().slice(0, 10);

/** Lee el total de un `Content-Range`: «0-999/23817» → 23817. NaN si no viene. */
const totalDe = (r: Response): number => {
  const total = (r.headers.get('content-range') ?? '').split('/')[1];
  return total && /^\d+$/.test(total) ? Number(total) : Number.NaN;
};

/**
 * Una petición de lectura a Supabase. Si falla de forma pasajera se repite.
 *
 * A las dos de la mañana no hay nadie para volver a lanzar la copia, así que
 * un corte de un segundo no puede costar la copia de esa noche. Sólo se repite
 * lo que tiene sentido repetir: la red, el 429 y los 5xx. Un 403 o un 404 van
 * a contestar lo mismo las veces que haga falta, y ésos se dicen a la primera.
 */
async function pedir(
  env: Entorno, tabla: Tabla, consulta: string, contar: boolean,
): Promise<Response> {
  const url = `${env.SUPABASE_URL}/rest/v1/${tabla.nombre}?${consulta}`;
  let ultimo: Error = new Error(`${tabla.nombre}: sin respuesta`);

  for (let intento = 0; intento < ESPERAS.length + 1; intento++) {
    if (intento > 0) await new Promise((sigue) => setTimeout(sigue, ESPERAS[intento - 1]));
    let r: Response;
    try {
      r = await fetch(url, {
        headers: {
          apikey: env.SUPABASE_SERVICE_ROLE,
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE}`,
          Accept: 'application/json',
          Prefer: contar ? 'count=exact' : 'count=none',
        },
      });
    } catch (e) {
      ultimo = new Error(`${tabla.nombre}: ${e instanceof Error ? e.message : e}`);
      continue;
    }
    if (r.ok) return r;
    /*
     * El cuerpo del error se incluye porque dice cuál es: una tabla que ya no
     * existe, una columna de orden que cambió de nombre, una clave caducada.
     * Sin eso, en el registro sólo queda «500» y no se sabe por dónde empezar.
     */
    ultimo = new Error(`${tabla.nombre}: ${r.status} ${(await r.text()).slice(0, 300)}`);
    if (r.status !== 429 && r.status < 500) break;
  }
  throw ultimo;
}

/** Cuánto se espera antes de cada reintento, en milisegundos. */
const ESPERAS = [1_000, 4_000];

/** Las filas que siguen a `ultima`, y en la primera página cuántas hay. */
async function traerPagina(
  env: Entorno, tabla: Tabla, ultima: Record<string, unknown> | null,
): Promise<{ filas: Record<string, unknown>[]; total: number }> {
  const consulta = `select=*&order=${encodeURIComponent(tabla.clave)}&limit=${tabla.porPagina}`
    + (ultima ? `&${filtroDespuesDe(tabla.clave, ultima)}` : '');
  // El total se pide SÓLO en la primera: pedirlo siempre haría contar la tabla
  // una vez por página, que en las grandes cuesta más que traer los datos.
  const r = await pedir(env, tabla, consulta, ultima === null);
  const filas = await r.json();
  if (!Array.isArray(filas)) throw new Error(`${tabla.nombre}: la respuesta no es una lista`);
  return { filas, total: ultima === null ? totalDe(r) : Number.NaN };
}

/** Cuántas filas tiene ahora mismo una tabla. */
async function contar(env: Entorno, tabla: Tabla): Promise<number> {
  const columna = tabla.clave.split(',')[0];
  const r = await pedir(env, tabla, `select=${columna}&limit=1`, true);
  await r.text();
  return totalDe(r);
}

/** Vuelca una tabla entera, página a página, cifrando cada una antes de subir. */
async function volcarTabla(
  env: Entorno, clave: CryptoKey, sello: string, cadencia: Cadencia, tabla: Tabla,
): Promise<ResumenDeTabla> {
  let ultima: Record<string, unknown> | null = null;
  let pagina = 0;
  let filas = 0;
  let bytes = 0;
  let total = Number.NaN;

  for (;;) {
    const { filas: lote, total: cuantas } = await traerPagina(env, tabla, ultima);
    if (ultima === null) total = cuantas;
    /*
     * Se acaba cuando el servidor dice que detrás de la última no hay nada, y
     * no cuando llegan menos filas de las pedidas: PostgREST tiene su propio
     * tope por respuesta, y confundir ese tope con el final dejó
     * `flight_cpm_data` en 1.000 filas de 23.817 con la copia dada por buena.
     */
    if (lote.length === 0) break;

    const ruta = rutaDePagina(sello, cadencia, tabla.nombre, pagina);
    const sobre = await cifrar(clave, new TextEncoder().encode(aNdjson(taparColumnas(lote, tabla.tapar))), ruta);
    await env.COPIAS.put(ruta, sobre);

    filas += lote.length;
    bytes += sobre.length;
    pagina += 1;

    /*
     * La siguiente empieza DESPUÉS DE ESTA FILA, no «en la número 1.000».
     *
     * Contando posiciones, si alguien guarda una escala a mitad de copia todo
     * se corre un sitio: una fila sale dos veces y otra ninguna, y la cuenta
     * puede hasta cuadrar. Por la clave, lo que ya estaba al empezar y sigue
     * al acabar sale siempre, y sale una vez.
     */
    ultima = lote[lote.length - 1];

    // Una tabla que cabe entera se ahorra la consulta de «¿hay más?».
    if (pagina === 1 && Number.isFinite(total) && filas === total) break;
  }

  /*
   * Y la red de seguridad: lo copiado tiene que cuadrar con lo que la base de
   * datos dice que hay. Si no cuadra, la copia FALLA y no se escribe la marca
   * COMPLETA. Más vale quedarse sin copia esta noche y enterarse, que tener
   * treinta copias a medias dadas por buenas.
   *
   * Pero la app sigue viva mientras se copia, así que antes de fallar se
   * vuelve a contar: si el total se ha movido, es que alguien está
   * trabajando, y eso no es una copia rota.
   */
  if (Number.isFinite(total) && filas !== total) {
    const alAcabar = await contar(env, tabla);
    if (!cuadra(filas, total, alAcabar)) {
      throw new Error(
        `${tabla.nombre}: la base de datos dice ${total} filas y se han copiado ${filas}`
        + ` (al acabar había ${alAcabar})`,
      );
    }
  }

  return { tabla: tabla.nombre, filas, paginas: pagina, bytes, esperadas: Number.isFinite(total) ? total : null };
}

/**
 * Una copia entera.
 *
 * Si algo falla por el camino NO se escribe la marca `COMPLETA`, y por eso la
 * copia a medias se puede distinguir después de una buena. Se deja lo que haya
 * subido en vez de borrarlo: media copia sirve de algo el día malo, y además
 * el cubo puede estar bloqueado contra borrados, que es como debe estar.
 */
export async function hacerCopia(env: Entorno, cadencia: Cadencia, ahora = new Date()) {
  const clave = await claveDesdeBase64(env.COPIAS_CLAVE);
  const fecha = hoy(ahora);
  const sello = selloDe(ahora);
  const empezada = ahora.toISOString();
  const tablas: ResumenDeTabla[] = [];

  for (const tabla of tablasDe(cadencia)) {
    tablas.push(await volcarTabla(env, clave, sello, cadencia, tabla));
  }

  const manifiesto: Manifiesto = {
    version: 1,
    fecha,
    sello,
    cadencia,
    empezada,
    terminada: new Date().toISOString(),
    tablas,
    fuera: FUERA,
    avisos: AVISOS,
  };

  const rutaMan = rutaDelManifiesto(sello, cadencia);
  await env.COPIAS.put(
    rutaMan,
    await cifrar(clave, new TextEncoder().encode(JSON.stringify(manifiesto, null, 2)), rutaMan),
  );

  // La última, siempre. Es lo que dice que lo de arriba está entero.
  await env.COPIAS.put(rutaDeCompleta(sello, cadencia), new TextEncoder().encode(manifiesto.terminada));

  return manifiesto;
}

export default {
  async scheduled(evento: ScheduledController, env: Entorno) {
    const cadencia = cadenciaDe(evento.cron);
    /*
     * Se ESPERA la copia, y no va en `ctx.waitUntil()`.
     *
     * Con `waitUntil` la primera versión respondía al instante y Cloudflare
     * daba la invocación por terminada, así que cortaba la copia a media
     * subida: «waitUntil() tasks did not complete within the allowed time
     * after invocation end and have been cancelled». En un `scheduled` la
     * vida de la ejecución va atada a la promesa que se devuelve; `waitUntil`
     * es para seguir trabajando DESPUÉS de haber respondido, que es cosa de
     * un handler HTTP.
     *
     * Esto no se veía en las pruebas ni en el despliegue: sólo se nota
     * disparando una copia de verdad. Y lo único que habría dado la cara en
     * producción es que la marca COMPLETA no aparecía nunca.
     *
     * El fallo se registra y se vuelve a lanzar, para que Cloudflare apunte
     * la ejecución como fallida: si nadie se entera de que las copias llevan
     * un mes sin salir, no hay copias.
     */
    try {
      const m = await hacerCopia(env, cadencia);
      const filas = m.tablas.reduce((s, t) => s + t.filas, 0);
      const mb = (m.tablas.reduce((s, t) => s + t.bytes, 0) / 1024 / 1024).toFixed(1);
      console.log(`[copias] ${cadencia} ${m.fecha}: ${filas} filas, ${mb} MB, ${m.tablas.length} tablas`);
    } catch (e) {
      console.error(`[copias] FALLÓ la copia ${cadencia}:`, e instanceof Error ? e.message : e);
      throw e;
    }
  },

  /**
   * Lo único que contesta por HTTP: si la última copia está o no.
   *
   * No devuelve datos ni enlaces, sólo la fecha de la última marca
   * `COMPLETA`, para poder vigilar desde fuera que las copias siguen
   * saliendo. Unas copias que fallan en silencio son peor que ninguna,
   * porque se cuenta con ellas.
   */
  async fetch(peticion: Request, env: Entorno): Promise<Response> {
    const ruta = new URL(peticion.url).pathname;
    if (ruta !== '/estado') return new Response('no', { status: 404 });

    /*
     * Cerrado por defecto: sin secreto configurado, ni siquiera existe. Y la
     * comparación responde lo mismo falte el secreto o no coincida, para no
     * ir diciendo cuál de las dos cosas pasa.
     */
    const dado = peticion.headers.get('x-copias-clave') ?? '';
    if (!env.ESTADO_SECRETO || dado !== env.ESTADO_SECRETO) {
      return new Response('no', { status: 404 });
    }

    const salida: Record<string, string | null> = {};
    for (const cadencia of ['diaria', 'semanal', 'mensual'] as const) {
      const lista = await env.COPIAS.list({ prefix: `copias/${cadencia}/`, delimiter: '/' });
      const ultima = lista.delimitedPrefixes.sort().at(-1) ?? null;
      if (!ultima) { salida[cadencia] = null; continue; }
      const completa = await env.COPIAS.head(`${ultima}COMPLETA`);
      salida[cadencia] = completa ? ultima.split('/')[2] : `${ultima.split('/')[2]} (a medias)`;
    }
    return Response.json(salida, { headers: { 'cache-control': 'no-store' } });
  },
};
