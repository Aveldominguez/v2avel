// Las escalas del día, listas para elegir de un vistazo.
//
// Sin dependencias: ni Supabase ni React, para poder probarlo entero. Quien
// llama se trae las filas de `scheduled_flights` y le pasa el resultado.
//
// Tres cosas de ARION que hay que tener en cuenta y que no son evidentes:
//
//  1. REPITE FILAS. Cada sincronización vuelve a guardar el vuelo, así que un
//     mismo vuelo aparece varias veces. Y no son copias idénticas: el parking
//     lo asigna ~1 h antes, de modo que la fila vieja lo tiene vacío y la nueva
//     puesto. Quedarse con la primera fila que venga enseña datos incompletos.
//
//  2. LA FECHA DE LA FILA MIENTE. `flight_date` es a veces el día en que se
//     sincronizó, no el día en que vuela el avión. El día de verdad está en la
//     hora programada (`sdt`), que viene como "DD/MM/YYYY HH:MM".
//
//  3. LA HORA BUENA ES LA ESTIMADA. Para una llegada, `edt` es la estimación
//     en vivo y `sdt` el horario de pizarra. Al operario le sirve la estimada:
//     es la hora a la que el avión va a estar de verdad en puerta.

import { normalizeFlightNumber } from './flightNumber';

/** Una fila de `scheduled_flights`, con lo que hace falta para la lista. */
export interface FilaArion {
  flight_number: string;
  departure_fn?: string | null;
  airline_code?: string | null;
  aircraft_type?: string | null;
  registration?: string | null;
  parking_code?: string | null;
  source_station?: string | null;
  sdt?: string | null;
  edt?: string | null;
  adt?: string | null;
  cancelled?: boolean | null;
  synced_at?: string | null;
  flight_date?: string | null;
}

/** Una escala ya lista para pintar en el selector. */
export interface EscalaDelDia {
  vuelo: string;
  vueloSalida: string | null;
  aerolinea: string | null;
  avion: string | null;
  matricula: string | null;
  parking: string | null;
  origen: string | null;
  /** Hora de llegada con la que se ordena. */
  llegada: Date | null;
  /** "14:25", o "--:--" si ARION no da ninguna hora. */
  horaTexto: string;
  /**
   * La hora de pizarra, SÓLO cuando se aparta de la estimada lo bastante como
   * para que merezca la pena enseñar las dos. Null el resto de las veces.
   */
  horaProgramada: string | null;
  /** Minutos de la estimada respecto a la de pizarra. Negativo = se adelanta. */
  desvioMin: number | null;
  cancelado: boolean;
  /** Ya ha aterrizado: ARION ha publicado la hora real. */
  aterrizado: boolean;
  /** El operario ya tiene una escala abierta de este vuelo. */
  yaTieneEscala: boolean;
}

/** "DD/MM/YYYY HH:MM" → Date. Null si no se puede leer. */
export const leerFechaArion = (val: string | null | undefined): Date | null => {
  if (!val) return null;
  const m = String(val).match(/(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/);
  if (!m) return null;
  const d = new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** yyyy-mm-dd → "DD/MM/YYYY", que es como lo escribe ARION. */
export const aFormatoArion = (dateISO: string): string => {
  const m = dateISO.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};

/**
 * ¿Esta fila es del día que se está mirando?
 *
 * Manda la hora programada, no `flight_date`: ésa es a veces el día en que se
 * sincronizó la fila. Si no hay hora programada, no queda otra que fiarse de
 * la fecha de la fila.
 */
export const esDelDia = (fila: FilaArion, dateISO: string): boolean => {
  const sdt = String(fila.sdt ?? '').trim();
  if (sdt) return sdt.startsWith(aFormatoArion(dateISO));
  return (fila.flight_date ?? '') === dateISO;
};

/**
 * A partir de cuántos minutos de diferencia se enseña también la hora de
 * pizarra.
 *
 * No es un número puesto a ojo: de los 113 vuelos del 18/12/2026, 97 tenían la
 * estimada distinta de la programada. Avisar de todas no dice nada. Y la mayor
 * parte de esas diferencias eran de menos de un cuarto de hora, que en rampa no
 * cambia nada de lo que uno hace. A partir de quince minutos sí: son 48 vuelos,
 * y en ésos saber las dos horas sirve para algo.
 */
export const DESVIO_VISIBLE_MIN = 15;

/** El primer valor con algo dentro. */
const primeroConAlgo = <T,>(valores: (T | null | undefined)[]): T | null => {
  for (const v of valores) {
    if (v === null || v === undefined) continue;
    if (typeof v === 'string' && v.trim() === '') continue;
    return v;
  }
  return null;
};

const horaDe = (d: Date | null): string =>
  d
    ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
    : '--:--';

/**
 * Junta las filas repetidas del mismo vuelo en una sola escala.
 *
 * El criterio: de la más reciente a la más vieja, y de cada campo se coge el
 * primer valor que traiga algo. Así el parking que ARION asignó hace diez
 * minutos no lo tapa la fila de esta mañana, que lo tenía vacío, y a la vez no
 * se pierde el modelo de avión que sólo venía en la fila vieja.
 */
export const juntarFilas = (filas: FilaArion[]): FilaArion | null => {
  if (filas.length === 0) return null;
  const orden = [...filas].sort((a, b) =>
    String(b.synced_at ?? '').localeCompare(String(a.synced_at ?? '')),
  );
  const campo = <K extends keyof FilaArion>(k: K) => primeroConAlgo(orden.map((f) => f[k]));
  return {
    flight_number: orden[0].flight_number,
    departure_fn: campo('departure_fn'),
    airline_code: campo('airline_code'),
    aircraft_type: campo('aircraft_type'),
    registration: campo('registration'),
    parking_code: campo('parking_code'),
    source_station: campo('source_station'),
    sdt: campo('sdt'),
    edt: campo('edt'),
    adt: campo('adt'),
    // Un vuelo cancelado lo sigue estando aunque una fila vieja dijera que no.
    cancelled: orden.some((f) => f.cancelled === true),
    synced_at: orden[0].synced_at,
    flight_date: campo('flight_date'),
  };
};

/**
 * De las filas crudas de ARION a la lista de escalas del día, sin repetidos.
 *
 * `vuelosConEscala` son los números de vuelo que el operario ya tiene abiertos,
 * para marcarlos. No se esconden: a veces hace falta volver a uno, y esconderlo
 * sólo hace que parezca que el vuelo no existe.
 */
export const escalasDelDia = (
  filas: FilaArion[],
  dateISO: string,
  vuelosConEscala: string[] = [],
): EscalaDelDia[] => {
  const yaAbiertos = new Set(vuelosConEscala.map(normalizeFlightNumber));

  // Una rotación = mismo vuelo a la misma hora de pizarra. Hay vuelos que
  // llegan dos veces al día y son dos escalas distintas.
  const grupos = new Map<string, FilaArion[]>();
  for (const fila of filas) {
    if (!esDelDia(fila, dateISO)) continue;
    const num = normalizeFlightNumber(String(fila.flight_number ?? ''));
    if (!num) continue;
    const clave = `${num}__${String(fila.sdt ?? '').trim()}`;
    const grupo = grupos.get(clave);
    if (grupo) grupo.push(fila);
    else grupos.set(clave, [fila]);
  }

  const salida: EscalaDelDia[] = [];
  for (const grupo of grupos.values()) {
    const f = juntarFilas(grupo);
    if (!f) continue;
    const estimada = leerFechaArion(f.edt);
    const programada = leerFechaArion(f.sdt);
    const llegada = estimada ?? programada;
    const desvioMin = estimada && programada
      ? Math.round((estimada.getTime() - programada.getTime()) / 60000)
      : null;
    salida.push({
      vuelo: normalizeFlightNumber(String(f.flight_number ?? '')),
      vueloSalida: f.departure_fn ? normalizeFlightNumber(String(f.departure_fn)) : null,
      aerolinea: f.airline_code ?? null,
      avion: f.aircraft_type ?? null,
      matricula: f.registration ?? null,
      parking: f.parking_code ? String(f.parking_code).replace(/\s+/g, '').toUpperCase() : null,
      origen: f.source_station ?? null,
      llegada,
      horaTexto: horaDe(llegada),
      horaProgramada:
        desvioMin !== null && Math.abs(desvioMin) >= DESVIO_VISIBLE_MIN
          ? horaDe(programada)
          : null,
      desvioMin,
      cancelado: f.cancelled === true,
      aterrizado: !!String(f.adt ?? '').trim(),
      yaTieneEscala: yaAbiertos.has(normalizeFlightNumber(String(f.flight_number ?? ''))),
    });
  }
  return salida;
};

/**
 * El orden con el que se abre el selector.
 *
 * Por hora de llegada, pero empezando por la que viene ahora: primero lo que
 * está por llegar de aquí en adelante, en orden, y debajo lo ya llegado, de lo
 * más reciente a lo más antiguo. Es el orden en que el operario lo necesita —
 * el avión que tiene encima está arriba del todo, sin desplazarse— y dentro de
 * cada mitad sigue siendo cronológico, que es lo que pidió.
 *
 * Se da margen hacia atrás porque una escala se empieza con el avión ya en
 * puerta: un vuelo que aterrizó hace media hora sigue siendo trabajo de ahora,
 * no historia.
 */
export const MARGEN_ATRAS_MS = 45 * 60 * 1000;

export const ordenarParaElegir = (
  escalas: EscalaDelDia[],
  ahora: Date = new Date(),
): EscalaDelDia[] => {
  const t = ahora.getTime();
  const sinHora = escalas.filter((e) => !e.llegada);

  const conHora = escalas.filter((e) => e.llegada);
  const porDelante = conHora
    .filter((e) => e.llegada!.getTime() >= t - MARGEN_ATRAS_MS)
    .sort((a, b) => a.llegada!.getTime() - b.llegada!.getTime());
  const pasadas = conHora
    .filter((e) => e.llegada!.getTime() < t - MARGEN_ATRAS_MS)
    .sort((a, b) => b.llegada!.getTime() - a.llegada!.getTime());

  // Las que ARION deja sin hora van al final: no se puede situarlas, y arriba
  // sólo estorbarían a las que sí tienen.
  return [...porDelante, ...pasadas, ...sinHora];
};

/** Filtro de texto: número de vuelo, matrícula, parking u origen. */
export const filtrarEscalas = (escalas: EscalaDelDia[], texto: string): EscalaDelDia[] => {
  const q = texto.trim().replace(/\s+/g, '').toUpperCase();
  if (!q) return escalas;
  const qNum = normalizeFlightNumber(q);
  return escalas.filter((e) =>
    [e.vuelo, normalizeFlightNumber(e.vuelo), e.vueloSalida ?? '', e.matricula ?? '', e.parking ?? '', e.origen ?? '']
      .some((campo) => String(campo).replace(/\s+/g, '').toUpperCase().includes(q) ||
        normalizeFlightNumber(String(campo)).includes(qNum)),
  );
};
