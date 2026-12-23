/**
 * Los campos que cuelgan de otro y que ninguna rejilla declara.
 *
 * La pantalla tiene varios botones «+» que añaden campos sobre la marcha: el
 * 2º, 3º y 4º Muelle cuelgan de 1ª Muelle, las jardineras 2ª a 6ª de la 1ª, las
 * ristras de Amazon de la 1ª Maleta, y las reediciones de la LIR de la primera
 * recepción. Ninguno de esos campos sale de `getEscalaTimeFields`, porque no
 * están en ninguna lista: los inventa la pantalla al pulsar el botón.
 *
 * El resultado fue que cada salida se enteró de unos y no de otros, y ninguna
 * de las tres los tenía todos:
 *
 *   | familia              | escalas | registro | PDF | Control Rampa |
 *   | Muelles 2ª-4ª        |     264 |    sí    | NO  |      NO       |
 *   | Jardineras 2ª-6ª     |       9 |    NO    | sí  |      sí       |
 *   | Ristras 2ª-4ª        |       - |    NO    | sí  |      NO       |
 *   | Reediciones de LIR   |      13 |    NO    | sí  |      sí       |
 *   | Recuentos (countKey) |       7 |    sí    | NO  |      NO       |
 *
 * Medido el 23/12/2026 sobre las 1.595 escalas de producción. Doscientas
 * sesenta y cuatro escalas tenían una hora de 2º Muelle que no ha salido nunca
 * en un documento.
 *
 * Por eso esto vive en un solo sitio. Añadir un botón «+» nuevo es añadirlo
 * aquí, y las tres salidas se enteran a la vez. Es la misma razón por la que
 * el PDF dejó de tener su propia lista de campos y pasó a llamar a
 * `getEscalaTimeFields`: dos listas que deben decir lo mismo acaban diciendo
 * cosas distintas.
 */
import {
  TIME_FIELD_FALLBACK_LABELS,
  type AirlineCode,
  type TimeFieldConfig,
} from '@/types/turnaround';
import { LIR_EXTRA_KEYS, lirEditionLabel } from '@/utils/lirEditions';

export interface CampoColgado {
  key: string;
  label: string;
}

/** De qué campo cuelga cada familia, y con qué claves. */
const MUELLES = ['dock2', 'dock3', 'dock4'] as const;
const JARDINERAS = ['bus2', 'bus3', 'bus4', 'bus5', 'bus6'] as const;
const RISTRAS = ['ristra2', 'ristra3', 'ristra4'] as const;

/**
 * «2ª Muelle» en casi todas; «2ª Ristra» en FedEx y Amazon, que es como lo
 * llaman en rampa y como lo pinta la pantalla.
 */
export const etiquetaDeMuelle = (airline: AirlineCode, numero: number): string => {
  const termino = (airline === 'FEDEX' || airline === 'AMAZON') ? 'Ristra' : 'Muelle';
  return `${numero}ª ${termino}`;
};

const etiquetaSuelta = (clave: string): string =>
  TIME_FIELD_FALLBACK_LABELS[clave] ?? clave;

/**
 * Las claves que cuelgan de un campo, sin mirar la aerolínea.
 *
 * Para el registro, que sólo necesita saber QUÉ horas vigilar. Pedir de más no
 * hace daño: una hora vacía y sin pasado no se anota, así que preguntar por
 * `ristra2` en un vuelo de Wizz no deja ninguna fila.
 */
export function clavesQueCuelgan(
  campo: Pick<TimeFieldConfig, 'key' | 'countKey'> & { type?: TimeFieldConfig['type'] },
): string[] {
  const clave = String(campo.key ?? '');
  const fuera: string[] = [];
  if (campo.countKey) fuera.push(String(campo.countKey));
  if (clave === 'dock1') fuera.push(...MUELLES);
  if (clave === 'busArrival') fuera.push(...JARDINERAS);
  if (clave === 'firstBag') fuera.push(...RISTRAS);
  if (clave === 'lirReception') fuera.push(...LIR_EXTRA_KEYS);
  /*
   * El ACU no es un sí/no pelado: cuando se marca, la pantalla abre además
   * los datos del equipo y las horas de puesta y retirada. Ninguna de las
   * tres está en la rejilla, así que ni el registro ni el PDF las veían.
   *
   * El sí/no con texto (el ASU, por ejemplo) guarda lo tecleado en su
   * `...Data`, que tampoco estaba declarado en ninguna parte. Es texto y no
   * una hora, pero lo escribe el agente y por tanto va al registro: si
   * alguien lo cambia, tiene que quedar dicho quién y cuándo.
   */
  if (campo.type === 'acu') fuera.push(`${clave}Data`, `${clave}Start`, `${clave}End`);
  if (campo.type === 'boolean-text') fuera.push(`${clave}Data`);
  return fuera;
}

/**
 * Lo mismo, con su etiqueta, para las salidas que imprimen filas.
 *
 * Aquí la aerolínea sí importa: las ristras son sólo de Amazon, y los muelles
 * cambian de nombre en FedEx y Amazon.
 */
export function camposQueCuelgan(
  campo: Pick<TimeFieldConfig, 'key' | 'label' | 'countKey'> & { type?: TimeFieldConfig['type'] },
  airline: AirlineCode,
): CampoColgado[] {
  const clave = String(campo.key ?? '');
  const fuera: CampoColgado[] = [];

  if (campo.type === 'acu') {
    /*
     * Las etiquetas son las mismas que pone la pantalla: «ACU Inicio» y «ACU
     * Retirada». Los datos del equipo los imprime la propia fila del ACU,
     * como hace el sí/no con texto, así que aquí sólo van las dos horas.
     */
    fuera.push(
      { key: `${clave}Start`, label: `${campo.label} Inicio` },
      { key: `${clave}End`, label: `${campo.label} Retirada` },
    );
  }

  if (campo.countKey) {
    fuera.push({
      key: String(campo.countKey),
      label: etiquetaSuelta(String(campo.countKey)),
    });
  }
  if (clave === 'dock1') {
    MUELLES.forEach((k, i) => fuera.push({ key: k, label: etiquetaDeMuelle(airline, i + 2) }));
  }
  if (clave === 'busArrival') {
    /*
     * Las jardineras NO están en `TIME_FIELD_FALLBACK_LABELS` —sólo como
     * comentario del tipo—, así que su etiqueta se arma aquí. Si se dejara al
     * mapa, el PDF imprimiría «bus2».
     */
    JARDINERAS.forEach((k, i) => fuera.push({ key: k, label: `${i + 2}ª Jardinera` }));
  }
  if (clave === 'firstBag' && airline === 'AMAZON') {
    RISTRAS.forEach((k, i) => fuera.push({ key: k, label: `Envío ${i + 2}ª Ristra` }));
  }
  if (clave === 'lirReception') {
    LIR_EXTRA_KEYS.forEach((k, i) => fuera.push({ key: k, label: lirEditionLabel(i + 2) }));
  }
  return fuera;
}
