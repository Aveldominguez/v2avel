/**
 * Mandar el diario solo, al apuntar una hora de calzos.
 *
 * Temporal, para la temporada en que se cierran las fases 3 a 5. La idea es
 * del 22/12/2026 y es sencilla: el reporte de fallos existe desde el 30/11 y
 * casi nunca se manda, porque mandarlo es acordarse de mandarlo, y con el
 * avión delante nadie se acuerda. Los calzos sí se apuntan siempre — son la
 * primera y la última hora del turnaround—, así que se cuelga de ellos.
 *
 * Qué se gana: por cada escala real llega al panel lo que el móvil apuntó al
 * abrirla y lo que apuntó al cerrarla, sin pedirle nada a nadie. Con eso se
 * cotejan las horas del registro contra lo que pasó de verdad.
 *
 * Se apaga desde el panel con `diario-al-calzar`, sin publicar nada.
 *
 * LO QUE ESTO NO PUEDE HACER, PASE LO QUE PASE:
 *
 * - Retrasar el guardado de una hora. Se dispara aparte y nadie lo espera.
 * - Dar un aviso en pantalla. El agente no ha pedido esto; si falla, calla.
 * - Mandar dos veces lo mismo. Una por calzo y por escala, y la cuenta
 *   sobrevive a recargar la pantalla, porque la pantalla se recarga sola más
 *   de lo que parece.
 */
import { interruptorEncendido } from '@/lib/interruptores';
import { enviarElDiario, type QuiénEnvía } from '@/lib/enviarElDiario';
import { anotar } from '@/lib/diario';

/** Las dos horas de las que cuelga, con el nombre que ve el agente. */
export const CALZOS: Record<string, string> = {
  chocksOnArrival: 'Calzos Llegada',
  chocksOff: 'Calzos Salida',
};

export const esCalzo = (clave: string): boolean => clave in CALZOS;

const CLAVE = (escalaId: string, calzo: string) => `v2avel.diario-calzo.${escalaId}.${calzo}`;

/** ¿Ya se mandó el de este calzo en esta escala? */
export function yaSeMandó(escalaId: string, calzo: string): boolean {
  try {
    return localStorage.getItem(CLAVE(escalaId, calzo)) !== null;
  } catch {
    // Sin almacén no se puede llevar la cuenta, y mandar de más es peor que
    // no mandar: diremos que ya se mandó.
    return true;
  }
}

function apuntarQueSeMandó(escalaId: string, calzo: string): void {
  try {
    localStorage.setItem(CLAVE(escalaId, calzo), String(Date.now()));
  } catch {
    /* almacén lleno: como mucho se manda otra vez */
  }
}

/**
 * Decide y manda. No espera a nada y no lanza nunca.
 *
 * `antes` y `ahora` son el valor de la hora. Sólo se manda cuando pasa de no
 * tener valor a tenerlo: corregir una hora ya puesta no es calzar otra vez.
 */
export function diarioAlCalzar(
  quién: QuiénEnvía | null | undefined,
  escalaId: string,
  calzo: string,
  antes: unknown,
  ahora: unknown,
  vuelo: string,
): boolean {
  if (!escalaId || !quién?.id) return false;
  if (!esCalzo(calzo)) return false;
  if (!interruptorEncendido('diario-al-calzar')) return false;

  const tenía = typeof antes === 'string' && antes.trim() !== '';
  const tiene = typeof ahora === 'string' && ahora.trim() !== '';
  if (tenía || !tiene) return false;

  if (yaSeMandó(escalaId, calzo)) return false;
  // Se apunta ANTES de mandar, no después. Mandar tarda, y durante esos
  // segundos el guardado automático puede volver a pasar por aquí con la
  // misma hora: si la cuenta se llevara al terminar, saldrían dos reportes.
  apuntarQueSeMandó(escalaId, calzo);

  const cuál = CALZOS[calzo];
  anotar('guardado', `${cuál} apuntada; mandando el diario solo`);
  /*
   * El `catch` no sobra aunque `enviarElDiario` prometa no lanzar.
   *
   * Sin él, el día que lance —un `supabase` a medio arrancar, un `fetch` que
   * el navegador aborta al cerrar la pestaña— la promesa queda sin recoger, y
   * el propio diario tiene un enganche a `unhandledrejection` que lo apunta
   * como error. O sea que el envío automático del diario ensuciaría el diario
   * que viene a mandar. Lo pilló la prueba «un envío que falla no revienta».
   */
  void enviarElDiario(quién, { tipo: 'calzos', cuál, vuelo })
    .then((r) => {
      if (r !== 'enviado') anotar('aviso', `el diario automático de ${cuál} no salió: ${r}`);
    })
    .catch(() => {
      anotar('aviso', `el diario automático de ${cuál} reventó al mandarse`);
    });
  return true;
}
