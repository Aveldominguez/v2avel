/**
 * El registro por bloques.
 *
 * Fase 1 de PLAN_POR_BLOQUES.md. Mientras el JSON de la escala sigue siendo la
 * verdad, cada campo que se escribe deja además su propia fila en
 * `anotaciones`: una fila por anotación, sólo inserciones, con su autor y la
 * hora del móvil.
 *
 * Por qué una marca de agua y no un «antes y después». Para saber qué ha
 * cambiado haría falta guardar una copia de los valores anteriores, y eso es
 * justo lo que ya falla hoy: dos móviles con copias distintas. Pero cada
 * `FieldValue` lleva su `updatedAt`, así que basta con recordar hasta qué hora
 * se anotó y mandar lo que sea más nuevo. Si la inserción falla, la marca no
 * avanza y se reintenta en el siguiente guardado: nada se pierde por un corte.
 *
 * Esto no sustituye a nada todavía. Si falla, falla en silencio y el guardado
 * de siempre sigue su camino: en esta fase el registro es un testigo, no la
 * verdad.
 */
import { supabase } from '@/integrations/supabase/client';
import { isBackendReachable } from '@/lib/backendReachability';
import { nombreDelAparato } from '@/lib/cabeceraDelMovil';
import type { FieldValue } from '@/types/turnaround';

export type Bloque = 'bodegas' | 'equipaje' | 'pesos' | 'otros';

export interface AnotacionNueva {
  escala_id: string;
  bloque: Bloque;
  campo: string;
  valor: string;
  autor_id: string;
  autor_nombre: string | null;
  anotado_en: string;
  dispositivo: string;
}

/**
 * A qué bloque pertenece un campo.
 *
 * Los dos primeros casos miran el patrón del id, y el patrón no es una
 * suposición: lo fabrican `createHoldId` y los ids de
 * `compartmentDefinitions.ts`, que son su única fuente. El tercero se resuelve
 * con la lista real de campos de la aerolínea, que es lo más fiable cuando se
 * tiene a mano.
 */
export function bloqueDelCampo(campo: string, camposDeEquipaje?: Set<string>): Bloque {
  if (camposDeEquipaje?.has(campo)) return 'equipaje';
  if (campo.includes('-hold-')) return 'bodegas';
  if (/-comp\d|-bulk|-fwd$|-aft$|-modo$|-content$/.test(campo)) return 'bodegas';
  if (campo.startsWith('airest-') && campo.includes('-w-')) return 'pesos';
  return 'otros';
}

/** Hasta qué hora se anotó ya esta escala, en milisegundos. */
const CLAVE = (escalaId: string) => `v2avel.anotaciones.${escalaId}`;

export function marcaDeLaEscala(escalaId: string): number {
  try {
    const n = Number(localStorage.getItem(CLAVE(escalaId)));
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function guardarMarca(escalaId: string, hasta: number): void {
  try { localStorage.setItem(CLAVE(escalaId), String(hasta)); } catch { /* almacén lleno */ }
}

/** Cuándo se tocó un campo, en milisegundos, tolerando fechas en texto. */
export const cuandoSeTocó = (fv: FieldValue): number => {
  const d = fv.updatedAt instanceof Date ? fv.updatedAt : new Date(fv.updatedAt);
  const t = d.getTime();
  return Number.isFinite(t) ? t : 0;
};

/**
 * Qué campos hay que anotar: los tocados después de la marca.
 *
 * Pura a propósito, para poder probar el corte sin servidor ni almacén.
 */
export function camposPorAnotar(valores: FieldValue[], marca: number): FieldValue[] {
  return valores.filter((fv) => cuandoSeTocó(fv) > marca);
}

/** La hora más alta de un montón de campos, para mover la marca. */
export function marcaMasAlta(valores: FieldValue[], actual = 0): number {
  return valores.reduce((alto, fv) => Math.max(alto, cuandoSeTocó(fv)), actual);
}

/**
 * Anota en el servidor lo que falte de esta escala.
 *
 * Devuelve cuántas filas se insertaron. No lanza nunca: en esta fase es un
 * testigo en paralelo y no puede estorbar al guardado de verdad.
 */
export async function registrarAnotaciones(
  escalaId: string,
  valores: FieldValue[],
  autorId: string | undefined,
  autorNombre: string | null,
  camposDeEquipaje?: Set<string>,
): Promise<number> {
  if (!escalaId || !autorId) return 0;
  // Sin servidor no se intenta: la marca se queda donde está y en el próximo
  // guardado con servidor va todo junto.
  if (!isBackendReachable()) return 0;

  const marca = marcaDeLaEscala(escalaId);
  const pendientes = camposPorAnotar(valores, marca);
  if (pendientes.length === 0) return 0;

  const dispositivo = nombreDelAparato();
  const filas: AnotacionNueva[] = pendientes.map((fv) => ({
    escala_id: escalaId,
    bloque: bloqueDelCampo(fv.fieldDefinitionId, camposDeEquipaje),
    campo: fv.fieldDefinitionId,
    valor: fv.value ?? '',
    autor_id: autorId,
    autor_nombre: autorNombre,
    anotado_en: new Date(cuandoSeTocó(fv)).toISOString(),
    dispositivo,
  }));

  try {
    // Ojo: Supabase no lanza el error, lo devuelve. Si no se mira, se daría por
    // anotado algo que la base de datos rechazó y la marca avanzaría encima.
    // La tabla es nueva y los tipos de Supabase se generan de la base de datos,
    // así que todavía no la conocen. Mismo apaño que `standalone_reports` en su
    // día; se quita al regenerar los tipos tras correr la migración.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any).from('anotaciones').insert(filas);
    if (error) return 0;
  } catch {
    return 0;
  }

  guardarMarca(escalaId, marcaMasAlta(pendientes, marca));
  return filas.length;
}
