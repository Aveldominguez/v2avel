/**
 * El diario de a bordo de la app.
 *
 * Nace de una jornada perdida. El 27/11/2026 la app se bloqueó una y otra vez
 * en rampa, y reconstruir qué había pasado costó una mañana entera de leer
 * código y mirar capturas — con partes que se quedaron en hipótesis. No había
 * NADA: ni un registro, ni una traza, ni la hora de los hechos.
 *
 * Esto apunta lo que va pasando en el móvil del agente: los errores que nadie
 * recoge, los cambios de conexión, los guardados que se quedan a medias. Se
 * guarda sólo en su móvil y viaja únicamente cuando él decide enviar un
 * reporte de fallo. No es telemetría: es la caja negra que se abre cuando hay
 * accidente.
 *
 * POR QUÉ localStorage Y NO IndexedDB: porque tiene que sobrevivir a una
 * caída. IndexedDB escribe de forma asíncrona y, si la pestaña revienta o se
 * recarga justo después del error, la anotación se pierde — que es
 * exactamente el caso que queremos capturar. Aquí se escribe en el acto. Por
 * eso también hay un tope pequeño: escribir en localStorage bloquea la
 * pantalla, y esto no puede convertirse en el problema que viene a resolver.
 */

const CLAVE = 'v2avel.diario';
const TOPE = 150;
/** Más de esto y una sola anotación larga se come el almacenamiento. */
const MAX_TEXTO = 500;

export type TipoAnotacion = 'error' | 'red' | 'guardado' | 'puerta' | 'aviso';

export interface Anotacion {
  /** Hora en formato ISO, que es la primera pregunta siempre. */
  t: string;
  tipo: TipoAnotacion;
  texto: string;
  /** Dónde estaba el agente: ruta de la app. */
  donde?: string;
}

/**
 * Tapa lo que no puede salir del móvil aunque se envíe el reporte.
 *
 * Un error de red puede traer la dirección entera de la petición, y ahí
 * dentro viaja a veces la sesión del agente. Un reporte de fallo lo acaba
 * leyendo el administrador: la llave de la sesión de otro no pinta nada ahí.
 */
const limpiar = (s: string): string =>
  s
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+/g, '«sesión»')
    .replace(/(apikey|authorization|access_token|refresh_token|sig)=[^&\s"']+/gi, '$1=«oculto»')
    .slice(0, MAX_TEXTO);

const leer = (): Anotacion[] => {
  try {
    const crudo = localStorage.getItem(CLAVE);
    const xs = crudo ? JSON.parse(crudo) : [];
    return Array.isArray(xs) ? xs : [];
  } catch {
    return [];
  }
};

/** Apunta algo en el diario. Nunca lanza: un fallo del diario no es un fallo. */
export function anotar(tipo: TipoAnotacion, texto: string): void {
  try {
    const entrada: Anotacion = {
      t: new Date().toISOString(),
      tipo,
      texto: limpiar(String(texto)),
      donde: typeof location === 'undefined' ? undefined : location.pathname,
    };
    const xs = leer();
    xs.push(entrada);
    // Se tiran las más viejas: con el avión en puerta importa lo de ahora.
    localStorage.setItem(CLAVE, JSON.stringify(xs.slice(-TOPE)));
  } catch {
    /* El diario jamás puede romper la app. */
  }
}

export const leerDiario = (): Anotacion[] => leer();

export const borrarDiario = (): void => {
  try { localStorage.removeItem(CLAVE); } catch { /* da igual */ }
};

/** El diario en texto plano, que es como se lee de verdad. */
export function diarioComoTexto(): string {
  const xs = leer();
  if (xs.length === 0) return '(sin anotaciones)';
  /*
   * En HORA LOCAL, no en UTC.
   *
   * Se guarda en ISO porque es inequívoco, pero leerlo así engaña: la app
   * enseña las horas en local y el agente las recuerda en local. Un diario
   * que dice 19:20 para algo que él vio a las 20:19 hace perder el tiempo
   * justo cuando se está buscando qué pasó y a qué hora.
   */
  const local = (iso: string): string => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const dia = d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' });
    const hora = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    return `${dia} ${hora}`;
  };

  return xs
    .map((a) => `${local(a.t)} [${a.tipo}]${a.donde ? ` ${a.donde}` : ''} — ${a.texto}`)
    .join('\n');
}

/**
 * Engancha el diario a los fallos que nadie recoge.
 *
 * `window.onerror` y las promesas rechazadas sin `catch` son justo los que
 * dejan la app medio rota sin decir nada. Y `console.error` recoge lo que la
 * propia app ya avisa por consola, que en un móvil no lee nadie.
 *
 * Devuelve la función para soltarlo todo.
 */
export function engancharDiario(): () => void {
  if (typeof window === 'undefined') return () => undefined;

  const alFallar = (e: ErrorEvent) => {
    anotar('error', `${e.message} (${e.filename ?? '?'}:${e.lineno ?? 0})`);
  };
  const alRechazar = (e: PromiseRejectionEvent) => {
    const r = e.reason;
    anotar('error', `promesa sin recoger: ${r instanceof Error ? r.message : String(r)}`);
  };

  window.addEventListener('error', alFallar);
  window.addEventListener('unhandledrejection', alRechazar);

  const original = console.error;
  console.error = (...args: unknown[]) => {
    try {
      anotar('error', args.map((a) => (a instanceof Error ? a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
    } catch { /* ignore */ }
    original.apply(console, args as []);
  };

  anotar('aviso', 'app arrancada');

  return () => {
    window.removeEventListener('error', alFallar);
    window.removeEventListener('unhandledrejection', alRechazar);
    console.error = original;
  };
}
