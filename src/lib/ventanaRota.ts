/**
 * La ventana rota.
 *
 * 18/12/2026, 15:41:50. El registrador de toques apuntó por primera vez algo
 * que no se parecía a ninguna otra anotación del diario:
 *
 *   los toques SÍ llegan pero no hacen nada — 4 toques en 4 s sin que la
 *   pantalla reaccione; debajo del dedo: NADA; ventana -62px de -62px
 *
 * De 417 anotaciones, sólo dos tenían una ventana de alto negativo, y las dos
 * son de ese minuto: la del formulario y la de /rampa 22 s después. A los 41 s
 * el usuario cerró la app a mano, y el pulso dejó dicho al volver que «el hilo
 * principal seguía vivo hasta hace 2 s»: no fue un atasco del hilo.
 *
 * Qué significa un alto negativo. `innerHeight` lo da el navegador, no
 * nosotros (la app no lo usa para maquetar en ningún sitio: se comprobó). Con
 * la ventana a -62px no hay superficie donde aterrizar: `elementFromPoint`
 * devuelve null — de ahí el «debajo del dedo: nada» — y el toque no llega a
 * ningún elemento, así que no sale ni un `click`. Lo que se ve en pantalla es
 * el último fotograma pintado, intacto. Por eso la app parece perfecta y no
 * responde a nada: no está colgada, está sin ventana.
 *
 * Esto no lo provoca la app y no se puede reproducir en el escritorio. Lo
 * único que se puede hacer es darse cuenta y empujar a WebKit a rehacer la
 * ventana, que es lo que hace de todas formas cuando llega un cambio de
 * tamaño de verdad.
 *
 * Un alto de cero o menos es imposible en una ventana sana, así que aquí no
 * hay falsos positivos que puedan estorbar a nadie trabajando.
 */
import { anotar } from '@/lib/diario';

export interface Medidas {
  alto: number;
  altoVisible: number;
  ancho: number;
}

/** Cada cuánto se mira. Barato: tres lecturas de números. */
export const CADA_MS = 1000;
/** No se insiste más seguido que esto, por si el apaño no sirve de nada. */
export const ESPERA_ENTRE_INTENTOS_MS = 10_000;

export const medir = (w: Window): Medidas => ({
  alto: w.innerHeight,
  altoVisible: Math.round(w.visualViewport?.height ?? w.innerHeight),
  ancho: w.innerWidth,
});

/**
 * ¿Es una ventana imposible?
 *
 * Cero o menos. Con el teclado abierto la ventana se encoge, y eso es normal;
 * lo que no existe en una ventana sana es que no quede nada.
 */
export const ventanaImposible = (m: Medidas): boolean =>
  m.alto <= 0 || m.altoVisible <= 0 || m.ancho <= 0;

/** Cómo contarlo en el diario, en una línea. */
export const describir = (m: Medidas): string =>
  `${m.ancho}x${m.alto}px (visible ${m.altoVisible}px)`;

/**
 * El empujón. Cuatro cosas, de la más suave a la menos:
 *
 *  1. Soltar el campo que tuviera el foco, que es lo que retira el teclado.
 *  2. Subir del todo, por si la ventana quedó corrida fuera del documento.
 *  3. Tocar la etiqueta `viewport` y devolverla: es lo que obliga a WebKit a
 *     recalcular la ventana desde cero.
 *  4. Pedir una maquetación de verdad leyendo `offsetHeight`.
 *
 * Todo va envuelto: esto corre justo cuando algo ya ha ido mal, y una
 * excepción aquí dejaría la app sin su única salida.
 */
export function empujarLaVentana(w: Window = window): void {
  const d = w.document;
  try {
    const foco = d.activeElement;
    if (foco instanceof HTMLElement && foco !== d.body) foco.blur();
  } catch { /* sin foco que soltar */ }

  try { w.scrollTo(0, 0); } catch { /* sin desplazamiento */ }

  try {
    const meta = d.querySelector('meta[name="viewport"]');
    if (meta) {
      const original = meta.getAttribute('content') ?? '';
      meta.setAttribute('content', `${original}, minimum-scale=1.0`);
      // Volver en el siguiente fotograma: los dos cambios cuentan, y la
      // etiqueta se queda como estaba en index.html.
      w.requestAnimationFrame(() => {
        try { meta.setAttribute('content', original); } catch { /* ya no está */ }
      });
    }
  } catch { /* sin etiqueta viewport */ }

  try { void d.documentElement.offsetHeight; } catch { /* sin documento */ }
}

/**
 * Arranca la vigilancia. Devuelve la función para pararla.
 */
export function vigilarVentanaRota(w: Window = window): () => void {
  if (typeof document === 'undefined') return () => undefined;

  /** Cuándo empezó el episodio en curso, o 0 si la ventana está sana. */
  let rotaDesde = 0;
  let ultimoIntento = 0;
  let intentos = 0;

  const mirar = () => {
    const m = medir(w);

    if (!ventanaImposible(m)) {
      if (rotaDesde) {
        const seg = Math.round((Date.now() - rotaDesde) / 1000);
        anotar(
          'aviso',
          `la ventana volvió a medir ${describir(m)} tras ${seg} s rota` +
            (intentos ? ` y ${intentos} empujón(es)` : ' sola, sin empujarla'),
        );
        rotaDesde = 0;
        intentos = 0;
      }
      return;
    }

    const ahora = Date.now();
    if (!rotaDesde) {
      rotaDesde = ahora;
      anotar(
        'bloqueo',
        `la ventana se quedó en ${describir(m)} — imposible: no hay superficie ` +
          'donde aterrice un toque, la pantalla se ve pero no responde. Empujando.',
      );
    }
    if (ahora - ultimoIntento < ESPERA_ENTRE_INTENTOS_MS) return;
    ultimoIntento = ahora;
    intentos += 1;
    empujarLaVentana(w);
  };

  const t = w.setInterval(mirar, CADA_MS);
  // Y en los momentos en que la ventana cambia de verdad, sin esperar al reloj.
  const vv = w.visualViewport;
  w.addEventListener('resize', mirar);
  w.addEventListener('pageshow', mirar);
  vv?.addEventListener('resize', mirar);
  document.addEventListener('visibilitychange', mirar);

  return () => {
    w.clearInterval(t);
    w.removeEventListener('resize', mirar);
    w.removeEventListener('pageshow', mirar);
    vv?.removeEventListener('resize', mirar);
    document.removeEventListener('visibilitychange', mirar);
  };
}
