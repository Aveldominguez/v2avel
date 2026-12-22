/**
 * Las horas, en el registro por bloques. Fase 3 de `PLAN_POR_BLOQUES.md`.
 *
 * Por qué hace falta un módulo entero para esto.
 *
 * Las bodegas lo tenían fácil: cada bodega ya era un `FieldValue`, con su
 * `updatedAt` y su `updatedBy`. O sea que la fase 1 pudo anotarlas tal cual,
 * sin inventarse nada.
 *
 * Las horas no. `times` es un objeto plano de unas noventa claves que **se
 * reescribe entero** en cada guardado y donde **ninguna hora sabe cuándo se
 * escribió**. No hay `updatedAt` por hora: sólo está el valor. Y sin el cuándo
 * no hay registro posible, porque lo que decide qué vale es `anotado_en`.
 *
 * Así que el cuándo hay que averiguarlo, y la única manera honesta es
 * comparar: se recuerda qué valía cada hora la última vez que se miró, y
 * cuando cambia se sella con la hora de ahora. Eso es `MemoriaDeTiempos`.
 *
 * Lo que sale de aquí son `FieldValue` normales y corrientes, con el id
 * `tiempos.<clave>`. Eso es a propósito: así todo lo que ya existe —la marca
 * de agua, la pregunta al servidor para no repetir, el filtro de no firmar lo
 * ajeno, el cotejo— funciona con las horas sin tocar una línea.
 *
 * ## Lo que este módulo NO resuelve, y hay que decirlo
 *
 * La memoria es **de este aparato**. Un cambio que yo veo puede haberlo hecho
 * otra persona, y aquí se firmaría con mi nombre. Hoy da igual: el RLS no deja
 * a nadie entrar en la escala de otro, así que todo lo que cambia lo he
 * cambiado yo. **Pero el día que la fase 5 abra la lectura, esto se queda
 * corto** y las horas necesitarán autoría de verdad, como la tienen ya los
 * campos. Queda escrito aquí para que no se descubra tarde.
 *
 * Lo mismo que pasó el 21/12 con las bodegas: el fallo de firmar el trabajo de
 * otro sólo apareció cuando hubo dos aparatos. Aquí ya se sabe de antemano.
 */
import type { FieldValue, TurnaroundTimes, TimeFieldConfig } from '@/types/turnaround';

/** Todas las horas se anotan con este prefijo, y nada más lo usa. */
export const PREFIJO = 'tiempos.';

export const campoDeTiempo = (clave: string): string => `${PREFIJO}${clave}`;

export const esCampoDeTiempo = (campo: string): boolean => campo.startsWith(PREFIJO);

/** La clave de `times` que hay detrás de un campo, o null si no es de aquí. */
export const claveDelCampo = (campo: string): string | null =>
  esCampoDeTiempo(campo) ? campo.slice(PREFIJO.length) : null;

/**
 * Qué valía cada hora la última vez que se miró, y cuándo se la vio así.
 *
 * `v` es el texto del valor y `t` el instante en que se vio cambiar. Mientras
 * el valor no cambie, `t` se queda quieto: eso es lo que hace que la marca de
 * agua no reenvíe en cada guardado lo que ya está anotado.
 */
export type MemoriaDeTiempos = Record<string, { v: string; t: number }>;

/**
 * El valor de una hora, como texto.
 *
 * `times` mezcla horas, textos, números y síes/noes en el mismo objeto, y el
 * registro guarda texto. Un booleano marcado se escribe «sí» y no `true`
 * porque esto se lee en pantalla y en el PDF.
 *
 * UNA CASILLA SIN MARCAR NO ES UN DATO, y por eso `false` sale vacío.
 *
 * Se vio en la W61701 del 22/12/2026, la primera escala real con esto
 * encendido: la primera pasada dejó seis filas que no decían nada —avi de
 * llegada «no», avi de salida «no», acu «no», asu «no», correo «no», cargo
 * «no»— porque en una escala normal esas casillas nacen apagadas y nadie las
 * toca. Anotar eso es llenar el registro de ruido en cada escala.
 *
 * Y no se pierde nada: `false` se trata igual que una hora borrada. Si estaba
 * marcada y se desmarca, la fila sale con el valor vacío, que es exactamente
 * lo que significa «ya no». Lo que no deja fila es lo que nunca estuvo.
 */
export const textoDeTiempo = (valor: unknown): string => {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'boolean') return valor ? 'sí' : '';
  if (typeof valor === 'number') return Number.isFinite(valor) ? String(valor) : '';
  if (typeof valor === 'string') return valor.trim();
  return '';
};

/**
 * Qué claves de `times` son horas de verdad.
 *
 * Importa acotarlo: `times` acabó siendo el cajón de sastre de la escala y ahí
 * dentro viven también los equipos, el personal, la meteo, las bodegas y las
 * urls de los adjuntos. Anotar eso aquí sería meter cuatro bloques en uno.
 *
 * La lista buena es la que ya usa la pantalla para pintar la rejilla
 * (`getEscalaTimeFields`), y depende de la aerolínea. Se le añaden los
 * `countKey`, que son el recuento que acompaña a un sí/no (cuerdas, aros) y
 * que viven en otra clave.
 */
/**
 * Los muelles de más, que no están en ninguna rejilla.
 *
 * 2ª, 3ª y 4ª Muelle no los lista ningún selector: la pantalla los añade
 * sobre la marcha con el botón «+» que cuelga de 1ª Muelle. Como nadie los
 * declara, el registro tampoco los veía: la W61701 del 22/12/2026 tiene 2ª
 * Muelle a las 10:17 y 3ª a las 10:24, y ninguna de las dos dejó fila.
 *
 * Van colgados de `dock1`, igual que en la pantalla: donde se pide el primer
 * muelle se piden todos. Si no se ha usado ninguno no pasa nada, porque una
 * hora sin valor y sin pasado no se anota.
 *
 * OJO: el PDF arrastra este mismo hueco —también pide la rejilla y tampoco
 * recibe estos tres—, pero eso se arregla en su sitio, no aquí.
 */
const MUELLES_DE_MAS: Record<string, readonly string[]> = {
  dock1: ['dock2', 'dock3', 'dock4'],
};

/**
 * Las que no cuelgan de ninguna otra: se piden siempre.
 *
 * `pushBackTime` (Fin Push Back) no sale de la rejilla tampoco. La pantalla
 * lo añade con `getPushBackField()`, una función suelta que ningún selector
 * llama. Se descubrió el 22/12/2026 en la W9001 de prueba: la hora estaba en
 * la escala —`pushBackTime: "10:30"`— y en el registro no había fila.
 *
 * Es exactamente el mismo agujero que el de los muelles, y por eso se tapa
 * igual. La diferencia es que no hay una clave de la que colgarlo: no existe
 * un «1ª Push Back». Se pide siempre y ya está; si la escala no lo usa, la
 * hora está vacía y sin pasado, y una hora así no se anota.
 */
const SIEMPRE: readonly string[] = ['pushBackTime'];

export function clavesDeTiempos(
  campos: readonly Pick<TimeFieldConfig, 'key' | 'countKey'>[],
): string[] {
  const vistas = new Set<string>(SIEMPRE);
  for (const c of campos) {
    if (c.key) {
      vistas.add(String(c.key));
      for (const extra of MUELLES_DE_MAS[String(c.key)] ?? []) vistas.add(extra);
    }
    if (c.countKey) vistas.add(String(c.countKey));
  }
  return [...vistas];
}

export interface CambiosDeTiempos {
  /** Las horas conocidas, listas para `registrarAnotaciones`. */
  valores: FieldValue[];
  /** La memoria al día, para guardarla y comparar la próxima vez. */
  memoria: MemoriaDeTiempos;
  /** Cuántas cambiaron en esta pasada. Para el diario y las pruebas. */
  cambiadas: number;
}

/**
 * Compara las horas de ahora con las de la última vez.
 *
 * Devuelve **todas** las horas conocidas, cada una con el instante en que se
 * la vio cambiar por última vez — no sólo las que acaban de cambiar. De
 * filtrar ya se encarga la marca de agua de `anotaciones.ts`, que es la que
 * sabe hasta dónde se anotó, y así hay un solo sitio que lo decida.
 *
 * Una hora que se **borra** sí se anota, con el valor vacío. Si no, el
 * registro seguiría enseñando una hora que el agente quitó a propósito, y
 * borrar una hora mal apuntada es media faena del turno.
 *
 * Una hora que nunca ha tenido valor no se anota: no hay nada que contar, y
 * serían ochenta filas vacías por escala.
 */
export function cambiosDeTiempos(
  times: Partial<TurnaroundTimes> | null | undefined,
  campos: readonly Pick<TimeFieldConfig, 'key' | 'countKey'>[],
  memoria: MemoriaDeTiempos,
  ahora: number,
  yo: string,
): CambiosDeTiempos {
  const valores: FieldValue[] = [];
  const siguiente: MemoriaDeTiempos = {};
  let cambiadas = 0;

  for (const clave of clavesDeTiempos(campos)) {
    const campo = campoDeTiempo(clave);
    const texto = textoDeTiempo((times ?? {})[clave as keyof TurnaroundTimes]);
    const antes = memoria[campo];

    // Nunca tuvo valor y sigue sin tenerlo: no existe para el registro.
    if (!antes && !texto) continue;

    const cuando = antes && antes.v === texto ? antes.t : ahora;
    if (!antes || antes.v !== texto) cambiadas += 1;

    siguiente[campo] = { v: texto, t: cuando };
    valores.push({
      fieldDefinitionId: campo,
      value: texto,
      updatedAt: new Date(cuando),
      updatedBy: yo,
    });
  }

  // Las que ya no están en la lista de la aerolínea se conservan: cambiar de
  // modelo de avión a media escala no puede borrar del registro una hora que
  // se apuntó cuando sí se pedía.
  for (const [campo, dato] of Object.entries(memoria)) {
    if (siguiente[campo]) continue;
    siguiente[campo] = dato;
    valores.push({
      fieldDefinitionId: campo,
      value: dato.v,
      updatedAt: new Date(dato.t),
      updatedBy: yo,
    });
  }

  return { valores, memoria: siguiente, cambiadas };
}

/* ------------------------------------------------------------------ */
/* La memoria, en el almacén del móvil                                  */
/* ------------------------------------------------------------------ */

export const CLAVE = (escalaId: string): string => `v2avel.tiempos.${escalaId}`;

/**
 * Cuántas horas se guardan como mucho de una escala.
 *
 * El almacén del móvil se llena, y cuando se llena fallan cosas que no tienen
 * nada que ver (ver `turnaroundDraft.ts`). Noventa claves son de sobra para
 * cualquier aerolínea; el tope está para que un dato raro no engorde esto sin
 * fin.
 */
export const TOPE_DE_CLAVES = 150;

export function leerMemoria(escalaId: string): MemoriaDeTiempos {
  try {
    const crudo = localStorage.getItem(CLAVE(escalaId));
    if (!crudo) return {};
    const leído: unknown = JSON.parse(crudo);
    if (!leído || typeof leído !== 'object' || Array.isArray(leído)) return {};
    const limpia: MemoriaDeTiempos = {};
    for (const [campo, dato] of Object.entries(leído as Record<string, unknown>)) {
      if (!dato || typeof dato !== 'object') continue;
      const { v, t } = dato as { v?: unknown; t?: unknown };
      if (typeof v !== 'string') continue;
      if (typeof t !== 'number' || !Number.isFinite(t) || t <= 0) continue;
      /*
       * Un «no» guardado por la v4.942 vale lo mismo que vacío.
       *
       * Aquella versión escribía «no» en las casillas sin marcar. Si ahora se
       * leyera tal cual, la próxima pasada vería «no» → «» como un cambio y
       * dejaría una fila de borrado por cada casilla que nadie ha tocado:
       * seis más en cada escala que ya pasó por la v4.942, justo el ruido que
       * se viene a quitar.
       *
       * Se puede normalizar sin miedo porque en esta rejilla «no» no es el
       * valor de nada: las claves son horas, síes/noes y recuentos, y desde
       * esta versión un sí/no sólo escribe «sí» o nada.
       */
      limpia[campo] = { v: v === 'no' ? '' : v, t };
    }
    return limpia;
  } catch {
    // Almacén bloqueado o JSON a medias: se empieza de cero, que es peor
    // (reanota) pero nunca pierde nada.
    return {};
  }
}

export function guardarMemoria(escalaId: string, memoria: MemoriaDeTiempos): void {
  try {
    const campos = Object.keys(memoria);
    const recortada = campos.length <= TOPE_DE_CLAVES
      ? memoria
      : Object.fromEntries(
          // Si hay que recortar, se tiran las más viejas: lo último que se
          // tocó es lo que todavía puede estar sin anotar.
          campos
            .sort((a, b) => memoria[b].t - memoria[a].t)
            .slice(0, TOPE_DE_CLAVES)
            .map((c) => [c, memoria[c]]),
        );
    localStorage.setItem(CLAVE(escalaId), JSON.stringify(recortada));
  } catch { /* almacén lleno: en el próximo guardado se vuelve a intentar */ }
}

export function olvidarMemoria(escalaId: string): void {
  try { localStorage.removeItem(CLAVE(escalaId)); } catch { /* nada que hacer */ }
}
