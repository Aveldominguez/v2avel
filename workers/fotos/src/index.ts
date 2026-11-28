/**
 * Pasarela de fotos: sirve el cubo v2avel-fotos de Cloudflare R2.
 *
 * El cubo es privado y lo seguirá siendo. Nada sale de aquí sin que antes se
 * compruebe la sesión del agente, porque en una hoja de carga hay nombres de
 * tripulación, matrículas y pesos. El equivalente exacto de las URL firmadas
 * de Supabase, que es lo que la app ya sabe pedir.
 *
 * Puertas:
 *   POST /firmar   la app, con su sesión, pide un enlace temporal
 *   GET  /f/<ruta> la imagen, con ese enlace firmado
 *   PUT  /f/<ruta> subir (paso 3)
 *   POST /borrar   borrar (paso 4)
 *   GET  /salud    comprobar que está viva
 */
import { firmar, verificar, puedeTocar, rutaSegura, rutaDeLaUrl } from './firma';

export interface Env {
  FOTOS: R2Bucket;
  FIRMA_SECRETO: string;
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  ORIGENES: string;
}

const MAX_SEGUNDOS = 8 * 3600;   // un turno, igual que en Supabase
const MAX_SUBIDA = 25 * 1024 * 1024;

const cors = (req: Request, env: Env): Record<string, string> => {
  const origen = req.headers.get('origin') ?? '';
  const permitidos = (env.ORIGENES ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!permitidos.includes(origen)) return {};
  return {
    'access-control-allow-origin': origen,
    'access-control-allow-headers': 'authorization,content-type',
    'access-control-allow-methods': 'GET,PUT,POST,OPTIONS',
    'vary': 'origin',
  };
};

const json = (datos: unknown, estado: number, cab: Record<string, string>) =>
  new Response(JSON.stringify(datos), {
    status: estado,
    // Nunca se guardan: un enlace firmado caduca y un «no está» puede dejar
    // de serlo. Un 404 guardado una semana sería una foto rota una semana.
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...cab },
  });

/** Nadie espera eternamente a Supabase: antes un error claro que un cuelgue. */
const ESPERA_SUPABASE_MS = 8000;

interface Quien { uid: string; admin: boolean }

/**
 * Comprobaciones de sesión recientes.
 *
 * Abrir una escala con veinte fotos pedía veinte enlaces, y cada uno hacía
 * DOS viajes a Supabase para comprobar la misma sesión: cuarenta viajes para
 * saber cuarenta veces lo mismo. En rampa, con mala cobertura, eso es lo que
 * hacía que las miniaturas tardaran una eternidad en aparecer.
 *
 * Se recuerda un minuto. Es poco: si a alguien se le retira el acceso, en
 * sesenta segundos deja de valer. Y el cubo sigue sin abrirse a nadie sin
 * sesión, que es lo que de verdad protege.
 */
const vistos = new Map<string, { quien: Quien; caduca: number }>();
const RECUERDO_MS = 60_000;
const MAX_RECORDADOS = 500;

/** Quién llama. Se le pregunta a Supabase, que es quien manda sobre las sesiones. */
async function quienEs(req: Request, env: Env): Promise<Quien | null> {
  const auth = req.headers.get('authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return null;

  const ahora = Date.now();
  const recordado = vistos.get(auth);
  if (recordado && recordado.caduca > ahora) return recordado.quien;

  const u = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { authorization: auth, apikey: env.SUPABASE_ANON_KEY },
    signal: AbortSignal.timeout(ESPERA_SUPABASE_MS),
  }).catch(() => null);
  if (!u || !u.ok) return null;
  const usuario = await u.json<{ id?: string }>();
  if (!usuario?.id) return null;

  // Si esto falla, se da por NO administrador. Equivocarse hacia el lado que
  // deja ver de menos sólo rompe una foto; hacia el otro, las enseña todas.
  let admin = false;
  try {
    const r = await fetch(
      `${env.SUPABASE_URL}/rest/v1/user_roles?select=role&user_id=eq.${usuario.id}`,
      {
        headers: { authorization: auth, apikey: env.SUPABASE_ANON_KEY },
        signal: AbortSignal.timeout(ESPERA_SUPABASE_MS),
      },
    );
    if (r.ok) {
      const filas = await r.json<Array<{ role?: string }>>();
      admin = Array.isArray(filas) && filas.some((f) => f.role === 'admin');
    }
  } catch { /* no admin */ }

  const quien: Quien = { uid: usuario.id, admin };
  // La tabla no crece sin fin: un isolate puede vivir mucho rato.
  if (vistos.size >= MAX_RECORDADOS) vistos.clear();
  vistos.set(auth, { quien, caduca: ahora + RECUERDO_MS });
  return quien;
}


export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const cab = cors(req, env);

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cab });
    if (url.pathname === '/salud') {
      return json({ ok: true, firma: Boolean(env.FIRMA_SECRETO) }, 200, cab);
    }

    // Sin clave de firma no se puede ni firmar ni comprobar. Antes esto
    // reventaba con un error 1101 y la foto parecía rota por otra causa
    // cualquiera; así se dice lo que pasa y /salud lo canta.
    if (!env.FIRMA_SECRETO) {
      return json({ error: 'falta FIRMA_SECRETO en el Worker' }, 503, cab);
    }

    // ---- Pedir un enlace para una foto -----------------------------------
    if (url.pathname === '/firmar' && req.method === 'POST') {
      const quien = await quienEs(req, env);
      if (!quien) return json({ error: 'sin sesión' }, 401, cab);

      const cuerpo = await req.json<{ ruta?: string; segundos?: number }>().catch(() => null);
      const ruta = cuerpo?.ruta ?? '';
      if (!rutaSegura(ruta)) return json({ error: 'ruta no válida' }, 400, cab);
      if (!puedeTocar(ruta, quien.uid, quien.admin)) return json({ error: 'no es tuya' }, 403, cab);

      const segundos = Math.min(Math.max(Number(cuerpo?.segundos) || MAX_SEGUNDOS, 60), MAX_SEGUNDOS);
      const exp = Math.floor(Date.now() / 1000) + segundos;
      const sig = await firmar(ruta, exp, env.FIRMA_SECRETO);
      const enlace = `${url.origin}/f/${ruta.split('/').map(encodeURIComponent).join('/')}?exp=${exp}&sig=${sig}`;
      return json({ url: enlace, exp }, 200, cab);
    }

    // ---- Servir la foto ---------------------------------------------------
    if (url.pathname.startsWith('/f/') && (req.method === 'GET' || req.method === 'HEAD')) {
      const ruta = rutaDeLaUrl(url.pathname);
      if (ruta === null) {
        return new Response('dirección mal formada', {
          status: 400, headers: { ...cab, 'cache-control': 'no-store' },
        });
      }
      const exp = Number(url.searchParams.get('exp'));
      const sig = url.searchParams.get('sig') ?? '';
      if (!(await verificar(ruta, exp, sig, env.FIRMA_SECRETO))) {
        return new Response('enlace caducado o no válido', {
          status: 403, headers: { ...cab, 'cache-control': 'no-store' },
        });
      }
      const obj = await env.FOTOS.get(ruta);
      if (!obj) {
        return new Response('no está', { status: 404, headers: { ...cab, 'cache-control': 'no-store' } });
      }

      const cabeceras = new Headers(cab);
      obj.writeHttpMetadata(cabeceras);
      cabeceras.set('etag', obj.httpEtag);
      // Privada: la puede guardar el móvil del agente, nunca un intermediario.
      cabeceras.set('cache-control', 'private, max-age=604800');
      return new Response(req.method === 'HEAD' ? null : obj.body, { headers: cabeceras });
    }

    // ---- Listar lo que hay en el cubo (sólo administrador) ----------------
    if (url.pathname === '/lista' && req.method === 'GET') {
      const quien = await quienEs(req, env);
      if (!quien) return json({ error: 'sin sesión' }, 401, cab);
      // Listar enseña las rutas de TODOS los agentes, y una ruta lleva dentro
      // el número de escala y la fecha. Eso no es de cualquiera.
      if (!quien.admin) return json({ error: 'sólo administrador' }, 403, cab);

      const r = await env.FOTOS.list({
        prefix: url.searchParams.get('prefijo') ?? undefined,
        cursor: url.searchParams.get('cursor') ?? undefined,
        limit: Math.min(Math.max(Number(url.searchParams.get('cuantas')) || 500, 1), 1000),
      });
      return json({
        objetos: r.objects.map((o) => ({ ruta: o.key, bytes: o.size, subida: o.uploaded })),
        // Mientras venga cursor queda cubo por recorrer: R2 pagina siempre.
        cursor: r.truncated ? r.cursor : null,
      }, 200, cab);
    }

    // ---- Subir (paso 3) ---------------------------------------------------
    if (url.pathname.startsWith('/f/') && req.method === 'PUT') {
      const quien = await quienEs(req, env);
      if (!quien) return json({ error: 'sin sesión' }, 401, cab);
      const ruta = rutaDeLaUrl(url.pathname);
      if (ruta === null) return json({ error: 'dirección mal formada' }, 400, cab);
      if (!puedeTocar(ruta, quien.uid, quien.admin)) return json({ error: 'no es tuya' }, 403, cab);

      /*
       * El tamaño hay que DECLARARLO.
       *
       * Antes se leía `content-length` y, si no venía, se tomaba 0: o sea que
       * una subida sin declarar tamaño se saltaba el tope entero y podía
       * llenar el cubo. El navegador siempre lo manda cuando el cuerpo es un
       * fichero, así que exigirlo no rompe a nadie y cierra el agujero.
       */
      const cabLargo = req.headers.get('content-length');
      const largo = Number(cabLargo);
      if (!cabLargo || !Number.isFinite(largo) || largo <= 0) {
        return json({ error: 'falta el tamaño' }, 411, cab);
      }
      if (largo > MAX_SUBIDA) return json({ error: 'demasiado grande' }, 413, cab);

      await env.FOTOS.put(ruta, req.body, {
        httpMetadata: { contentType: req.headers.get('content-type') ?? 'application/octet-stream' },
      });
      return json({ ok: true, ruta }, 200, cab);
    }

    // ---- Borrar (paso 4) --------------------------------------------------
    if (url.pathname === '/borrar' && req.method === 'POST') {
      const quien = await quienEs(req, env);
      if (!quien) return json({ error: 'sin sesión' }, 401, cab);
      const cuerpo = await req.json<{ ruta?: string }>().catch(() => null);
      const ruta = cuerpo?.ruta ?? '';
      if (!rutaSegura(ruta)) return json({ error: 'ruta no válida' }, 400, cab);
      if (!puedeTocar(ruta, quien.uid, quien.admin)) return json({ error: 'no es tuya' }, 403, cab);

      await env.FOTOS.delete(ruta);
      return json({ ok: true }, 200, cab);
    }

    return new Response('no existe', { status: 404, headers: cab });
  },
};
