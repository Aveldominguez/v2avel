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
 */

/** Cada cuánto se mira. Dos segundos es imperceptible y no cuesta nada. */
const CADA_MS = 2000;

/**
 * ¿Hay de verdad algo abierto que justifique la página apagada?
 *
 * Los diálogos, menús y desplegables marcan su contenido con
 * `data-state="open"` mientras están en pantalla. Si no hay ninguno, el
 * apagado no lo sostiene nadie: es basura que alguien se dejó puesta.
 */
const hayAlgoAbierto = (): boolean => {
  const selectores = [
    '[role="dialog"][data-state="open"]',
    '[role="alertdialog"][data-state="open"]',
    '[role="menu"][data-state="open"]',
    '[role="listbox"][data-state="open"]',
    '[data-radix-popper-content-wrapper]',
    '[data-state="open"][data-side]',
  ];
  return selectores.some((s) => document.querySelector(s) !== null);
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

  const reloj = setInterval(() => {
    if (!paginaApagada() || hayAlgoAbierto()) {
      sospechas = 0;
      return;
    }

    sospechas += 1;
    if (sospechas < 2) return;
    sospechas = 0;

    const comoEstaba = [
      document.body.style.pointerEvents === 'none' && 'sin ratón',
      document.body.hasAttribute('data-scroll-locked') && 'sin desplazamiento',
      raiz()?.hasAttribute('inert') && 'INERTE (no se podía ni escribir)',
      raiz()?.getAttribute('aria-hidden') === 'true' && 'oculta',
    ].filter(Boolean).join(', ');

    document.body.style.removeProperty('pointer-events');
    document.body.removeAttribute('data-scroll-locked');
    const r = raiz();
    if (r) {
      r.removeAttribute('inert');
      if (r.getAttribute('aria-hidden') === 'true') r.removeAttribute('aria-hidden');
    }
    anotar('bloqueo', `la pantalla estaba apagada (${comoEstaba}) sin ningún diálogo abierto; se ha vuelto a encender`);
  }, CADA_MS);

  return () => clearInterval(reloj);
}
