/**
 * Avisa cuando de calzos a calzos sale un tiempo que no pudo pasar.
 *
 * En el histórico hay una escala de Wizz A321 de **10 minutos** y una de A320
 * de **13**, sobre 423 y 60 escalas. Eso no ocurrió: son calzos de salida mal
 * tecleados, o calzos puestos a un remolcado. La app los aceptó sin decir
 * nada, y esa hora de salida es dato operativo que va a la compañía.
 *
 * El aviso NO bloquea y NO corrige: el agente está en plataforma y puede
 * tener una razón que la app no conoce. Sólo pregunta.
 *
 * El umbral está calibrado contra las escalas reales, no a ojo: es la mitad
 * del tiempo de escala de ese avión y como mucho 25 minutos. Pasado por las
 * más de mil escalas guardadas, salta en esas dos y EN NINGUNA MÁS — la
 * siguiente más corta de todo el histórico son 37 minutos, de un Eurowings
 * A319, que es perfectamente posible.
 *
 * Los vuelos que pernoctan no le afectan: ésos dan huecos de horas, no de
 * minutos, y además llegada y salida las trabajan supervisores distintos.
 */

const TOPE_ABSOLUTO_MIN = 25;
/** Si no se sabe el tiempo de escala, con esto se queda corto y no molesta. */
const SIN_MODELO_MIN = 20;

/** "08:23" → minutos desde medianoche. null si no es una hora. */
export const enMinutos = (hhmm: string | null | undefined): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm ?? '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
};

/** Minutos entre calzos, contando bien el cambio de día. */
export const minutosEnTierra = (
  llegada: string | null | undefined,
  salida: string | null | undefined,
): number | null => {
  const a = enMinutos(llegada);
  const b = enMinutos(salida);
  if (a === null || b === null) return null;
  return b >= a ? b - a : b + 1440 - a;
};

/**
 * El aviso, o null si no hay nada que decir.
 */
export function escalaDemasiadoCorta(
  llegada: string | null | undefined,
  salida: string | null | undefined,
  tiempoDeEscala?: number | null,
): string | null {
  const minutos = minutosEnTierra(llegada, salida);
  if (minutos === null) return null;

  const umbral = tiempoDeEscala && tiempoDeEscala > 0
    ? Math.min(tiempoDeEscala / 2, TOPE_ABSOLUTO_MIN)
    : SIN_MODELO_MIN;
  if (minutos >= umbral) return null;

  const cuanto = minutos === 0
    ? 'Los calzos de llegada y los de salida tienen la MISMA hora.'
    : `De calzos a calzos salen ${minutos} min.`;
  const esperado = tiempoDeEscala && tiempoDeEscala > 0
    ? ` Esta escala son ${tiempoDeEscala}.`
    : '';
  return `${cuanto}${esperado} Comprueba la hora, que es la que se manda a la compañía.`;
}
