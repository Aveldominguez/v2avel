/**
 * ¿Dicen lo mismo el JSON de siempre y el registro nuevo?
 *
 * La fase 1 de PLAN_POR_BLOQUES.md escribe las dos cosas en paralelo, y no se
 * cierra hasta que se compruebe con datos reales que coinciden campo por campo.
 * Sin esto, la fase 2 leería de una tabla que nadie ha verificado nunca.
 *
 * El valor que vale de un campo es el de la anotación más reciente POR LA HORA
 * DEL MÓVIL (`anotado_en`), no por cuándo llegó al servidor: con la cola sin
 * conexión pueden ir horas de diferencia, y lo que el agente escribió después
 * es lo que manda.
 */

export interface AnotacionLeida {
  campo: string;
  valor: string;
  anotado_en: string;
  autor_nombre?: string | null;
}

export interface CampoDelJson {
  fieldDefinitionId: string;
  value: string;
}

export type Motivo = 'falta-anotacion' | 'valor-distinto' | 'sobra-anotacion';

export interface Discrepancia {
  campo: string;
  motivo: Motivo;
  enElJson?: string;
  enElRegistro?: string;
}

/**
 * El valor vigente de cada campo según el registro.
 *
 * Genérica para que quien lea más columnas que el cotejo (el autor, por
 * ejemplo) no las pierda por el camino: «la más reciente gana» se escribe una
 * sola vez y la usan los dos.
 */
export function valoresVigentes<T extends AnotacionLeida>(anotaciones: T[]): Map<string, T> {
  const porCampo = new Map<string, T>();
  for (const a of anotaciones) {
    const hay = porCampo.get(a.campo);
    if (!hay || Date.parse(a.anotado_en) > Date.parse(hay.anotado_en)) {
      porCampo.set(a.campo, a);
    }
  }
  return porCampo;
}

/**
 * Compara las dos escrituras.
 *
 * Un campo vacío en el JSON y sin anotación no es discrepancia: nunca se tocó.
 * Lo que sí lo es: que el JSON tenga algo escrito y el registro no sepa nada,
 * que los dos digan cosas distintas, o que el registro tenga un campo que el
 * JSON ya no tiene.
 */
export function cotejar(
  delJson: CampoDelJson[],
  anotaciones: AnotacionLeida[],
): Discrepancia[] {
  const vigentes = valoresVigentes(anotaciones);
  const fallos: Discrepancia[] = [];
  const vistos = new Set<string>();

  for (const campo of delJson) {
    const id = campo.fieldDefinitionId;
    vistos.add(id);
    const valor = campo.value ?? '';
    const anotado = vigentes.get(id);

    if (!anotado) {
      if (valor !== '') {
        fallos.push({ campo: id, motivo: 'falta-anotacion', enElJson: valor });
      }
      continue;
    }
    if (anotado.valor !== valor) {
      fallos.push({
        campo: id,
        motivo: 'valor-distinto',
        enElJson: valor,
        enElRegistro: anotado.valor,
      });
    }
  }

  for (const [id, anotado] of vigentes) {
    if (!vistos.has(id)) {
      fallos.push({ campo: id, motivo: 'sobra-anotacion', enElRegistro: anotado.valor });
    }
  }

  return fallos;
}

/** Una línea para leerlo de un vistazo. */
export function resumirCotejo(fallos: Discrepancia[], campos: number): string {
  if (fallos.length === 0) {
    return `las dos escrituras coinciden en los ${campos} campos`;
  }
  const porMotivo = new Map<Motivo, number>();
  for (const f of fallos) porMotivo.set(f.motivo, (porMotivo.get(f.motivo) ?? 0) + 1);
  const partes = [...porMotivo.entries()].map(([m, n]) => `${n} ${m}`);
  return `${fallos.length} de ${campos} campos no cuadran: ${partes.join(', ')}`;
}
