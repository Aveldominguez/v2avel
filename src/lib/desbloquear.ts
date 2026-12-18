import { anotar } from '@/lib/diario';

/**
 * El desbloqueador de la pantalla.
 *
 * Síntoma, repetido en jornada real: la escala se ve perfectamente, pero no
 * responde ningún botón ni se puede escribir en ningún campo. No se arregla
 * esperando; sólo cerrando la app del todo y volviendo a abrirla.
 *
 * Eso no es el móvil quedándose sin aliento —de eso se sale solo en cuanto
 * termina el trabajo pesado—. Es que la página se queda APAGADA: mientras un
 * diálogo está abierto, la librería pone `pointer-events: none` en toda la
 * página para que no se pueda tocar lo de debajo, y lo quita al cerrarse. Si
 * ese diálogo desaparece sin llegar a cerrarse —porque una recarga, un
 * re-render o una navegación se lo lleva por delante— nadie vuelve a
 * encenderla. La escala queda visible y muerta.
 *
 * Se intentó encontrar el diálogo culpable y no se pudo reproducir: hay once
 * sitios en la escala que abren uno. Así que en vez de seguir persiguiéndolo,
 * esto lo arregla sea cual sea: si la página está apagada y NO hay ningún
 * diálogo abierto que lo justifique, se vuelve a encender.
 *
 * Y queda apuntado en el diario, con lo cual la próxima vez sabremos cuántas
 * veces pasó y en qué pantalla, que es lo que ahora mismo no sabemos.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 18/12/2026 — POR QUÉ TAMBIÉN APUNTA CUANDO DECIDE NO ACTUAR
 *
 * En 319 anotaciones del diario, repartidas entre el 28/11 y el 17/12, este
 * vigilante no ha saltado NI UNA VEZ, y por medio hubo al menos cuatro
 * pantallas muertas. O el fallo no es éste, o el vigilante está desarmado y no
 * lo sabemos. Su silencio no distinguía entre las dos cosas.
 *
 * Y hay un motivo concreto para sospechar lo segundo: entre las señales de
 * «hay algo abierto» está `[data-radix-popper-content-wrapper]`, que es el
 * ENVOLTORIO de los flotantes, no su contenido. La librería lo deja puesto
 * después de cerrar. Un solo envoltorio olvidado en la página basta para que
 * este vigilante se calle para siempre, en toda la jornada, sin dejar rastro.
 *
 * Desde ahora:
 *   · si se abstiene porque lo único que sostiene el apagado es un envoltorio
 *     VACÍO —sin nada abierto dentro—, eso es el vigilante desarmado: se
 *     apunta como `bloqueo`, porque es un fallo nuestro de verdad;
 *   · si se abstiene porque hay un diálogo abierto de verdad y eso dura más de
 *     medio minuto, se apunta como `aviso`, que no cuenta como congelación
 *     pero deja constancia;
 *   · y si la página está bien, sigue sin apuntar nada. Ahora el silencio sí
 *     significa una sola cosa: que no había nada apagado.
 */

/** Cada cuánto se mira. Dos segundos es imperceptible y no cuesta nada. */
const CADA_MS = 2000;

/**
 * Cuánto se aguanta una abstención antes de apuntarla.
 *
 * Con un envoltorio vacío, poco: seis segundos ya no son una animación a
 * medias, son un envoltorio olvidado. Con un diálogo abierto de verdad, medio
 * minuto, porque mirar un «¿eliminar?» treinta segundos es raro pero posible y
 * no quiero inventar fallos que no existen.
 */
const TOPE_HUERFANO_MS = 6000;
const TOPE_ABIERTO_MS = 30_000;

/**
 * Las señales de «hay algo abierto», con nombre para poder contarlas en el
 * diario. Los diálogos, menús y desplegables marcan su contenido con
 * `data-state="open"` mientras están en pantalla.
 */
const SENALES: { selector: string; nombre: string }[] = [
  { selector: '[role="dialog"][data-state="open"]', nombre: 'un diálogo' },
  { selector: '[role="alertdialog"][data-state="open"]', nombre: 'un aviso' },
  { selector: '[role="menu"][data-state="open"]', nombre: 'un menú' },
  { selector: '[role="listbox"][data-state="open"]', nombre: 'un desplegable' },
  { selector: '[data-radix-popper-content-wrapper]', nombre: 'un envoltorio flotante' },
  { selector: '[data-state="open"][data-side]', nombre: 'un flotante abierto' },
];

/** Un selector mal formado no puede tumbar al vigilante. */
const cuantos = (selector: string): number => {
  try {
    return document.querySelectorAll(selector).length;
  } catch {
    return 0;
  }
};

/**
 * Qué está sosteniendo el apagado, en palabras. Vacío = nadie.
 */
export const quienLoSostiene = (): string[] =>
  SENALES.map(({ selector, nombre }) => ({ nombre, n: cuantos(selector) }))
    .filter(({ n }) => n > 0)
    .map(({ nombre, n }) => (n === 1 ? nombre : `${n} × ${nombre}`));

/**
 * ¿Hay de verdad algo abierto que justifique la página apagada?
 */
const hayAlgoAbierto = (): boolean => quienLoSostiene().length > 0;

/**
 * El caso que desarma al vigilante: hay envoltorio flotante, pero dentro no
 * hay nada abierto. Es basura que la librería se dejó puesta, y mientras esté
 * ahí el vigilante no actuará aunque la pantalla esté muerta.
 */
export const soloEnvoltorioVacio = (): boolean => {
  let envoltorios: Element[];
  try {
    envoltorios = Array.from(document.querySelectorAll('[data-radix-popper-content-wrapper]'));
  } catch {
    return false;
  }
  if (envoltorios.length === 0) return false;

  // Si algo más sostiene el apagado, el envoltorio no es el único culpable.
  const otras = SENALES
    .filter((s) => s.selector !== '[data-radix-popper-content-wrapper]')
    .some((s) => cuantos(s.selector) > 0);
  if (otras) return false;

  // Y el envoltorio está vacío si no lleva dentro nada marcado como abierto.
  return !envoltorios.some((e) => {
    try {
      return e.querySelector('[data-state="open"]') !== null;
    } catch {
      return false;
    }
  });
};

/**
 * La raíz de la app: lo que se apaga cuando se abre un diálogo.
 */
const raiz = (): HTMLElement | null => document.getElementById('root');

const paginaApagada = (): boolean => {
  if (document.body.style.pointerEvents === 'none') return true;
  // La librería también marca el cuerpo al bloquear el desplazamiento.
  if (document.body.hasAttribute('data-scroll-locked')) return true;

  /*
   * Y LA TERCERA FORMA, que es la que faltaba.
   *
   * Para que un diálogo sea de verdad modal, la librería no sólo apaga el
   * ratón: marca TODO LO DEMÁS como inerte (`inert`) o escondido para
   * lectores (`aria-hidden`). Con `inert` puesto no se puede pulsar NI
   * ESCRIBIR en nada de debajo — que es exactamente lo que describe el
   * agente: «no me deja escribir ni anotar ninguna hora ni texto».
   *
   * Y lo importante: `inert` se pone en la raíz de la app, no en el cuerpo.
   * El desbloqueador miraba sólo el cuerpo, así que este caso se le escapaba
   * entero y no quedaba ni rastro en el diario. El 04/12/2026 hubo 55
   * minutos de silencio absoluto y un reinicio; encaja.
   */
  const r = raiz();
  return !!r && (r.hasAttribute('inert') || r.getAttribute('aria-hidden') === 'true');
};

/** Cómo está apagada la página, en palabras. */
export const comoEstaApagada = (): string =>
  [
    document.body.style.pointerEvents === 'none' && 'sin ratón',
    document.body.hasAttribute('data-scroll-locked') && 'sin desplazamiento',
    raiz()?.hasAttribute('inert') && 'INERTE (no se podía ni escribir)',
    raiz()?.getAttribute('aria-hidden') === 'true' && 'oculta',
  ]
    .filter(Boolean)
    .join(', ');

/**
 * Arranca la vigilancia. Devuelve la función para pararla.
 */
export function vigilarPantallaApagada(): () => void {
  if (typeof document === 'undefined') return () => undefined;

  /*
   * Hacen falta DOS comprobaciones seguidas antes de tocar nada.
   *
   * Entre que un diálogo empieza a cerrarse y termina su animación hay un
   * instante en que la página está apagada y el diálogo ya no se marca como
   * abierto. Actuar ahí sería pelearse con la librería en cada cierre.
   */
  let sospechas = 0;

  /* Cuánto lleva absteniéndose seguido, y si ya lo apuntó. */
  let absteniendose = 0;
  let abstencionApuntada = false;

  const olvidarAbstencion = () => {
    absteniendose = 0;
    abstencionApuntada = false;
  };

  const reloj = setInterval(() => {
    if (!paginaApagada()) {
      sospechas = 0;
      olvidarAbstencion();
      return;
    }

    if (hayAlgoAbierto()) {
      sospechas = 0;
      absteniendose += CADA_MS;

      if (!abstencionApuntada) {
        const huerfano = soloEnvoltorioVacio();
        const tope = huerfano ? TOPE_HUERFANO_MS : TOPE_ABIERTO_MS;
        if (absteniendose >= tope) {
          abstencionApuntada = true;
          const segundos = (absteniendose / 1000).toFixed(0);
          const sostenes = quienLoSostiene().join(', ');
          if (huerfano) {
            anotar(
              'bloqueo',
              `la pantalla lleva ${segundos} s apagada (${comoEstaApagada()}) y NO la he encendido: ` +
                `lo único que lo sostiene es ${sostenes} SIN NADA ABIERTO DENTRO. ` +
                `Eso es el desbloqueador desarmado por basura de la librería`,
            );
          } else {
            anotar(
              'aviso',
              `la pantalla lleva ${segundos} s apagada (${comoEstaApagada()}) y no la he encendido ` +
                `porque hay ${sostenes}`,
            );
          }
        }
      }
      return;
    }

    sospechas += 1;
    if (sospechas < 2) return;
    sospechas = 0;

    const comoEstaba = comoEstaApagada();

    document.body.style.removeProperty('pointer-events');
    document.body.removeAttribute('data-scroll-locked');
    const r = raiz();
    if (r) {
      r.removeAttribute('inert');
      if (r.getAttribute('aria-hidden') === 'true') r.removeAttribute('aria-hidden');
    }
    olvidarAbstencion();
    anotar('bloqueo', `la pantalla estaba apagada (${comoEstaba}) sin ningún diálogo abierto; se ha vuelto a encender`);
  }, CADA_MS);

  return () => clearInterval(reloj);
}
