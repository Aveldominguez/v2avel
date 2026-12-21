/**
 * Pintar bodegas desde el registro.
 *
 * Fase 2 de PLAN_POR_BLOQUES.md. La fase 1 dejó el registro escrito y
 * comprobado campo por campo; aquí se lee por primera vez, en un solo bloque y
 * detrás de interruptor.
 *
 * La regla, que es toda la fase en una línea: **la anotación sólo gana si es
 * más nueva que lo que hay en pantalla**. Nunca al revés. Lo que el agente
 * acaba de teclear y todavía no se ha anotado es más nuevo que cualquier
 * anotación anterior, así que no se lo pisa nada. Esto no es una precaución
 * teórica: el canal en vivo puede traer una fila en mitad de una palabra.
 *
 * Y por eso se compara con `>` y no con `>=`: la anotación de un campo y el
 * `updatedAt` de ese mismo campo llevan la MISMA hora, porque salen del mismo
 * toque. Con `>=` cada campo propio se repintaría desde el servidor sin
 * motivo; con `>` empata y se queda el de pantalla, que es idéntico.
 *
 * La firma (el nombre al lado del valor) sale sólo cuando se cumplen las dos
 * cosas: que el valor de pantalla venga del registro, y que lo escribiera otra
 * persona. Poner el nombre de un compañero al lado de un valor que ya se ha
 * sobrescrito sería mentir sobre quién ha cargado ese avión.
 */
import { valoresVigentes, type AnotacionLeida } from '@/utils/cotejarAnotaciones';
import { cuandoSeTocó } from '@/lib/anotaciones';
import type { FieldValue } from '@/types/turnaround';

export interface AnotacionDeBodega extends AnotacionLeida {
  autor_id?: string | null;
}

export interface BodegasMezcladas {
  /** Los valores a pintar: los de pantalla, con los del registro que ganen. */
  valores: FieldValue[];
  /** Campo → nombre de quien lo escribió, sólo si es de otra persona. */
  firmas: Map<string, string>;
  /** Cuántos campos se pintan desde el registro y no desde el JSON. */
  delRegistro: number;
}

/** El valor vigente de cada campo del registro, con su autor. */
export const vigentesDeBodega = (
  anotaciones: AnotacionDeBodega[],
): Map<string, AnotacionDeBodega> => valoresVigentes(anotaciones);

const cuandoSeAnotó = (a: AnotacionDeBodega): number => {
  const t = Date.parse(a.anotado_en);
  return Number.isFinite(t) ? t : 0;
};

const nombreDe = (a: AnotacionDeBodega): string => a.autor_nombre?.trim() || 'otra persona';

/**
 * Mezcla lo que hay en pantalla con lo que dice el registro.
 *
 * No muta nada: devuelve una lista nueva. Los campos que el registro no
 * conoce se quedan tal cual, y los que sólo existen en el registro —porque los
 * rellenó otro móvil y este nunca los tocó— se añaden al final.
 */
export function mezclarConElRegistro(
  valores: FieldValue[],
  vigentes: Map<string, AnotacionDeBodega>,
  yo: string | undefined,
): BodegasMezcladas {
  const firmas = new Map<string, string>();
  let delRegistro = 0;

  const firmar = (a: AnotacionDeBodega) => {
    if (a.autor_id && a.autor_id !== yo) firmas.set(a.campo, nombreDe(a));
  };

  const mezclados = valores.map((fv) => {
    const anotado = vigentes.get(fv.fieldDefinitionId);
    if (!anotado) return fv;
    if (cuandoSeAnotó(anotado) <= cuandoSeTocó(fv)) return fv;

    delRegistro += 1;
    firmar(anotado);
    return {
      ...fv,
      value: anotado.valor,
      updatedAt: new Date(cuandoSeAnotó(anotado)),
      updatedBy: anotado.autor_id ?? fv.updatedBy,
    } satisfies FieldValue;
  });

  const conocidos = new Set(valores.map((fv) => fv.fieldDefinitionId));
  for (const [campo, anotado] of vigentes) {
    if (conocidos.has(campo)) continue;
    delRegistro += 1;
    firmar(anotado);
    mezclados.push({
      fieldDefinitionId: campo,
      value: anotado.valor,
      updatedAt: new Date(cuandoSeAnotó(anotado)),
      updatedBy: anotado.autor_id ?? undefined,
    });
  }

  return { valores: mezclados, firmas, delRegistro };
}
