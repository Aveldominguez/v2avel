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
 * De ahí los tres escalones que se pusieron (el 3 ya no está, ver el 25/12):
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
 *
 * 25/12/2026, 19:34:01, W46671. EL REMEDIO ERA PEOR QUE LA ENFERMEDAD.
 *
 * La ventana se rompió al pasar a segundo plano (19:31:23) y al volver seguía
 * rota. Los escalones 2 y 3 se estrenaron de verdad, y esto hicieron:
 *
 *  - Catorce o quince empujones, uno cada 10 s, sin mover el alto ni un
 *    píxel. Y no eran gratis: esconder y devolver `#root` y saltar arriba se
 *    ve en el móvil como una app que se reinicia sola. El agente lo contó
 *    así: «la pantalla se reiniciaba constantemente y seguía sin responder».
 *  - La recarga del minuto. La página nueva midió -62px desde el primer
 *    instante: lo roto no es la página, es la ventana que le da iOS, y
 *    recargar no la cambia.
 *
 * Lo que la arregló, como el 18/12 y las dos veces del 20/12 en que quedó
 * apuntado, fue cerrar la app del todo y abrirla. Eso una web no puede
 * hacerlo sola, pero sí puede DECIRLO: el 25/12 se perdieron tres minutos con
 * el avión en puerta, y el 20/12 trece, por no saber que había que cerrarla.
 *
 * Desde ahora: dos intentos discretos como mucho, NINGUNA recarga, y a los
 * cinco segundos un cartel que dice qué hacer.
 *
 * 25/12/2026, más tarde. LA CAUSA, Y ERA NUESTRA.
 *
 * `index.html` llevaba `interactive-widget=resizes-content` desde agosto. iOS
 * lo ignoraba, hasta que Safari 27.3 (14/12/2026) empezó a cumplirlo. En
 * WebKit, `-[WKWebView _sizeResizedByInteractiveWidget:]` hace:
 *
 *   alto = max(0, min(alto, borde de arriba del teclado - margen de arriba))
 *
 * Con un teclado que llegue al borde de arriba, el alto es 0 exacto: el
 * «440x0px» del 20/12. Y el marco del teclado vive en el proceso de la app,
 * no en la página: por eso recargar daba otra vez -62px y cerrarla no.
 *
 * Reproducido en el simulador de iOS 27.3 mandando a un WKWebView un aviso de
 * teclado a pantalla completa: con la etiqueta vieja, -62px, `elementFromPoint`
 * nulo, y sigue así tras recargar; sin ella, 894px y los toques llegan. En iOS
 * 26.3 no pasa con ninguna. Lo que no se ha visto en directo es QUÉ aviso de
 * teclado llega así en un móvil de verdad; la sospecha es el del código de
 * desbloqueo.
 *
 * Sin esa palabra en la etiqueta, esa cuenta no se hace. Se quitó en iPhone y
 * se deja en Android. Esto se queda de red por si hubiera otro camino.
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
/** Al segundo intento se rehace el árbol, no sólo se empuja. */
export const INTENTO_DEL_ARBOL = 2;
/** Y ahí se acaba. Insistir no ha servido nunca y se ve como un reinicio. */
export const INTENTOS_MAXIMOS = 2;
/** Cuánto tiempo rota Y A LA VISTA antes de enseñar el cartel. */
export const CARTEL_TRAS_MS = 5_000;
/** Mientras siga rota, dejar rastro de vez en cuando. */
export const AVISAR_CADA_MS = 30_000;
/**
 * Cuánto se deja puesta la etiqueta cambiada. Un fotograma no basta: iOS sólo
 * se entera al recibir la maquetación, y si la etiqueta ya ha vuelto no ve
 * ningún cambio.
 */
export const ETIQUETA_CAMBIADA_MS = 300;
/** El cartel cuelga del `body`, fuera de `#root`: React no lo toca. */
export const ID_CARTEL = 'ventana-rota';

export const medir = (w: Window): Medidas => ({
  alto: w.innerHeight,
  altoVisible: Math.round(w.visualViewport?.height ?? w.innerHeight),
  ancho: w.innerWidth,
});

/**
 * ¿Es una ventana imposible?
 *
 * Cero o menos de alto o de ancho. Con el teclado abierto la ventana se
 * encoge, y eso es normal; lo que no existe en una ventana sana es que no
 * quede nada.
 *
 * `altoVisible` NO cuenta, y se comprobó en iOS 27.3: sin `resizes-content`,
 * el mismo aviso de teclado deja `visualViewport` en -62px pero la ventana en
 * 894px y los toques llegan. Contarlo taparía con el cartel una app que
 * funciona.
 */
export const ventanaImposible = (m: Medidas): boolean => m.alto <= 0 || m.ancho <= 0;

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
 * El cartel: qué ha pasado y qué hacer.
 *
 * Las medidas van en píxeles sacados de `screen`, no en porcentajes ni con
 * `inset: 0`: con la ventana a -62px cualquier medida que dependa de ella
 * daría un cartel sin alto. Y no lleva botón, porque no se podría pulsar.
 */
export function ponerCartel(w: Window = window): void {
  const d = w.document;
  try {
    if (d.getElementById(ID_CARTEL)) return;
    const alto = Math.max(w.screen?.height ?? 0, 600);
    const ancho = Math.max(w.innerWidth, 300);
    const c = d.createElement('div');
    c.id = ID_CARTEL;
    c.setAttribute('role', 'alert');
    c.style.cssText =
      `position:fixed;top:0;left:0;width:${ancho}px;height:${alto}px;z-index:2147483647;` +
      'box-sizing:border-box;padding:96px 28px 28px;background:#7f1d1d;color:#fff;' +
      'font-family:system-ui,-apple-system,sans-serif;font-size:18px;line-height:1.45;';
    const poner = (etiqueta: string, texto: string, estilo: string) => {
      const e = d.createElement(etiqueta);
      e.textContent = texto;
      e.style.cssText = estilo;
      c.appendChild(e);
    };
    poner('div', 'Cierra la app y vuelve a abrirla', 'font-size:28px;font-weight:700;line-height:1.2;margin-bottom:16px');
    poner('div', 'El iPhone ha dejado la pantalla sin responder a los toques. Esperar no lo arregla.', 'margin-bottom:20px');
    poner('div', '1. Desliza desde abajo hasta el centro y mantén.', 'margin-bottom:8px');
    poner('div', '2. Desliza Control Rampa hacia arriba para cerrarla.', 'margin-bottom:8px');
    poner('div', '3. Ábrela otra vez desde su icono.', 'margin-bottom:20px');
    poner('div', 'Lo que has escrito está guardado en este móvil.', 'font-weight:700');
    d.body.appendChild(c);
  } catch { /* sin cartel, pero sin romper nada más */ }
}

export function quitarCartel(w: Window = window): void {
  try { w.document.getElementById(ID_CARTEL)?.remove(); } catch { /* ya no está */ }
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

/** La etiqueta sin `interactive-widget`, que es quien deja el alto en cero. */
export const sinTecladoQueEncoja = (contenido: string): string =>
  contenido
    .split(',')
    .map((x) => x.trim())
    .filter((x) => x && !/^interactive-widget\s*=/i.test(x))
    .join(', ');

/**
 * El empujón. De lo más suave a lo menos:
 *
 *  1. Soltar el campo que tuviera el foco, que es lo que retira el teclado.
 *  2. Subir del todo, por si la ventana quedó corrida fuera del documento.
 *  3. Pedir en la etiqueta `viewport` que el teclado no cuente para el alto
 *     (`overlays-content`) y devolverla. Cambiar ese valor es lo que hace a
 *     WebKit volver a mandar el tamaño de la ventana, y sin teclado de por medio.
 *  4. Pedir una maquetación de verdad leyendo `offsetHeight`.
 *  5. En el segundo intento, que es el último, rehacer el árbol entero.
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
      const original = sinTecladoQueEncoja(meta.getAttribute('content') ?? '');
      meta.setAttribute('content', `${original}, interactive-widget=overlays-content`);
      w.setTimeout(() => {
        try { meta.setAttribute('content', original); } catch { /* ya no está */ }
      }, ETIQUETA_CAMBIADA_MS);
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

  /** Cuándo empezó el episodio en curso, o 0 si la ventana está sana. */
  let rotaDesde = 0;
  let ultimoIntento = 0;
  let ultimoAviso = 0;
  let intentos = 0;
  /**
   * Cuánto lleva rota DELANTE del agente. No vale restar horas: al dormirse
   * la app los relojes se paran, y el 20/12 salieron 167 s «rota» en los que
   * sólo hubo dos miradas.
   */
  let aLaVista = 0;
  let ultimaMirada = 0;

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
        aLaVista = 0;
      }
      return;
    }

    const m = medir(w);

    if (!ventanaImposible(m)) {
      // Fuera del episodio a propósito: el cartel puede venir de antes de
      // pasar por segundo plano, y volver ya con la ventana sana.
      quitarCartel(w);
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
        ultimoIntento = 0;
        aLaVista = 0;
      }
      return;
    }

    const ahora = Date.now();
    if (!rotaDesde) {
      rotaDesde = ahora;
      ultimoAviso = ahora;
      ultimaMirada = ahora;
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

    const antes = aLaVista;
    aLaVista += Math.min(ahora - ultimaMirada, CADA_MS * 2);
    ultimaMirada = ahora;
    if (antes < CARTEL_TRAS_MS && aLaVista >= CARTEL_TRAS_MS) {
      ponerCartel(w);
      anotar('aviso', 'se enseña el cartel de cerrar y volver a abrir la app');
    }

    if (intentos >= INTENTOS_MAXIMOS) return;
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
    quitarCartel(w);
    w.clearInterval(t);
    w.removeEventListener('resize', mirar);
    w.removeEventListener('pageshow', mirar);
    vv?.removeEventListener('resize', mirar);
    d.removeEventListener('visibilitychange', mirar);
  };
}
