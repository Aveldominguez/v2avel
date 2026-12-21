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
 * 20/12/2026, 09:14:41. Este vigilante cazó el segundo caso, y el número que
 * trajo cierra el diagnóstico:
 *
 *   la ventana se quedó en 440x-33554432px (visible -33554432px)
 *
 * -33.554.432 es exactamente -2^25, el valor mínimo que sabe representar la
 * unidad de maquetación de WebKit (entero de 32 bits con 6 bits de decimales:
 * satura en ±2^25). O sea: no es «un alto raro», es el motor de maquetación
 * desbordado y clavado en su tope por abajo. El -62 de anteayer era la versión
 * suave del mismo fallo; éste es el mismo fallo saturado.
 *
 * Y la lección cara: NO salió la línea de recuperación. El vigilante empujó la
 * ventana cada 10 s durante los ~13 min que el usuario tardó en darse cuenta y
 * cerrar la app a mano, y la ventana no volvió ni una sola vez. El empujón
 * suave (soltar foco, subir, tocar la etiqueta viewport) no saca a WebKit de
 * una unidad de maquetación saturada.
 *
 * De ahí los tres escalones de ahora:
 *
 *  1. El empujón suave de siempre.
 *  2. Rehacer el árbol de pintado: esconder `#root` y devolverlo. Eso tira la
 *     maquetación entera y la reconstruye desde cero, que es lo único que
 *     limpia una unidad saturada. El estado de React no se toca: es CSS.
 *  3. Al minuto roto, recargar. Se rompe aquí la regla de «nunca recargar
 *     dentro de una escala», y a conciencia: con la ventana imposible no se
 *     puede teclear nada, así que no hay nada nuevo que perder, y el remedio
 *     del usuario —cerrar la app a mano— es un reinicio más duro que éste.
 *     Lo que estaba escrito ya está en el almacén y en el servidor.
 *
 * Un alto de cero o menos es imposible en una ventana SANA Y A LA VISTA. La
 * coletilla importa, y la aprendimos tarde.
 *
 * 21/12/2026, 17:14:48. Tercer caso, y el primero que no era un caso:
 *
 *   la ventana se quedó en 440x-33554432px (visible -33554432px)
 *
 * Mismo número saturado que el 20/12, y sin embargo el usuario no notó
 * absolutamente nada en toda la escala. El diario lo demuestra por sí solo:
 *
 *  - NO salió ninguna línea de seguimiento. Desde la v4.935 esto apunta «la
 *    ventana sigue rota tras N s» cada 30 s y recarga al minuto. No hay ni
 *    una, ni recarga: el vigilante midió una vez y se le pararon los relojes.
 *  - Lo siguiente que dijo el diario fue «la sesión anterior llevaba 17 min en
 *    segundo plano», y esa frase sale Únicamente cuando el último latido
 *    registró la página OCULTA.
 *  - El 20/12, que sí fue de verdad, el arranque siguiente dijo en cambio «el
 *    hilo principal seguía vivo hasta hace 2 s»: la otra rama, la de la app
 *    visible que el usuario cierra a mano.
 *
 * O sea: iOS devolvió una ventana saturada JUSTO al suspender la app. No hay
 * nada roto en una página que nadie está mirando, y medirla no informa de
 * nada: el motor de maquetación de una pestaña dormida puede decir
 * cualquier cosa.
 *
 * De ahí `sePuedeMedir`. Con la app oculta no se mide, no se apunta, no se
 * empuja y sobre todo no se recarga —recargar a espaldas del usuario mientras
 * tiene el móvil en el bolsillo sería lo peor de todo—. Y si la app se va a
 * segundo plano con un episodio abierto, el episodio se descarta en vez de
 * arrastrar el reloj: si no, al volver diría «rota 17 min» una ventana que
 * lleva sana desde el primer fotograma.
 *
 * Lo que se pierde: un bloqueo real que empiece y se quede dormido deja de
 * contarse. No importa. Para estorbar hay que estar mirando.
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
/** A partir del segundo intento se rehace el árbol, no sólo se empuja. */
export const INTENTO_DEL_ARBOL = 2;
/** Un minuto rota es que no vuelve sola: se recarga. */
export const RECARGA_TRAS_MS = 60_000;
/** Mientras siga rota, dejar rastro de vez en cuando. */
export const AVISAR_CADA_MS = 30_000;
/** No se recarga dos veces seguidas por lo mismo. */
export const DESCANSO_DE_RECARGA_MS = 10 * 60_000;
/** Dónde queda apuntada la última recarga automática. */
export const CLAVE_RECARGA = 'v2avel.ventana.recargada';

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

/**
 * ¿Se puede uno fiar ahora mismo de lo que mida la ventana?
 *
 * Con la página oculta, no. WebKit congela la maquetación de una pestaña
 * dormida y puede devolver cero o su tope saturado sin que haya nada roto,
 * que es exactamente lo que pasó el 21/12 a las 17:14:48. Y aunque de verdad
 * estuviera rota, con la app en segundo plano no hay nadie a quien estorbe.
 */
export const sePuedeMedir = (d: Pick<Document, 'visibilityState'>): boolean =>
  d.visibilityState !== 'hidden';

/** Cómo contarlo en el diario, en una línea. */
export const describir = (m: Medidas): string =>
  `${m.ancho}x${m.alto}px (visible ${m.altoVisible}px)`;

/**
 * ¿Toca recargar ya?
 *
 * Pura, para poder probarla: lleva rota el tiempo suficiente y no venimos de
 * una recarga reciente por lo mismo.
 */
export const tocaRecargar = (
  rotaDesde: number,
  ahora: number,
  ultimaRecarga: number | null,
): boolean => {
  if (!rotaDesde || ahora - rotaDesde < RECARGA_TRAS_MS) return false;
  if (ultimaRecarga && ahora - ultimaRecarga < DESCANSO_DE_RECARGA_MS) return false;
  return true;
};

/** Cuándo fue la última recarga automática, o null si no hay ninguna. */
export function ultimaRecarga(): number | null {
  try {
    const crudo = localStorage.getItem(CLAVE_RECARGA);
    if (!crudo) return null;
    const n = Number(crudo);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function apuntarRecarga(cuando: number): void {
  try { localStorage.setItem(CLAVE_RECARGA, String(cuando)); } catch { /* almacén lleno */ }
}

/**
 * Rehacer el árbol de pintado.
 *
 * Esconder el contenedor de la app y devolverlo obliga a WebKit a tirar la
 * maquetación y reconstruirla. Es lo único que saca a una unidad de
 * maquetación saturada de su tope. No toca el estado de React: sólo CSS, y se
 * devuelve en el mismo turno si se puede, y si no en el siguiente fotograma.
 */
export function rehacerElArbol(w: Window = window): void {
  const d = w.document;
  let raiz: HTMLElement | null = null;
  try {
    raiz = d.getElementById('root');
  } catch { /* sin documento */ }
  if (!raiz) return;

  const estilo = raiz.style.display;
  try {
    raiz.style.display = 'none';
    void raiz.offsetHeight;
  } catch { /* nada que hacer */ }
  try {
    raiz.style.display = estilo;
    void raiz.offsetHeight;
  } catch {
    // Si algo falló al devolverlo, que no se quede la app invisible.
    w.requestAnimationFrame(() => {
      try { raiz!.style.display = estilo; } catch { /* ya no está */ }
    });
  }
}

/**
 * El empujón. De lo más suave a lo menos:
 *
 *  1. Soltar el campo que tuviera el foco, que es lo que retira el teclado.
 *  2. Subir del todo, por si la ventana quedó corrida fuera del documento.
 *  3. Tocar la etiqueta `viewport` y devolverla: es lo que obliga a WebKit a
 *     recalcular la ventana desde cero.
 *  4. Pedir una maquetación de verdad leyendo `offsetHeight`.
 *  5. Del segundo intento en adelante, rehacer el árbol entero.
 *
 * Todo va envuelto: esto corre justo cuando algo ya ha ido mal, y una
 * excepción aquí dejaría la app sin su única salida.
 */
export function empujarLaVentana(w: Window = window, intento = 1): void {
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

  if (intento >= INTENTO_DEL_ARBOL) rehacerElArbol(w);
}

/**
 * Arranca la vigilancia. Devuelve la función para pararla.
 */
export function vigilarVentanaRota(w: Window = window): () => void {
  if (typeof document === 'undefined') return () => undefined;

  // Si venimos de una recarga automática, que quede dicho en el diario: sin
  // esta línea, al leer el informe la recarga parece un arranque cualquiera.
  const anterior = ultimaRecarga();
  if (anterior && Date.now() - anterior < 2 * 60_000) {
    anotar(
      'aviso',
      'esta sesión viene de una recarga automática: la ventana se había ' +
        'quedado imposible y no volvía',
    );
  }

  /** Cuándo empezó el episodio en curso, o 0 si la ventana está sana. */
  let rotaDesde = 0;
  let ultimoIntento = 0;
  let ultimoAviso = 0;
  let intentos = 0;

  const mirar = () => {
    // Lo primero: si la app no está a la vista, no hay medida de la que fiarse
    // ni nadie a quien estorbar. Un episodio abierto se descarta aquí, porque
    // arrastrar su reloj a través del segundo plano convierte minutos de
    // bolsillo en minutos «rota».
    if (!sePuedeMedir(w.document)) {
      if (rotaDesde) {
        const seg = Math.round((Date.now() - rotaDesde) / 1000);
        anotar(
          'aviso',
          `la ventana llevaba ${seg} s imposible, pero la app pasó a segundo ` +
            'plano: no cuenta como bloqueo',
        );
        rotaDesde = 0;
        intentos = 0;
        ultimoAviso = 0;
        ultimoIntento = 0;
      }
      return;
    }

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
        ultimoAviso = 0;
      }
      return;
    }

    const ahora = Date.now();
    if (!rotaDesde) {
      rotaDesde = ahora;
      ultimoAviso = ahora;
      anotar(
        'bloqueo',
        `la ventana se quedó en ${describir(m)} — imposible: no hay superficie ` +
          'donde aterrice un toque, la pantalla se ve pero no responde. Empujando.',
      );
    } else if (ahora - ultimoAviso >= AVISAR_CADA_MS) {
      // El 20/12 el diario se calló durante 13 min y no supimos si el empujón
      // hacía algo. Ahora se cuenta.
      ultimoAviso = ahora;
      const seg = Math.round((ahora - rotaDesde) / 1000);
      anotar(
        'bloqueo',
        `la ventana sigue rota tras ${seg} s y ${intentos} empujón(es): ` +
          `${describir(m)}`,
      );
    }

    if (tocaRecargar(rotaDesde, ahora, ultimaRecarga())) {
      const seg = Math.round((ahora - rotaDesde) / 1000);
      anotar(
        'bloqueo',
        `la ventana lleva ${seg} s rota y ${intentos} empujón(es) sin volver: ` +
          'se recarga la app. Lo escrito ya está guardado.',
      );
      apuntarRecarga(ahora);
      try { w.location.reload(); } catch { /* sin location */ }
      return;
    }

    if (ahora - ultimoIntento < ESPERA_ENTRE_INTENTOS_MS) return;
    ultimoIntento = ahora;
    intentos += 1;
    empujarLaVentana(w, intentos);
  };

  const t = w.setInterval(mirar, CADA_MS);
  // Y en los momentos en que la ventana cambia de verdad, sin esperar al reloj.
  const vv = w.visualViewport;
  const d = w.document;
  w.addEventListener('resize', mirar);
  w.addEventListener('pageshow', mirar);
  vv?.addEventListener('resize', mirar);
  d.addEventListener('visibilitychange', mirar);

  return () => {
    w.clearInterval(t);
    w.removeEventListener('resize', mirar);
    w.removeEventListener('pageshow', mirar);
    vv?.removeEventListener('resize', mirar);
    d.removeEventListener('visibilitychange', mirar);
  };
}
