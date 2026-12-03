/**
 * Cuántas subidas de adjuntos hay en marcha ahora mismo.
 *
 * Los tres apartados que suben archivos (hoja de carga, adjuntar file y fotos
 * de observaciones) están en componentes distintos y el botón de Guardar vive
 * en otro sitio. Un contador de módulo evita tener que hacer llegar ese estado
 * a mano por media pantalla, que era la razón de que Guardar no se enterase de
 * que aún había subidas a medias.
 */

let enCurso = 0;
let ultimoCambio = Date.now();
const oyentes = new Set<(n: number) => void>();

const avisar = () => {
  ultimoCambio = Date.now();
  oyentes.forEach(f => f(enCurso));
};

export const uploadStarted = (): void => { enCurso += 1; avisar(); };

export const uploadFinished = (): void => {
  enCurso = Math.max(0, enCurso - 1);
  avisar();
};

export const getUploadsInFlight = (): number => enCurso;

export const subscribeUploads = (f: (n: number) => void): (() => void) => {
  oyentes.add(f);
  f(enCurso);
  return () => { oyentes.delete(f); };
};

/** Sólo para los tests: deja el contador a cero entre casos. */
export const __resetUploadTracker = (): void => { enCurso = 0; avisar(); };

/**
 * La válvula de seguridad del contador.
 *
 * Mientras este contador no esté a cero, el botón Guardar se niega a
 * funcionar: no quiere dejar una foto fuera de la escala. Eso está bien
 * mientras el contador diga la verdad — y el 03/12/2026 no la decía. Una
 * subida se quedó a medias, nadie la dio por terminada, y Guardar estuvo
 * bloqueado media escala; sólo se arreglaba cerrando la app, porque esto
 * vive en memoria.
 *
 * La fuga concreta ya está tapada (el formulario suelta lo suyo al salir de
 * la pantalla), pero el precio de equivocarse es demasiado alto para fiarlo
 * todo a eso: un contador atascado deja al agente sin poder guardar con el
 * avión en puerta. Si lleva mucho rato sin moverse, se da por atascado y se
 * pone a cero.
 *
 * El riesgo de soltarlo de más es pequeño y conocido: que Guardar suba la
 * escala sin una foto que todavía iba en camino. Pero la foto no se pierde
 * —se queda en la copia del móvil y vuelve con el recuperador— mientras que
 * no poder guardar sí pierde horas que no se recuperan.
 */
const ATASCADO_MS = 3 * 60_000;

export function vigilarSubidasAtascadas(
  anotar?: (texto: string) => void,
): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const reloj = setInterval(() => {
    if (enCurso > 0 && Date.now() - ultimoCambio > ATASCADO_MS) {
      const atascadas = enCurso;
      enCurso = 0;
      avisar();
      anotar?.(`${atascadas} subida(s) llevaban más de 3 min sin moverse; se desatascan para no bloquear Guardar`);
    }
  }, 30_000);
  return () => clearInterval(reloj);
}
