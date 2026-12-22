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
import { esCampoDeTiempo } from '@/lib/tiemposDelRegistro';
import type { FieldValue } from '@/types/turnaround';

export type Bloque = 'bodegas' | 'tiempos' | 'equipaje' | 'pesos' | 'otros';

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
  // Las horas llevan su prefijo puesto desde `tiemposDelRegistro.ts`, así que
  // no hay nada que adivinar. Va primero: una hora es una hora aunque alguna
  // aerolínea llame a un campo de equipaje igual que a una clave de `times`.
  if (esCampoDeTiempo(campo)) return 'tiempos';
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

/**
 * La marca NUNCA retrocede.
 *
 * Esto no es prudencia, es un fallo medido. El 22/12/2026, en la PC1101, las
 * mismas cuatro horas se anotaron **tres veces**: dos a 94 ms una de otra y la
 * tercera **seis minutos después**. Las dos primeras son dos guardados a la
 * vez. La tercera no: para volver a mandarlas, la marca tenía que haber
 * BAJADO por debajo de su instante.
 *
 * Y podía bajar. Dos guardados simultáneos leen la misma marca y cada uno
 * escribe al terminar `marcaMasAlta(sus candidatos)`. Si el que termina el
 * último llevaba menos campos —o más viejos— que el otro, su marca es más
 * baja y pisaba la buena. A partir de ahí, todo lo que quedaba entre las dos
 * marcas volvía a mandarse en el siguiente guardado.
 *
 * Se arregla donde no hay forma de saltárselo: aquí. Hacia atrás no se mueve
 * ni aunque se lo pidan.
 */
export function guardarMarca(escalaId: string, hasta: number): void {
  try {
    const ahora = marcaDeLaEscala(escalaId);
    if (hasta <= ahora) return;
    localStorage.setItem(CLAVE(escalaId), String(hasta));
  } catch { /* almacén lleno */ }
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
 * Lo que el servidor YA tiene de una escala, para no mandarlo dos veces.
 *
 * La marca de agua vive en el almacén local, así que un aparato que nunca ha
 * anotado esta escala no tiene ninguna y manda todo otra vez. Eso fue lo que
 * pasó el 21/12/2026: once bodegas reanotadas, diez de ellas duplicados
 * exactos (ver `HISTORIAL_DE_FALLOS.md`).
 *
 * Se arregla preguntando, no adivinando. Se piden los pares (campo, hora) que
 * el servidor ya tiene y se saltan las coincidencias exactas. Por qué así y no
 * poniendo la marca a la hora más alta del servidor: un campo escrito sin
 * cobertura a las 10:00 y todavía sin anotar se perdería del registro si la
 * marca saltara a las 10:05 por una anotación de otro aparato. Comparar par a
 * par no se deja nada.
 *
 * Se compara en milisegundos, no en texto: el servidor devuelve la hora con su
 * propio formato y dos textos distintos pueden ser el mismo instante.
 */
const yaAnotado = new Map<string, Set<string>>();

/** Cuántas escalas se recuerdan a la vez. Una jornada no pasa de unas pocas. */
const ESCALAS_EN_MEMORIA = 5;

/** Techo de filas al preguntar. Una escala cargada entera no llega a cien. */
export const TOPE_AL_PREGUNTAR = 5000;

export const llaveDeAnotacion = (campo: string, cuando: number): string =>
  `${campo}|${cuando}`;

/** Para las pruebas y para cuando se cambia de escala. */
export function olvidarLoYaAnotado(escalaId?: string): void {
  if (escalaId) yaAnotado.delete(escalaId);
  else yaAnotado.clear();
}

/**
 * Qué tiene ya el servidor de esta escala. `null` si no se pudo preguntar.
 *
 * Un fallo NO se guarda en caché: Supabase devuelve el error en vez de
 * lanzarlo, y dar por vacío lo que fue un fallo haría creer que no hay nada
 * anotado justo cuando sí lo hay.
 */
export async function loYaAnotado(escalaId: string): Promise<Set<string> | null> {
  const hay = yaAnotado.get(escalaId);
  if (hay) return hay;

  try {
    const { data, error } = await supabase
      .from('anotaciones')
      .select('campo, anotado_en')
      .eq('escala_id', escalaId)
      .limit(TOPE_AL_PREGUNTAR);
    if (error) return null;

    const conocidas = new Set<string>();
    for (const fila of data ?? []) {
      conocidas.add(llaveDeAnotacion(fila.campo, Date.parse(fila.anotado_en)));
    }
    if (yaAnotado.size >= ESCALAS_EN_MEMORIA) {
      const másVieja = yaAnotado.keys().next().value;
      if (másVieja) yaAnotado.delete(másVieja);
    }
    yaAnotado.set(escalaId, conocidas);
    return conocidas;
  } catch {
    return null;
  }
}

/**
 * Lo que este móvil puede firmar.
 *
 * Un campo sin firma se puede anotar: o es de antes de la fase 0, o se escribió
 * sin sesión. Un campo firmado por OTRA persona no: anotarlo sería ponerle mi
 * nombre al trabajo de un compañero, que es justo lo contrario de para lo que
 * existe el registro. La base de datos tampoco lo dejaría —la política
 * «firmar lo propio» exige `autor_id = auth.uid()`— así que el filtro aquí
 * evita además una inserción entera rechazada por una sola fila ajena.
 */
export const puedoFirmarlo = (fv: FieldValue, yo: string): boolean =>
  !fv.updatedBy || fv.updatedBy === yo;

/**
 * Una escala, una anotación cada vez.
 *
 * La causa de los duplicados del 22/12/2026 —en las TRES escalas con horas,
 * no en una— es que dos guardados pueden entrar aquí a la vez. Los dos leen
 * la misma marca de agua, los dos preguntan al servidor lo mismo y ninguno ve
 * lo que el otro está a punto de insertar: 94 ms de diferencia en la PC1101,
 * 71 ms en la W61701. La marca no puede pararlo porque todavía no ha subido.
 *
 * No se descartan los de más, se ponen en fila: el segundo espera a que el
 * primero termine y entonces lee la marca ya movida. Esperar no cuesta nada
 * —esto va en paralelo al guardado de verdad, nadie lo mira— y descartar sí
 * costaría: podría llevar un campo que el primero no llevaba.
 */
const enCurso = new Map<string, Promise<number>>();

/**
 * Anota en el servidor lo que falte de esta escala.
 *
 * Devuelve cuántas filas se insertaron. No lanza nunca: en esta fase es un
 * testigo en paralelo y no puede estorbar al guardado de verdad.
 */
export function registrarAnotaciones(
  escalaId: string,
  valores: FieldValue[],
  autorId: string | undefined,
  autorNombre: string | null,
  camposDeEquipaje?: Set<string>,
): Promise<number> {
  if (!escalaId || !autorId) return Promise.resolve(0);
  const anterior = enCurso.get(escalaId) ?? Promise.resolve(0);
  const mío = anterior
    .catch(() => 0)
    .then(() => anotarDeUnaEnUna(escalaId, valores, autorId, autorNombre, camposDeEquipaje));
  // El que se queda es el último; cuando acaba, se borra si nadie llegó detrás.
  enCurso.set(escalaId, mío);
  void mío.finally(() => { if (enCurso.get(escalaId) === mío) enCurso.delete(escalaId); });
  return mío;
}

/** Para las pruebas: deja la fila de espera vacía. */
export function olvidarLaFila(): void {
  enCurso.clear();
}

async function anotarDeUnaEnUna(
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
  const candidatos = camposPorAnotar(valores, marca);
  if (candidatos.length === 0) return 0;

  // Saltarse lo ajeno no es un fallo, es una decisión: la marca pasa por
  // encima igual. Si no pasara, un campo de un compañero más nuevo que todo lo
  // mío dejaría la marca clavada debajo y cada guardado volvería a mandar lo
  // que ya está anotado.
  const míos = candidatos.filter((fv) => puedoFirmarlo(fv, autorId));

  /*
   * Sin marca, este aparato no sabe qué hay anotado de esta escala, así que se
   * lo pregunta al servidor antes de mandar nada. Con marca no hace falta: la
   * marca sólo avanza cuando la inserción entró, así que es de fiar.
   */
  const conocidas = marca === 0 ? await loYaAnotado(escalaId) : (yaAnotado.get(escalaId) ?? null);
  const pendientes = conocidas
    ? míos.filter(
        (fv) => !conocidas.has(llaveDeAnotacion(fv.fieldDefinitionId, cuandoSeTocó(fv))),
      )
    : míos;

  if (pendientes.length === 0) {
    guardarMarca(escalaId, marcaMasAlta(candidatos, marca));
    return 0;
  }

  /*
   * Ni una fila repetida dentro de la misma tanda.
   *
   * La marca de agua y la pregunta al servidor comparan con lo que YA está
   * anotado, pero no miran la tanda contra sí misma: si `valores` trae dos
   * veces el mismo campo con el mismo instante, salen dos filas idénticas de
   * un solo `insert`, y entonces no hay marca que lo pare.
   *
   * Pasó en la W61701 del 22/12/2026: la bodega 2 de proa quedó dos veces con
   * «16BY» y el mismo `anotado_en` al milisegundo. Una sola de las 33 filas,
   * pero es la misma clase de duplicado que la fase 2 vino a cerrar.
   *
   * Campo más instante es la identidad de una anotación —es la llave con la
   * que se pregunta al servidor—, así que dos con la misma llave son la misma
   * escritura. Se queda la última.
   */
  const unaPorLlave = new Map<string, FieldValue>();
  for (const fv of pendientes) {
    unaPorLlave.set(llaveDeAnotacion(fv.fieldDefinitionId, cuandoSeTocó(fv)), fv);
  }

  const dispositivo = nombreDelAparato();
  const filas: AnotacionNueva[] = [...unaPorLlave.values()].map((fv) => ({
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
    /*
     * `upsert` con `ignoreDuplicates`, NO `insert`.
     *
     * Esto es lo que hace que el índice único de la base se pueda crear sin
     * romper nada. Con un `insert` pelado, una sola fila que ya estuviera
     * tumbaría la inserción ENTERA —en Postgres o entran todas o ninguna—, la
     * marca no avanzaría, y las filas nuevas de esa misma tanda no entrarían
     * nunca: un atasco permanente provocado justo por la protección.
     *
     * Así se traduce a `on conflict do nothing`: las que ya están se ignoran,
     * las nuevas entran, y la tabla sigue sin necesitar permiso de UPDATE
     * porque no actualiza nada.
     */
    const { error } = await supabase
      .from('anotaciones')
      .upsert(filas, { onConflict: 'escala_id,campo,anotado_en', ignoreDuplicates: true });
    if (error) return 0;
  } catch {
    return 0;
  }

  // Lo recién anotado pasa a estar «ya anotado» sin volver a preguntar.
  if (conocidas) {
    for (const fv of pendientes) {
      conocidas.add(llaveDeAnotacion(fv.fieldDefinitionId, cuandoSeTocó(fv)));
    }
  }

  guardarMarca(escalaId, marcaMasAlta(candidatos, marca));
  return filas.length;
}
