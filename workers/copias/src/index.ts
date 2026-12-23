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
  AVISOS, FUERA, aNdjson, rutaDeCompleta, rutaDePagina, rutaDelManifiesto,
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
 * Una página de una tabla.
 *
 * `Prefer: count=none` a propósito: pedir el total en cada página obliga a
 * Postgres a contar la tabla entera una vez por página, y en `turnarounds`
 * eso es más caro que traer los datos.
 */
async function traerPagina(
  env: Entorno, tabla: Tabla, desde: number,
): Promise<unknown[]> {
  const url = `${env.SUPABASE_URL}/rest/v1/${tabla.nombre}`
    + `?select=*&order=${encodeURIComponent(tabla.clave)}`
    + `&limit=${tabla.porPagina}&offset=${desde}`;

  const r = await fetch(url, {
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE}`,
      Accept: 'application/json',
      Prefer: 'count=none',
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
  return filas;
}

/** Vuelca una tabla entera, página a página, cifrando cada una antes de subir. */
async function volcarTabla(
  env: Entorno, clave: CryptoKey, fecha: string, cadencia: Cadencia, tabla: Tabla,
): Promise<ResumenDeTabla> {
  let desde = 0;
  let pagina = 0;
  let filas = 0;
  let bytes = 0;

  for (;;) {
    const lote = await traerPagina(env, tabla, desde);
    if (lote.length === 0) break;

    const ruta = rutaDePagina(fecha, cadencia, tabla.nombre, pagina);
    const sobre = await cifrar(clave, new TextEncoder().encode(aNdjson(lote)), ruta);
    await env.COPIAS.put(ruta, sobre);

    filas += lote.length;
    bytes += sobre.length;
    pagina += 1;
    desde += tabla.porPagina;

    // Si vino menos de una página, era la última: una consulta de menos.
    if (lote.length < tabla.porPagina) break;
  }

  return { tabla: tabla.nombre, filas, paginas: pagina, bytes };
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
  const empezada = ahora.toISOString();
  const tablas: ResumenDeTabla[] = [];

  for (const tabla of tablasDe(cadencia)) {
    tablas.push(await volcarTabla(env, clave, fecha, cadencia, tabla));
  }

  const manifiesto: Manifiesto = {
    version: 1,
    fecha,
    cadencia,
    empezada,
    terminada: new Date().toISOString(),
    tablas,
    fuera: FUERA,
    avisos: AVISOS,
  };

  const rutaMan = rutaDelManifiesto(fecha, cadencia);
  await env.COPIAS.put(
    rutaMan,
    await cifrar(clave, new TextEncoder().encode(JSON.stringify(manifiesto, null, 2)), rutaMan),
  );

  // La última, siempre. Es lo que dice que lo de arriba está entero.
  await env.COPIAS.put(rutaDeCompleta(fecha, cadencia), new TextEncoder().encode(manifiesto.terminada));

  return manifiesto;
}

export default {
  async scheduled(evento: ScheduledController, env: Entorno, ctx: ExecutionContext) {
    const cadencia = cadenciaDe(evento.cron);
    /*
     * `waitUntil` para que el Worker no se dé por terminado con la copia a
     * medias. Y el fallo se registra y NO se traga: si nadie se entera de que
     * las copias llevan un mes fallando, no hay copias.
     */
    ctx.waitUntil(
      hacerCopia(env, cadencia)
        .then((m) => {
          const filas = m.tablas.reduce((s, t) => s + t.filas, 0);
          const mb = (m.tablas.reduce((s, t) => s + t.bytes, 0) / 1024 / 1024).toFixed(1);
          console.log(`[copias] ${cadencia} ${m.fecha}: ${filas} filas, ${mb} MB, ${m.tablas.length} tablas`);
        })
        .catch((e) => {
          console.error(`[copias] FALLÓ la copia ${cadencia}:`, e instanceof Error ? e.message : e);
          throw e;
        }),
    );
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
