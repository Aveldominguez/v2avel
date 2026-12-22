/**
 * Mandar el diario al panel, desde el botón o solo.
 *
 * Esto era el cuerpo de `EnviarDiario.tsx` y nada más. Sale aquí el
 * 22/12/2026 porque hay un segundo sitio que lo necesita: al escribir una hora
 * de calzos, la app manda el diario sola (ver `diario-al-calzar` en
 * `interruptores.ts`). Dos sitios que mandan lo mismo no pueden mandarlo cada
 * uno a su manera, o un día el reporte automático traerá menos que el de
 * botón y nadie sabrá por qué.
 *
 * Lo que devuelve dice qué pasó, sin lanzar nunca: el botón enseña un aviso y
 * el envío automático no enseña nada. Un fallo al mandar el diario no puede
 * ser un fallo de la app — y menos con el avión en puerta.
 */
import { supabase } from '@/integrations/supabase/client';
import { diarioComoTexto, resumirDiario, marcarDiarioEnviado, anotar } from '@/lib/diario';
import { cabeceraDelMovil } from '@/lib/cabeceraDelMovil';

export type ResultadoDelEnvío = 'enviado' | 'nada-que-mandar' | 'falló';

export interface QuiénEnvía {
  id: string;
  email?: string | null;
}

/**
 * ¿Por qué se manda?
 *
 * Va en la descripción, para poder separar en el panel los reportes que mandó
 * el agente a propósito de los que mandó la app sola. Sin esto, una tarde de
 * envíos automáticos entierra el reporte que alguien mandó porque algo iba mal.
 */
export type MotivoDelEnvío = { tipo: 'botón' } | { tipo: 'calzos'; cuál: string; vuelo: string };

const encabezado = (motivo: MotivoDelEnvío): string =>
  motivo.tipo === 'botón'
    ? 'Diario enviado desde la app'
    : `Diario AUTOMÁTICO al apuntar ${motivo.cuál} · ${motivo.vuelo}`;

/**
 * Manda el diario. No lanza: devuelve qué pasó.
 *
 * `forzar` es para el botón. Sin él, un diario que no trae nada nuevo no se
 * manda: el envío automático se dispara varias veces por turno y no tiene
 * sentido llenar el panel de reportes que dicen «0 anotaciones nuevas». El
 * botón sí manda siempre, porque si el agente lo pulsa es que quiere que
 * alguien mire, aunque la app no haya apuntado nada.
 */
export async function enviarElDiario(
  quién: QuiénEnvía | null | undefined,
  motivo: MotivoDelEnvío,
  forzar = false,
): Promise<ResultadoDelEnvío> {
  if (!quién?.id) return 'falló';

  let r: ReturnType<typeof resumirDiario>;
  try {
    r = resumirDiario();
  } catch {
    return 'falló';
  }
  if (!forzar && r.nuevas === 0) return 'nada-que-mandar';

  const description = `${encabezado(motivo)} · ${r.nuevas} anotaciones nuevas (${r.total} en total)`
    + (r.bloqueos ? ` · ${r.bloqueos} congelación(es) NUEVA(S)` : '')
    + (r.errores ? ` · ${r.errores} error(es) nuevo(s)` : '')
    + (r.bloqueosViejos ? ` · (${r.bloqueosViejos} congelación(es) ya enviada(s) antes)` : '');

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any).from('issue_reports').insert({
      user_id: quién.id,
      user_email: quién.email ?? null,
      description,
      diagnostico: `${cabeceraDelMovil()}\n\n${diarioComoTexto()}`,
      screenshot_urls: [],
    });
    // Supabase no lanza: el fallo viene en `error` y hay que mirarlo a mano.
    if (error) {
      anotar('aviso', `no se pudo mandar el diario: ${error.message ?? 'sin mensaje'}`);
      return 'falló';
    }
  } catch {
    return 'falló';
  }

  /*
   * La marca se mueve DESPUÉS de que el insert haya ido bien, nunca antes.
   * Si se moviera antes, un envío que falla se llevaría por delante la
   * frontera de «esto ya se mandó» y las anotaciones de la congelación que se
   * estaba intentando reportar no volverían a salir en ningún reporte.
   */
  marcarDiarioEnviado();
  return 'enviado';
}
