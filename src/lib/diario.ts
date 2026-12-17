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

import { APP_VERSION } from '@/config/version';

const CLAVE = 'v2avel.diario';
/** Marca de hasta dónde llegó el último reporte enviado. */
const CLAVE_ENVIADO = 'v2avel.diario.enviado';

/** El último número de orden repartido. Se siembra de lo que ya hay guardado. */
let contador: number | null = null;
const siguienteNumero = (xs: Anotacion[]): number => {
  if (contador === null) contador = xs.reduce((m, a) => Math.max(m, a.n ?? 0), 0);
  contador += 1;
  return contador;
};
const TOPE = 400;
/** Más de esto y una sola anotación larga se come el almacenamiento. */
const MAX_TEXTO = 500;

export type TipoAnotacion = 'error' | 'red' | 'guardado' | 'puerta' | 'aviso' | 'bloqueo';

export interface Anotacion {
  /** Hora en formato ISO, que es la primera pregunta siempre. */
  t: string;
  tipo: TipoAnotacion;
  texto: string;
  /** Dónde estaba el agente: ruta de la app. */
  donde?: string;
  /**
   * Número de orden, siempre creciente.
   *
   * Marcar «hasta aquí ya enviado» por la hora no vale: el 16/12 hubo cinco
   * anotaciones en el mismo segundo, y dos en el mismo milisegundo se pisan.
   * Con un número no hay empate posible.
   */
  n?: number;
  /**
   * Qué versión de la app escribió esta línea.
   *
   * Nace del 16/12/2026. Hubo una congelación real —el agente no podía ni
   * tocar la pantalla— y el detector no escribió nada. Quedaban dos
   * explicaciones incompatibles: que el hilo siguiera vivo (y entonces no
   * era un atasco) o que el móvil llevara un paquete viejo sin detector. No
   * se pudo distinguir, porque el diario no decía de qué versión salía cada
   * línea. Una tarde entera de deducción por un dato de seis caracteres.
   */
  v?: string;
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

/*
 * El diario se escribe DIFERIDO, no en cada anotación.
 *
 * Escribir en el almacenamiento del móvil bloquea la pantalla, y las
 * anotaciones no llegan de una en una: cuando la red falla, los errores
 * vienen en ráfagas de decenas seguidas. Una escritura por cada una
 * convertiría al diario en lo que viene a diagnosticar.
 *
 * Se acumulan en memoria y se vuelcan como mucho una vez por segundo, y
 * siempre al salir de la app o al mandarla a segundo plano, que es cuando de
 * verdad se puede perder algo.
 */
let enMemoria: Anotacion[] | null = null;
let relojVolcado: ReturnType<typeof setTimeout> | null = null;
let ultimoVolcado = 0;

const volcar = (): void => {
  if (relojVolcado) { clearTimeout(relojVolcado); relojVolcado = null; }
  if (!enMemoria) return;
  ultimoVolcado = Date.now();
  try {
    localStorage.setItem(CLAVE, JSON.stringify(enMemoria.slice(-TOPE)));
  } catch {
    /* Almacenamiento lleno o bloqueado: se sigue sin diario. */
  }
};

/** Apunta algo en el diario. Nunca lanza: un fallo del diario no es un fallo. */
export function anotar(tipo: TipoAnotacion, texto: string): void {
  try {
    if (enMemoria === null) enMemoria = leer();
    enMemoria.push({
      t: new Date().toISOString(),
      tipo,
      texto: limpiar(String(texto)),
      donde: typeof location === 'undefined' ? undefined : location.pathname,
      v: APP_VERSION,
      n: siguienteNumero(enMemoria),
    });
    // Se tiran las más viejas: con el avión en puerta importa lo de ahora.
    if (enMemoria.length > TOPE * 2) enMemoria = enMemoria.slice(-TOPE);

    /*
     * LOS ERRORES SE VUELCAN EN EL ACTO.
     *
     * El volcado diferido evita que una ráfaga de errores bloquee la
     * pantalla, pero dejó el diario ciego ante lo único que de verdad
     * importa: si el hilo de la app se para y no vuelve, el temporizador no
     * llega a dispararse nunca y lo último —justo lo que explica el
     * bloqueo— se pierde al cerrar la app. Pasó el 04/12/2026: 55 minutos
     * sin una sola línea y luego un reinicio.
     *
     * Así que un error se escribe ya, pero como mucho cinco veces por
     * segundo: suficiente para no perder el último antes de morir, y poco
     * para que una ráfaga no se note.
     */
    const urgente = tipo === 'error' || tipo === 'bloqueo';
    if (urgente && Date.now() - ultimoVolcado > 200) {
      volcar();
      return;
    }
    if (!relojVolcado) relojVolcado = setTimeout(volcar, 1000);
  } catch {
    /* El diario jamás puede romper la app. */
  }
}

/** Vuelca ya lo que haya pendiente. Para antes de leerlo o enviarlo. */
export const volcarDiario = (): void => volcar();

export const leerDiario = (): Anotacion[] => {
  volcar();
  return leer();
};

export const borrarDiario = (): void => {
  enMemoria = null;
  contador = null;
  if (relojVolcado) { clearTimeout(relojVolcado); relojVolcado = null; }
  try { localStorage.removeItem(CLAVE); } catch { /* da igual */ }
};

/** El diario en texto plano, que es como se lee de verdad. */
export function diarioComoTexto(): string {
  volcar();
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
    // A mano y no con `toLocaleDateString`: según el móvil, ese devuelve
    // «3/12» o «03/12», y un diario que se lee en columnas tiene que salir
    // siempre igual de ancho.
    const dd = (n: number) => String(n).padStart(2, '0');
    return `${dd(d.getDate())}/${dd(d.getMonth() + 1)} `
      + `${dd(d.getHours())}:${dd(d.getMinutes())}:${dd(d.getSeconds())}`;
  };

  /*
   * La versión se escribe sólo CUANDO CAMBIA.
   *
   * Ponerla en las cuatrocientas líneas no se lee; ponerla en ninguna fue el
   * error del 16/12. Así marca justo el punto donde el móvil cambió de
   * paquete, que es la pregunta que de verdad se hace uno al leer esto.
   */
  const SIN_MIRAR = Symbol('aún no se ha visto ninguna');
  let ultimaVersion: string | undefined | symbol = SIN_MIRAR;
  const lineas: string[] = [];
  for (const a of xs) {
    if (a.v !== ultimaVersion) {
      lineas.push(a.v ? `--- v${a.v} ---` : '--- versión sin registrar (paquete anterior al 17/12) ---');
      ultimaVersion = a.v;
    }
    lineas.push(`${local(a.t)} [${a.tipo}]${a.donde ? ` ${a.donde}` : ''} — ${a.texto}`);
  }
  return lineas.join('\n');
}

/**
 * Qué trae de nuevo el diario desde el último reporte.
 *
 * Sin esto el contador miente: el diario no se poda, así que la congelación
 * del 09/12 viajaba en todos los envíos y cada reporte parecía traer una
 * congelación nueva. Dos reportes del 16/12 decían «1 congelación» y era la
 * misma de una semana antes.
 */
export interface ResumenDiario {
  total: number;
  nuevas: number;
  bloqueos: number;
  errores: number;
  /** Los de siempre, para no perder de vista que están ahí. */
  bloqueosViejos: number;
}

export function resumirDiario(): ResumenDiario {
  const xs = leerDiario();
  let desde = 0;
  try { desde = Number(localStorage.getItem(CLAVE_ENVIADO) ?? 0) || 0; } catch { /* da igual */ }
  const esNueva = (a: Anotacion) => (a.n ?? 0) > desde;
  const nuevas = xs.filter(esNueva);
  return {
    total: xs.length,
    nuevas: nuevas.length,
    bloqueos: nuevas.filter((a) => a.tipo === 'bloqueo').length,
    errores: nuevas.filter((a) => a.tipo === 'error').length,
    bloqueosViejos: xs.filter((a) => a.tipo === 'bloqueo' && !esNueva(a)).length,
  };
}

/** Marca hasta aquí como ya enviado. Se llama cuando el reporte sale bien. */
export function marcarDiarioEnviado(): void {
  try {
    const xs = leerDiario();
    const tope = xs.reduce((m, a) => Math.max(m, a.n ?? 0), 0);
    localStorage.setItem(CLAVE_ENVIADO, String(tope));
  } catch { /* el diario jamás rompe la app */ }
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
/**
 * El vigilante de congelaciones.
 *
 * Nace de una conversación con el usuario el 30/11/2026. Se le pidió que
 * generara un informe justo cuando la app se le congelaba — o sea, con el
 * avión en puerta, el reloj corriendo y las manos ocupadas. Su respuesta fue
 * la correcta: si para diagnosticar un fallo tiene que parar de trabajar,
 * acabará apuntando las horas en papel.
 *
 * Así que lo apunta la app. Un reloj que debe sonar cada segundo; si suena
 * muy tarde es que el hilo de la pantalla estuvo bloqueado todo ese rato, y
 * eso es exactamente lo que el agente ve como «no responde ningún botón».
 * Queda escrito con su hora y su duración, y viaja en el siguiente reporte
 * sin que nadie tenga que hacer nada en el momento malo.
 *
 * OJO con los falsos positivos: con la app en segundo plano el móvil
 * ralentiza o para los relojes a propósito, y eso NO es una congelación. Por
 * eso sólo cuenta si la pantalla estuvo visible todo el intervalo.
 */
const LATIDO_MS = 1000;
/** Por debajo de esto es el móvil haciendo sus cosas, no un bloqueo. */
const BLOQUEO_MINIMO_MS = 3000;

function vigilarCongelaciones(): () => void {
  let ultimo = Date.now();
  let visibleTodoElRato = true;

  const alCambiarVisibilidad = () => {
    // Cualquier paso por segundo plano invalida la medición en curso.
    if (document.visibilityState !== 'visible') visibleTodoElRato = false;
  };
  document.addEventListener('visibilitychange', alCambiarVisibilidad);

  const reloj = setInterval(() => {
    const ahora = Date.now();
    const retraso = ahora - ultimo - LATIDO_MS;
    const sigueVisible = typeof document === 'undefined' || document.visibilityState === 'visible';

    if (retraso > BLOQUEO_MINIMO_MS && visibleTodoElRato && sigueVisible) {
      anotar('bloqueo', `la pantalla no respondió durante ${(retraso / 1000).toFixed(1)} s`);
      // Se vuelca en el acto: una congelación larga suele acabar en cierre
      // forzado de la app, y entonces lo que esté sólo en memoria se pierde.
      volcar();
    }

    ultimo = ahora;
    visibleTodoElRato = sigueVisible;
  }, LATIDO_MS);

  return () => {
    clearInterval(reloj);
    document.removeEventListener('visibilitychange', alCambiarVisibilidad);
  };
}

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

  // Al salir o mandar la app a segundo plano se vuelca lo pendiente: es el
  // único momento en que de verdad se puede perder lo apuntado.
  const alIrse = () => volcar();
  window.addEventListener('pagehide', alIrse);
  document.addEventListener('visibilitychange', alIrse);

  const dejarDeVigilar = vigilarCongelaciones();

  anotar('aviso', 'app arrancada');

  return () => {
    window.removeEventListener('error', alFallar);
    window.removeEventListener('unhandledrejection', alRechazar);
    window.removeEventListener('pagehide', alIrse);
    document.removeEventListener('visibilitychange', alIrse);
    dejarDeVigilar();
    console.error = original;
  };
}
