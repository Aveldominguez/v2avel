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
  AVISOS, FUERA, aNdjson, rutaDeCompleta, rutaDePagina, rutaDelManifiesto, selloDe,
  tablasDe, type Cadencia, type Manifiesto, type ResumenDeTabla, type Tabla,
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

/**
 * Una página de una tabla, y en la primera cuántas filas hay en total.
 *
 * El total se pide SÓLO en la primera página, con `count=exact`, y viene en
 * la cabecera `Content-Range` de la misma respuesta: no cuesta una consulta
 * aparte. Sirve para comprobar al final que se ha copiado la tabla ENTERA.
 * Pedirlo en cada página haría contar la tabla una vez por página, que en las
 * grandes es más caro que traer los datos.
 */
async function traerPagina(
  env: Entorno, tabla: Tabla, desde: number, pedirTotal: boolean,
): Promise<{ filas: unknown[]; total: number }> {
  const url = `${env.SUPABASE_URL}/rest/v1/${tabla.nombre}`
    + `?select=*&order=${encodeURIComponent(tabla.clave)}`
    + `&limit=${tabla.porPagina}&offset=${desde}`;

  const r = await fetch(url, {
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE}`,
      Accept: 'application/json',
      Prefer: pedirTotal ? 'count=exact' : 'count=none',
    },
  });
  if (!r.ok) {
    /*
     * El cuerpo del error se incluye porque dice cuál es: una tabla que ya no
     * existe, una columna de orden que cambió de nombre, una clave caducada.
     * Sin eso, en el registro sólo queda «500» y no se sabe por dónde empezar.
     */
    throw new Error(`${tabla.nombre}: ${r.status} ${(await r.text()).slice(0, 300)}`);
  }
  const filas = await r.json();
  if (!Array.isArray(filas)) throw new Error(`${tabla.nombre}: la respuesta no es una lista`);

  // «0-999/23817» → 23817. Si no viene, queda NaN y no se comprueba nada.
  const rango = r.headers.get('content-range') ?? '';
  const total = pedirTotal ? Number(rango.split('/')[1]) : Number.NaN;
  return { filas, total };
}

/** Vuelca una tabla entera, página a página, cifrando cada una antes de subir. */
async function volcarTabla(
  env: Entorno, clave: CryptoKey, sello: string, cadencia: Cadencia, tabla: Tabla,
): Promise<ResumenDeTabla> {
  let desde = 0;
  let pagina = 0;
  let filas = 0;
  let bytes = 0;
  let total = Number.NaN;

  for (;;) {
    const { filas: lote, total: cuantas } = await traerPagina(env, tabla, desde, pagina === 0);
    if (pagina === 0) total = cuantas;
    if (lote.length === 0) break;

    const ruta = rutaDePagina(sello, cadencia, tabla.nombre, pagina);
    const sobre = await cifrar(clave, new TextEncoder().encode(aNdjson(lote)), ruta);
    await env.COPIAS.put(ruta, sobre);

    filas += lote.length;
    bytes += sobre.length;
    pagina += 1;
    /*
     * Se avanza por las filas QUE HAN VENIDO, no por el tamaño de página que
     * se pidió.
     *
     * La primera versión hacía lo segundo y, peor, daba la tabla por
     * terminada cuando llegaban menos filas de las pedidas. Pero el servidor
     * tiene su propio tope por respuesta: pedir 5.000 y recibir menos NO
     * significa que se haya acabado, significa que te ha dado lo que ha
     * querido. Resultado: `flight_cpm_data`, con 23.817 filas, se quedó en las
     * 1.000 primeras y la copia se marcó COMPLETA igualmente. Una copia
     * incompleta dada por buena es peor que no tener copia, porque se cuenta
     * con ella.
     */
    desde += lote.length;

    if (Number.isFinite(total) && filas >= total) break;
  }

  /*
   * Y la red de seguridad: lo copiado tiene que cuadrar con lo que dijo la
   * base de datos que había. Si no cuadra, la copia FALLA y no se escribe la
   * marca COMPLETA. Más vale quedarse sin copia esta noche y enterarse, que
   * tener treinta copias a medias dadas por buenas.
   */
  if (Number.isFinite(total) && filas !== total) {
    throw new Error(
      `${tabla.nombre}: la base de datos dice ${total} filas y se han copiado ${filas}`,
    );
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
