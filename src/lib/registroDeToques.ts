/**
 * El registrador de toques.
 *
 * Después de descartar una por una las explicaciones —no es un atasco del hilo
 * (el pulso late durante toda la congelación), no es la página apagada por un
 * diálogo huérfano (el desbloqueador no ha saltado NI UNA VEZ en 319
 * anotaciones), no es el buscador de personal (5 ms por tecla con 10.000
 * empleados)—, lo único que queda por mirar es lo más básico y lo que nadie
 * había mirado: si los toques llegan.
 *
 * Esto no arregla nada. Contesta una pregunta, y según la respuesta el arreglo
 * es uno u otro:
 *
 *  - Si llegan toques y no pasa nada, el problema es nuestro: algo los recibe
 *    y no actúa, o aterrizan en el elemento equivocado.
 *  - Si no llega ni uno mientras la pantalla está delante, no es la app: es el
 *    navegador del sistema que ha dejado de entregarlos.
 *
 * Y de paso mide lo tercero: si el sitio donde el navegador dice que has
 * tocado NO es el que está pintado en esas coordenadas, la caja visible y la
 * maquetación se han desalineado. En iPhone instalado en la pantalla de inicio
 * eso pasa con el teclado y con un pellizco, y el index.html pide dos cosas
 * que iOS ignora (`user-scalable=no` y `interactive-widget=resizes-content`).
 */
import { anotar } from '@/lib/diario';

export interface Toque {
  t: number;
  x: number;
  y: number;
  /** El dedo se movió: fue un desplazamiento, no un intento de pulsar. */
  movido?: boolean;
}

/** Cuánto se puede mover un dedo sin que deje de ser un intento de pulsar. */
export const ARRASTRE_MINIMO_PX = 12;

/** Cuántos toques seguidos sin respuesta cuentan como pantalla muerta. */
export const TOQUES_MINIMOS = 4;
/** En cuánto tiempo tienen que caer para que cuente. */
export const VENTANA_MS = 6000;

/** Los toques que caen dentro de la ventana que acaba en `ahora`. */
export const toquesRecientes = (toques: Toque[], ahora: number): Toque[] =>
  toques.filter((x) => ahora - x.t <= VENTANA_MS);

/** Los toques que de verdad intentaban pulsar algo. */
export const intentosDePulsar = (toques: Toque[]): Toque[] =>
  toques.filter((x) => !x.movido);

/**
 * ¿Está la pantalla muerta?
 *
 * Insistir es la señal: nadie toca cuatro veces en seis segundos una pantalla
 * que responde. Y `click` es la prueba de que algo reaccionó — el navegador lo
 * lanza después del toque si el toque llegó a algún sitio.
 *
 * Los desplazamientos no cuentan. El primer día con el registrador en la calle
 * salieron 21 anotaciones y 19 eran eso: cuatro arrastres seguidos por la
 * lista de bodegas o por las fotos no lanzan ningún `click`, y se contaban
 * como pantalla muerta. Con el ruido dentro, las dos anotaciones que sí eran
 * el fallo quedaban enterradas.
 */
export function pantallaMuerta(
  toques: Toque[],
  ultimoClick: number,
  ahora: number,
): boolean {
  const recientes = intentosDePulsar(toquesRecientes(toques, ahora));
  if (recientes.length < TOQUES_MINIMOS) return false;
  // Si ha habido un click desde el primero de esos toques, la pantalla responde.
  return ultimoClick < recientes[0].t;
}

/**
 * ¿Insiste en el mismo sitio?
 *
 * Tocar cuatro veces repartido por la pantalla puede ser trabajo normal muy
 * rápido. Cuatro veces en el mismo botón es alguien peleándose con él.
 */
export const mismoSitio = (toques: Toque[], radio = 40): boolean => {
  if (toques.length < 2) return false;
  const [p] = toques;
  return toques.every((q) => Math.abs(q.x - p.x) <= radio && Math.abs(q.y - p.y) <= radio);
};

/**
 * ¿Coincide lo que el navegador dice que has tocado con lo que hay pintado en
 * esas coordenadas? Si no, el toque aterriza en otro sitio del que ves.
 */
export function hayDesajuste(destino: Element | null, enElPunto: Element | null): boolean {
  if (!destino || !enElPunto) return false;
  if (destino === enElPunto) return false;
  // Que uno contenga al otro es normal: se toca el texto de dentro del botón.
  return !destino.contains(enElPunto) && !enElPunto.contains(destino);
}

/** Cómo describir un elemento en una línea de diario, sin datos de nadie. */
export function describir(el: Element | null): string {
  if (!el) return 'nada';
  const etiqueta = el.tagName.toLowerCase();
  const papel = el.getAttribute('role');
  const aria = el.getAttribute('aria-label');
  const id = el.id;
  const clase = typeof el.className === 'string'
    ? el.className.split(/\s+/).filter(Boolean).slice(0, 2).join('.')
    : '';
  return [etiqueta, papel && `role=${papel}`, id && `#${id}`, clase && `.${clase}`, aria && `«${aria.slice(0, 30)}»`]
    .filter(Boolean).join(' ');
}

interface Ventana {
  alto: number;
  altoVisible: number;
  desplazadaArriba: number;
  escala: number;
}

export const leerVentana = (w: Window): Ventana => ({
  alto: w.innerHeight,
  altoVisible: Math.round(w.visualViewport?.height ?? w.innerHeight),
  desplazadaArriba: Math.round(w.visualViewport?.offsetTop ?? 0),
  escala: Number((w.visualViewport?.scale ?? 1).toFixed(2)),
});

/**
 * La ventana visible sólo es "rara" si está ampliada o corrida. Que sea más
 * baja que la maquetación es lo normal con el teclado abierto.
 */
export function describirVentana(v: Ventana): string {
  const rarezas = [
    v.escala !== 1 && `ampliada x${v.escala}`,
    v.desplazadaArriba !== 0 && `corrida ${v.desplazadaArriba}px hacia abajo`,
  ].filter(Boolean);
  const medidas = `ventana ${v.altoVisible}px de ${v.alto}px`;
  return rarezas.length ? `${medidas}, ${rarezas.join(' y ')}` : medidas;
}

/**
 * Qué hay pintado en ese punto.
 *
 * Va envuelto porque este oyente es pasivo y en captura: corre en CADA toque
 * de la jornada, antes que nadie. Si lanzara aquí, el apaño para diagnosticar
 * congelaciones sería peor que la congelación.
 */
const queHayEn = (x: number, y: number): Element | null => {
  try {
    return document.elementFromPoint?.(x, y) ?? null;
  } catch {
    return null;
  }
};

/**
 * Arranca el registro. Devuelve la función para pararlo.
 *
 * Los dos oyentes van en captura y en pasivo: así se ven los toques aunque
 * alguien los pare después, y no se puede estorbar al desplazamiento.
 */
export function vigilarToques(ventanaGlobal: Window = window): () => void {
  if (typeof document === 'undefined') return () => undefined;

  let toques: Toque[] = [];
  let ultimoClick = 0;
  /** Cuándo empezó el episodio en curso, o 0 si la pantalla responde. */
  let muertaDesde = 0;

  const alTocar = (ev: Event) => {
    const e = ev as TouchEvent;
    const p = e.touches?.[0] ?? e.changedTouches?.[0];
    if (!p) return;
    const ahora = Date.now();
    toques = [...toquesRecientes(toques, ahora), { t: ahora, x: p.clientX, y: p.clientY }];

    if (muertaDesde || !pantallaMuerta(toques, ultimoClick, ahora)) return;

    const intentos = intentosDePulsar(toquesRecientes(toques, ahora));
    muertaDesde = intentos[0].t;
    const enElPunto = queHayEn(p.clientX, p.clientY);
    const destino = e.target instanceof Element ? e.target : null;
    const trozos = [
      `${intentos.length} toques en ${Math.round((ahora - intentos[0].t) / 1000)} s sin que la pantalla reaccione`,
      mismoSitio(intentos) ? 'insistiendo en el mismo sitio' : 'por distintos sitios',
      `debajo del dedo: ${describir(enElPunto)}`,
      hayDesajuste(destino, enElPunto)
        ? `DESAJUSTE: el toque fue a ${describir(destino)}, que NO es lo pintado ahí`
        : null,
      describirVentana(leerVentana(ventanaGlobal)),
    ].filter(Boolean);
    anotar('bloqueo', `los toques SÍ llegan pero no hacen nada — ${trozos.join('; ')}`);
  };

  /**
   * El dedo se movió. El toque en curso era un desplazamiento, no un intento
   * de pulsar: deja de contar para la pantalla muerta.
   */
  const alMover = (ev: Event) => {
    const e = ev as TouchEvent;
    const p = e.touches?.[0] ?? e.changedTouches?.[0];
    if (!p || !toques.length) return;
    const ultimo = toques[toques.length - 1];
    if (ultimo.movido) return;
    const lejos =
      Math.abs(p.clientX - ultimo.x) > ARRASTRE_MINIMO_PX ||
      Math.abs(p.clientY - ultimo.y) > ARRASTRE_MINIMO_PX;
    if (lejos) ultimo.movido = true;
  };

  const alPulsar = () => {
    ultimoClick = Date.now();
    if (muertaDesde) {
      anotar('aviso', `la pantalla volvió a responder tras ${Math.round((ultimoClick - muertaDesde) / 1000)} s muerta`);
      muertaDesde = 0;
    }
    toques = [];
  };

  const opciones = { capture: true, passive: true } as const;
  document.addEventListener('touchstart', alTocar, opciones);
  document.addEventListener('touchmove', alMover, opciones);
  document.addEventListener('click', alPulsar, opciones);

  return () => {
    document.removeEventListener('touchstart', alTocar, opciones);
    document.removeEventListener('touchmove', alMover, opciones);
    document.removeEventListener('click', alPulsar, opciones);
  };
}
