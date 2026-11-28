/**
 * Por dónde sale la app a buscar sus datos.
 *
 * Hay dos caminos al mismo sitio:
 *
 *   NORMAL       → Supabase y la pasarela de fotos, directos, por Cloudflare.
 *   ALTERNATIVA  → un servidor propio en Alemania que reenvía a los mismos
 *                  destinos, escuchando en el puerto 8443.
 *
 * El camino alternativo existe porque algunas operadoras españolas —O2 y
 * Movistar— bloquean rangos enteros de IP de Cloudflare por las sentencias
 * del fútbol. Y como Supabase también vive detrás de Cloudflare, con ese
 * bloqueo la app se queda sin datos y sin fotos a la vez, en plena rampa.
 *
 * LA NORMAL ES LA BUENA, Y ES LA DE POR DEFECTO.
 *
 * Esto se aprendió por las malas. Al principio, a quien tenía el permiso se
 * le mandaba SIEMPRE por el servidor propio, y eso fue un error: el camino
 * directo es la red global de Cloudflare —cientos de centros de datos, el más
 * cercano a milisegundos, rutas redundantes— y el alternativo es UNA máquina,
 * en Alemania, con un proceso y un puerto no estándar que muchas redes
 * filtran. Medido: ocho veces más lento incluso con todo sano. Se estaba
 * pagando ese precio las 24 horas para resolver un problema que sólo ocurre
 * durante los partidos.
 *
 * Así que el permiso del administrador ya no dice «vete por ahí», dice
 * «PUEDES ir por ahí si el camino bueno falla». El cambio lo decide la app
 * sola, cuando hay motivo, y vuelve al bueno en cuanto se recupera.
 */

/** El permiso que concede el administrador: ¿se le deja usar la alternativa? */
const CLAVE_PERMISO = 'v2avel.puerta.permiso';

/** Por cuál se está entrando ahora mismo. */
const CLAVE_EN_USO = 'v2avel.puerta';

export type Puerta = 'normal' | 'alternativa';

/**
 * El servidor propio. Va escrito aquí y no en una variable de compilación
 * por el mismo motivo que la pasarela de fotos: no es un secreto, es una
 * dirección pública, y una errata en un panel de configuración compilaría la
 * app con la puerta rota sin que nadie se entere hasta necesitarla.
 */
export const PUERTA_ALTERNATIVA = {
  supabase: 'https://api.devavel.com:8443',
  fotos: 'https://fotos2.devavel.com:8443',
} as const;

/**
 * La clave con la que se guarda la sesión del agente.
 *
 * La librería de Supabase la deduce del nombre del servidor
 * (`sb-<primera-parte>-auth-token`). Si no la fijáramos, al cambiar de puerta
 * cambiaría la clave, la app no encontraría la sesión guardada y echaría al
 * agente justo cuando está intentando conectar con el avión en puerta.
 *
 * El valor es exactamente el que la librería venía calculando sola, así que
 * las sesiones que ya están guardadas en los móviles siguen valiendo y nadie
 * tiene que volver a entrar al actualizar.
 */
export const CLAVE_DE_SESION = 'sb-imkvoywmakzwcjvrlrfx-auth-token';

const leer = (clave: string): string | null => {
  try { return localStorage.getItem(clave); } catch { return null; }
};

const escribir = (clave: string, valor: string): boolean => {
  try { localStorage.setItem(clave, valor); return true; } catch { return false; }
};

/**
 * Arrastre de la versión anterior.
 *
 * Antes sólo existía `v2avel.puerta`, y valer «alternativa» significaba las
 * dos cosas a la vez: que tenía permiso y que estaba entrando por ahí. Ahora
 * son cosas distintas. A quien lo tuviera puesto se le conserva el permiso y
 * se le devuelve al camino bueno, que es donde debió estar siempre.
 */
const migrar = (): void => {
  if (leer(CLAVE_PERMISO) !== null) return; // Ya migrado.
  const viejo = leer(CLAVE_EN_USO);
  escribir(CLAVE_PERMISO, viejo === 'alternativa' ? 'si' : 'no');
  escribir(CLAVE_EN_USO, 'normal');
};

/** ¿Tiene el agente permiso para usar la puerta alternativa? */
export const hayPermiso = (): boolean => {
  migrar();
  return leer(CLAVE_PERMISO) === 'si';
};

/** Por dónde se está entrando ahora. */
export const puertaEnUso = (): Puerta => {
  migrar();
  return leer(CLAVE_EN_USO) === 'alternativa' ? 'alternativa' : 'normal';
};

export const usandoAlternativa = (): boolean => puertaEnUso() === 'alternativa';

/**
 * Apunta el permiso que acaba de decir el servidor.
 *
 * Devuelve `true` si hay que recargar. Conceder el permiso NO obliga a
 * recargar —no cambia por dónde se está entrando, sólo abre la posibilidad—,
 * pero retirarlo a quien está usando la alternativa sí: hay que devolverlo al
 * camino normal inmediatamente.
 */
export const recordarPermiso = (concedido: boolean): boolean => {
  migrar();
  escribir(CLAVE_PERMISO, concedido ? 'si' : 'no');
  if (!concedido && usandoAlternativa()) {
    escribir(CLAVE_EN_USO, 'normal');
    return true;
  }
  return false;
};

/**
 * Cambia de camino. Devuelve `true` si de verdad ha cambiado algo, que es
 * cuando hay que recargar: la conexión con Supabase se monta una sola vez al
 * arrancar y sin volver a empezar no surte efecto.
 *
 * Nunca se pasa a la alternativa sin permiso.
 */
export const usarPuerta = (p: Puerta): boolean => {
  migrar();
  const destino: Puerta = p === 'alternativa' && !hayPermiso() ? 'normal' : p;
  if (puertaEnUso() === destino) return false;
  return escribir(CLAVE_EN_USO, destino);
};

/** La dirección de Supabase según la puerta en uso. */
export const urlDeSupabase = (): string =>
  usandoAlternativa()
    ? PUERTA_ALTERNATIVA.supabase
    : String(import.meta.env.VITE_SUPABASE_URL ?? '');

/** La dirección de la pasarela de fotos según la puerta en uso. */
export const urlDeFotos = (normal: string): string =>
  usandoAlternativa() ? PUERTA_ALTERNATIVA.fotos : normal;
