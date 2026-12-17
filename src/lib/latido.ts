import { anotar } from '@/lib/diario';
import { latirAparte, leerPulsoAparte } from '@/lib/pulsoAparte';

/**
 * El pulso de la app.
 *
 * Un vigilante de congelaciones sólo puede avisar CUANDO EL BLOQUEO TERMINA:
 * mide el retraso de un reloj que debía sonar. Si el bloqueo no termina —si
 * la única salida es cerrar la app— ese reloj no vuelve a sonar jamás y no
 * queda constancia de nada.
 *
 * Eso es exactamente lo que pasó el 04/12/2026: la red entraba y salía cada
 * pocos minutos y el diario lo apuntaba todo… y de pronto 55 minutos sin una
 * sola línea, seguidos de un arranque. La app no estuvo tranquila: estuvo
 * muerta, y no pudo ni apuntarlo.
 *
 * Esto lo resuelve al revés: en vez de medir el bloqueo cuando acaba, deja
 * constancia de que seguía viva. Cada pocos segundos escribe la hora y si la
 * pantalla estaba delante del agente. Al arrancar se mira ese último latido:
 * si la app estaba EN PANTALLA y de repente dejó de latir, eso es una
 * congelación, y queda apuntada con la hora exacta en que murió y cuánto
 * tardó en volver.
 *
 * El matiz de «en pantalla» es lo que lo hace fiable: con la app en segundo
 * plano el móvil para los relojes a propósito y el pulso se detiene sin que
 * pase nada malo. Eso no cuenta.
 */

const CLAVE = 'v2avel.latido';
const CADA_MS = 5000;

/** Por debajo de esto es el móvil haciendo sus cosas, no una muerte. */
const MUERTE_MINIMA_MS = 45_000;

/**
 * Por encima de esto, el hueco ya no habla de la congelación: habla de que
 * nadie abrió la app. Una jornada no dura más de esto.
 */
const TANTO_QUE_NO_DICE_NADA_MS = 4 * 60 * 60_000;

/** Un hueco de tiempo en palabras que se entiendan de un vistazo. */
export const contarTiempo = (ms: number): string => {
  const seg = Math.round(ms / 1000);
  if (seg < 90) return `${seg} s`;
  const min = Math.round(seg / 60);
  if (min < 90) return `${min} min`;
  const horas = Math.floor(min / 60);
  const resto = min % 60;
  if (horas < 24) return resto ? `${horas} h y ${resto} min` : `${horas} h`;
  const dias = Math.floor(horas / 24);
  const horasResto = horas % 24;
  const d = dias === 1 ? '1 día' : `${dias} días`;
  return horasResto ? `${d} y ${horasResto} h` : d;
};

interface Latido {
  t: number;
  visible: boolean;
  /** Dónde estaba el agente. Para saber si siempre muere en el mismo sitio. */
  ruta?: string;
  /** Memoria usada en MB, y el techo del navegador. Sólo en Android. */
  memoria?: number;
  techo?: number;
}

/**
 * Cuánta memoria lleva gastada la pestaña, en MB, cuando el navegador lo
 * cuenta (Chrome y Android sí; iOS no lo publica). Si al morir va pegada al
 * techo, el bloqueo es consumo y no un bucle.
 */
const memoriaAhora = (): Pick<Latido, 'memoria' | 'techo'> => {
  const m = (performance as unknown as {
    memory?: { usedJSHeapSize?: number; jsHeapSizeLimit?: number };
  }).memory;
  if (!m?.usedJSHeapSize) return {};
  const mb = (n?: number) => (typeof n === 'number' ? Math.round(n / 1048576) : undefined);
  return { memoria: mb(m.usedJSHeapSize), techo: mb(m.jsHeapSizeLimit) };
};

/**
 * El pulso del hilo aparte del día anterior hay que leerlo ANTES de arrancar
 * el de hoy, porque el worker nuevo escribe en la misma llave en cuanto nace
 * y borraría la prueba. Esto hace esperar al arranque del worker hasta que la
 * lectura ha terminado.
 */
let lecturaHecha: Promise<unknown> = Promise.resolve();

const leer = (): Latido | null => {
  try {
    const crudo = localStorage.getItem(CLAVE);
    if (!crudo) return null;
    const l = JSON.parse(crudo);
    return typeof l?.t === 'number' ? l : null;
  } catch {
    return null;
  }
};

/**
 * Mira cómo acabó la sesión anterior y lo deja dicho si acabó mal.
 *
 * Se llama UNA vez al arrancar, antes de empezar a latir.
 */
export function revisarLatidoAnterior(): void {
  /*
   * CALLARSE NO ES UNA RESPUESTA.
   *
   * Esta función tenía tres salidas mudas: sin dato, hueco corto, o pantalla
   * apagada. El 16/12/2026 hubo una congelación real —el agente no podía
   * tocar nada y tuvo que cerrar la app— y aquí no se escribió NADA. El
   * silencio daba igual para dos explicaciones opuestas: que el hilo
   * principal siguiera vivo (y entonces el problema es la interfaz tapada,
   * no un atasco) o que el móvil llevara un paquete sin detector.
   *
   * Ahora cada salida deja dicho POR QUÉ. Una línea al arrancar cuesta nada
   * y convierte el silencio en prueba.
   */
  const ultimo = leer();
  if (!ultimo) {
    anotar('aviso', 'al arrancar: no había latido anterior (primera vez, diario borrado o paquete sin detector)');
    return;
  }

  const parado = Date.now() - ultimo.t;
  if (parado < MUERTE_MINIMA_MS) {
    /*
     * Esta es la línea que habría resuelto el 16/12 en el acto: el hilo
     * principal llegó vivo hasta el final, así que si la pantalla no
     * respondía NO fue un atasco del hilo, sino algo tapando los toques.
     */
    anotar(
      'aviso',
      `al arrancar: el hilo principal seguía vivo hasta hace ${contarTiempo(parado)}`
        + ' — si la pantalla no respondía, NO fue un atasco del hilo',
    );
    return;
  }
  if (!ultimo.visible) {
    anotar('aviso', `al arrancar: la sesión anterior llevaba ${contarTiempo(parado)} en segundo plano (normal)`);
    return;
  }

  const hora = new Date(ultimo.t).toLocaleTimeString('es-ES', {
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const donde = ultimo.ruta ? ` en ${ultimo.ruta}` : '';
  const gasto = ultimo.memoria
    ? `, con ${ultimo.memoria} MB de memoria gastados${ultimo.techo ? ` de ${ultimo.techo} MB` : ''}`
    : '';
  /*
   * Lo que mide `parado` no es cuánto estuvo colgada: es cuánto tardó el
   * agente en volver a abrirla. Si tarda tres días, decir «no volvió hasta
   * 4803 min después» —que es lo que salió en el diario del 12/12/2026— no
   * informa de nada y encima hace pasar por congelación lo que puede ser
   * simplemente la app cerrada en segundo plano.
   *
   * Así que por encima de unas horas se dice lo que de verdad se sabe, que es
   * que no se volvió a abrir, y se avisa de que la duración no dice nada.
   */
  anotar(
    'bloqueo',
    parado > TANTO_QUE_NO_DICE_NADA_MS
      ? `la app murió a las ${hora}${donde} CON LA PANTALLA DELANTE${gasto}, y no se volvió a abrir hasta ${contarTiempo(parado)} después, así que no se sabe cuánto estuvo colgada`
      : `la app dejó de responder a las ${hora}${donde} CON LA PANTALLA DELANTE${gasto}, y no volvió hasta ${contarTiempo(parado)} después`,
  );

  // Y ahora el veredicto, que hay que ir a buscar al otro hilo.
  lecturaHecha = veredicto(ultimo.t);
}

/**
 * Compara los dos pulsos y dice de qué murió.
 *
 * Si el hilo aparte siguió latiendo después de que el principal se callara,
 * la página estaba viva y era el hilo principal el que no podía con ella:
 * fallo nuestro, hay que buscar qué lo atasca. Si los dos se callaron a la
 * vez, el proceso entero murió: es el móvil matando la pestaña, y la cura es
 * gastar menos.
 */
async function veredicto(muerteDelPrincipal: number): Promise<void> {
  const aparte = await leerPulsoAparte();
  if (aparte === null) return;                       // sin dato, mejor callarse
  const sobrevivio = aparte - muerteDelPrincipal;
  if (sobrevivio > 20_000) {
    anotar(
      'bloqueo',
      `el otro hilo siguió vivo ${Math.round(sobrevivio / 1000)} s más: la página NO murió, se atascó el hilo principal`,
    );
  } else if (sobrevivio > -20_000) {
    anotar(
      'bloqueo',
      'los dos hilos murieron a la vez: el móvil mató la pestaña entera (memoria), no fue un atasco',
    );
  }
}

/** Empieza a latir. Devuelve la función para parar. */
export function latir(): () => void {
  if (typeof window === 'undefined') return () => undefined;

  const pulso = () => {
    try {
      const visible = typeof document === 'undefined' || document.visibilityState === 'visible';
      const ruta = typeof location === 'undefined' ? undefined : location.pathname;
      localStorage.setItem(
        CLAVE,
        JSON.stringify({ t: Date.now(), visible, ruta, ...memoriaAhora() } satisfies Latido),
      );
    } catch {
      /* Sin almacenamiento no hay pulso, y no pasa nada. */
    }
  };

  pulso();
  const reloj = setInterval(pulso, CADA_MS);
  let pararAparte = () => undefined as void;
  void lecturaHecha.then(() => { pararAparte = latirAparte(); });
  // Al salir ordenadamente se marca como NO visible, para no confundir un
  // cierre normal con una muerte.
  const alIrse = () => {
    try {
      localStorage.setItem(CLAVE, JSON.stringify({ t: Date.now(), visible: false } satisfies Latido));
    } catch { /* ignore */ }
  };
  window.addEventListener('pagehide', alIrse);
  // Y lo mismo al bloquear la pantalla o irse a otra app: el móvil congela
  // los relojes de golpe, así que si esperásemos al siguiente latido (5 s) el
  // último podría quedar marcado como «en pantalla» y contaríamos una
  // congelación que nunca existió. Se marca en el acto.
  const alEsconderse = () => { if (document.visibilityState === 'hidden') alIrse(); };
  document.addEventListener('visibilitychange', alEsconderse);

  return () => {
    clearInterval(reloj);
    pararAparte();
    window.removeEventListener('pagehide', alIrse);
    document.removeEventListener('visibilitychange', alEsconderse);
  };
}
