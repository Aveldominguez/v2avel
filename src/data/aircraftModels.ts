import { AirlineCode } from '@/types/turnaround';
import { getCatalogSnapshot } from '@/lib/catalogStore';

export interface AircraftModelConfig {
  model: string;
  label: string;
  turnaroundMinutes: number;
  cleaningMinutes?: number;
}

export const AIRCRAFT_MODELS: Record<string, AircraftModelConfig[]> = {
  A_JET: [
    { model: 'A320', label: 'A320', turnaroundMinutes: 45 },
    { model: 'A321', label: 'A321', turnaroundMinutes: 50 },
    { model: '737-800', label: '737-800', turnaroundMinutes: 45 },
    // ARION lo programa a 60, y la escala más rápida de verdad son 60 clavados.
    { model: '737_MAX', label: '737 Max', turnaroundMinutes: 60 },
    { model: 'A320_AIRBALTIC', label: 'A320 airBaltic', turnaroundMinutes: 45 },
  ],
  AEGEAN: [
    { model: 'A320', label: 'A320', turnaroundMinutes: 50, cleaningMinutes: 12 },
    { model: 'A321', label: 'A321', turnaroundMinutes: 55, cleaningMinutes: 15 },
    // Sin cinta corrediza: se carga maleta a maleta. El tiempo de escala queda
    // igual que el del A321 normal porque NADIE LO HA DICHO todavía; no se
    // inventa, que es la cuenta atrás que ve el agente en plataforma.
    { model: 'A321_GRANEL', label: 'A321 Granel', turnaroundMinutes: 55, cleaningMinutes: 15 },
  ],
  TAP: [
    { model: 'EMB90', label: 'EMB90', turnaroundMinutes: 45 },
    { model: 'EMB95', label: 'EMB95', turnaroundMinutes: 45 },
    { model: 'A319', label: 'A319', turnaroundMinutes: 45 },
    { model: 'A320', label: 'A320', turnaroundMinutes: 45 },
    { model: 'A321', label: 'A321', turnaroundMinutes: 50, cleaningMinutes: 5 },
    { model: '321_GRANEL', label: '321 Granel', turnaroundMinutes: 45 },
  ],
  AIR_CANADA: [
    { model: 'A333', label: 'A333', turnaroundMinutes: 90 },
    { model: 'B777', label: 'B777', turnaroundMinutes: 85 },
    { model: '787-800', label: '787-800', turnaroundMinutes: 85, cleaningMinutes: 25 },
    { model: '787-900', label: '787-900', turnaroundMinutes: 95, cleaningMinutes: 25 },
  ],
  AIR_CANADA_CARGO: [
    { model: 'A333', label: 'A333', turnaroundMinutes: 90 },
    { model: 'B777', label: 'B777', turnaroundMinutes: 85 },
    { model: '787-800', label: '787-800', turnaroundMinutes: 85, cleaningMinutes: 25 },
    { model: '787-900', label: '787-900', turnaroundMinutes: 95, cleaningMinutes: 25 },
  ],
  WESTJET: [
    { model: '737-800', label: '737-800', turnaroundMinutes: 45 },
  ],
  TRANSAVIA: [
    { model: 'A320', label: 'A320', turnaroundMinutes: 45 },
    { model: 'A321', label: 'A321', turnaroundMinutes: 50 },
    { model: '737-800', label: '737-800', turnaroundMinutes: 45 },
    { model: 'A320_AIRBALTIC', label: 'A320 airBaltic', turnaroundMinutes: 45 },
  ],
  ALBASTAR: [
    { model: 'B737', label: 'B737', turnaroundMinutes: 50 },
  ],
  ICELANDAIR: [
    { model: 'A320', label: 'A320', turnaroundMinutes: 50 },
  ],
  WIZZ: [
    { model: 'A320', label: 'A320', turnaroundMinutes: 40 },
    { model: 'A321', label: 'A321', turnaroundMinutes: 45 },
    { model: 'A321_XLR', label: 'A321 XLR', turnaroundMinutes: 45 },
    // La hoja lo llama B738 y le pone 45, corregido a bolígrafo.
    { model: 'B737', label: 'B737', turnaroundMinutes: 45 },
  ],
  DAN_AIR: [
    { model: 'A320', label: 'A320', turnaroundMinutes: 40 },
    { model: 'A321', label: 'A321', turnaroundMinutes: 45 },
  ],
  AIR_MALTA: [
    { model: 'A320', label: 'A320', turnaroundMinutes: 45 },
  ],
  EUROWINGS: [
    // El A319 se queda en 40: es lo que programa ARION y encaja con la escala
    // más rápida real (37). El A320 sube a 45, que es lo programado, porque
    // con 40 quedaba por debajo de su más rápida (41).
    { model: 'A319', label: 'A319', turnaroundMinutes: 40 },
    { model: 'A320', label: 'A320', turnaroundMinutes: 45 },
    { model: 'A321', label: 'A321', turnaroundMinutes: 45 },
  ],
  CROATIA: [
    /*
     * 60, y NO 85 como estuvo del 12 al 24/12/2026.
     *
     * El 85 salió de que ARION la programa a 90, pero eso es sólo el horario
     * de invierno: hasta el 24/10 el mismo OU372 iba a 40, 50 y 60. Los 90 son
     * holgura del horario, no lo que tarda el avión, que ha llegado a salir en
     * 62. Y pasarse es lo peligroso: el 09/11 calzó a las 11:51 y se fue a las
     * 12:59, y con 85 la app habría esperado la salida a las 13:16.
     */
    { model: 'A220-300', label: 'A220-300', turnaroundMinutes: 60 },
  ],
  AIR_EST: [
    { model: '340F', label: 'SAAB 340F', turnaroundMinutes: 60 },
  ],
  /*
   * Cargueras. Los modelos de Atlas salen de su histórico real en ARION:
   * 74Y (747-400F) y 76F (767F). De BBN y CMA CGM no hay ni un vuelo en el
   * histórico, así que van con el genérico hasta que aparezca alguna, igual
   * que FedEx.
   */
  ATLAS: [
    // Carguero: dos horas, lo dijo el supervisor el 12/12/2026. La hoja de la
    // oficina lo nombra («B744/747») pero no le pone tiempo.
    { model: 'B744F', label: 'B747-400F', turnaroundMinutes: 120 },
    { model: 'B767F', label: 'B767F', turnaroundMinutes: 120 },
    { model: 'OTHER', label: 'Genérico', turnaroundMinutes: 120 },
  ],
  ATLAS_FLORES: [
    // Carguero: dos horas, lo dijo el supervisor el 12/12/2026. La hoja de la
    // oficina lo nombra («B744/747») pero no le pone tiempo.
    { model: 'B744F', label: 'B747-400F', turnaroundMinutes: 120 },
    { model: 'B767F', label: 'B767F', turnaroundMinutes: 120 },
    { model: 'OTHER', label: 'Genérico', turnaroundMinutes: 120 },
  ],
  BBN: [
    { model: 'OTHER', label: 'Genérico', turnaroundMinutes: 60 },
  ],
  CMA_CGM: [
    // «CMA MGT = 02:00 HRS», a mano al pie de la hoja de la oficina.
    { model: 'OTHER', label: 'Genérico', turnaroundMinutes: 120 },
  ],
  NILE_AIR: [
    // ARION la programa a 50. Nunca la cumplen —la más rápida de verdad son
    // 57— pero 50 es el techo del estándar y 40 estaba muy por debajo.
    { model: 'A320', label: 'A320', turnaroundMinutes: 50 },
    { model: 'A321', label: 'A321', turnaroundMinutes: 45 },
  ],
  AZUL: [
    { model: 'B767', label: 'B767-3', turnaroundMinutes: 105 },
    { model: 'A339', label: 'A339', turnaroundMinutes: 105 },
    { model: 'B787-8', label: 'B787-8', turnaroundMinutes: 105 },
  ],
  ITA: [
    { model: 'A220', label: 'A220', turnaroundMinutes: 45 },
    { model: 'A319', label: 'A319', turnaroundMinutes: 45 },
    { model: 'A320', label: 'A320', turnaroundMinutes: 50 },
    { model: 'A321', label: 'A321', turnaroundMinutes: 50 },
  ],
  AMAZON: [
    { model: 'B734', label: 'B734', turnaroundMinutes: 75 },
  ],
  PEGASUS: [
    // Hoja TURNAROUND TIMES de la oficina (foto del 12/12/2026), con las
    // cifras corregidas a bolígrafo: A320 50, A321 60, B737 50. La app tenía
    // 45, 65 y 45, y esto no es cosmético: el tiempo de escala es lo que fija
    // la salida estimada y con ella CUÁNDO SALTA EL AVISO DE PUERTA DE CARGA.
    { model: 'A320', label: 'A320', turnaroundMinutes: 50 },
    { model: 'A321', label: 'A321', turnaroundMinutes: 60 },
    { model: 'B737', label: 'B737', turnaroundMinutes: 50 },
  ],
  SKYEXPRESS: [
    // ARION la programa a 60, ocho escalas y las ocho exactas, y de calzos a
    // calzos la mediana real son 61. Tenía 40, por debajo de su escala más
    // rápida jamás hecha (51).
    { model: 'A320', label: 'A320', turnaroundMinutes: 55 },
    { model: 'OTHER', label: 'Genérico', turnaroundMinutes: 40 },
  ],
  SKYUP: [
    { model: 'B737-75C', label: 'B 737-75C', turnaroundMinutes: 45 },
  ],
  FEDEX: [
    { model: 'OTHER', label: 'Genérico', turnaroundMinutes: 60 },
  ],
  SIN_MARCA: [
    { model: 'A220', label: 'A220', turnaroundMinutes: 45 },
    { model: 'A220-300', label: 'A220-300', turnaroundMinutes: 45 },
    { model: 'A319', label: 'A319', turnaroundMinutes: 45 },
    { model: 'A320', label: 'A320', turnaroundMinutes: 45 },
    { model: 'A321', label: 'A321', turnaroundMinutes: 50 },
    { model: 'A321_XLR', label: 'A321 XLR', turnaroundMinutes: 50 },
    { model: 'A333', label: 'A333', turnaroundMinutes: 90 },
    { model: 'A339', label: 'A339', turnaroundMinutes: 105 },
    { model: 'B734', label: 'B734', turnaroundMinutes: 75 },
    { model: 'B737', label: 'B737', turnaroundMinutes: 45 },
    { model: '737-800', label: '737-800', turnaroundMinutes: 45 },
    { model: 'B767', label: 'B767', turnaroundMinutes: 105 },
    { model: 'B777', label: 'B777', turnaroundMinutes: 85 },
    { model: '787-800', label: '787-800', turnaroundMinutes: 85 },
    { model: '787-900', label: '787-900', turnaroundMinutes: 95 },
    { model: 'EMB90', label: 'EMB90', turnaroundMinutes: 45 },
    { model: 'EMB95', label: 'EMB95', turnaroundMinutes: 45 },
    { model: 'OTHER', label: 'Genérico', turnaroundMinutes: 50 },
  ],
};

function applyModelOverlay(airline: AirlineCode): AircraftModelConfig[] {
  const base = AIRCRAFT_MODELS[airline] || [];
  const { aircraftModels } = getCatalogSnapshot();
  const ovs = aircraftModels.filter(m => m.airlineCode === airline);

  // Merge by modelCode: override existing or append new.
  const map = new Map<string, AircraftModelConfig & { sortOrder: number; active: boolean }>();
  base.forEach((m, i) => map.set(m.model, { ...m, sortOrder: i, active: true }));
  ovs.forEach(o => {
    const existing = map.get(o.modelCode);
    map.set(o.modelCode, {
      model: o.modelCode,
      label: o.label,
      turnaroundMinutes: o.turnaroundMinutes,
      cleaningMinutes: o.cleaningMinutes ?? undefined,
      sortOrder: existing ? existing.sortOrder : 10_000 + o.sortOrder,
      active: o.active,
    });
  });
  return Array.from(map.values())
    .filter(m => m.active)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(({ sortOrder, active, ...rest }) => rest);
}

/**
 * Lo que se ofrece cuando una compañía no tiene modelos en el catálogo.
 *
 * El modelo es OBLIGATORIO para abrir la escala. El 29/11/2026 se añadieron
 * cuatro cargueras al catálogo de compañías y se olvidó darles modelos: quien
 * tenía un vuelo de Atlas se encontró el desplegable vacío y «Debes elegir un
 * modelo de aeronave para continuar». No podía ni empezar la escala, con el
 * avión en puerta y sin nada que pulsar.
 *
 * Una laguna del catálogo no puede impedir trabajar. Si no hay modelos, se
 * ofrece el genérico; ya se afinará después, pero la escala se abre.
 */
const MODELO_GENERICO: AircraftModelConfig = {
  model: 'OTHER',
  label: 'Genérico',
  turnaroundMinutes: 60,
};

export const getModelsForAirline = (airline: AirlineCode): AircraftModelConfig[] => {
  const modelos = applyModelOverlay(airline);
  return modelos.length > 0 ? modelos : [MODELO_GENERICO];
};

/**
 * Todos los modelos de todas las aerolíneas, deduplicados por código de modelo
 * y ordenados alfabéticamente. Se usa en el filtro de búsqueda de la Home,
 * donde puede no haber una aerolínea seleccionada.
 */
export const getAllAircraftModels = (): AircraftModelConfig[] => {
  const map = new Map<string, AircraftModelConfig>();

  const add = (m: AircraftModelConfig) => {
    if (!map.has(m.model)) map.set(m.model, m);
  };

  Object.keys(AIRCRAFT_MODELS).forEach(airline => {
    applyModelOverlay(airline).forEach(add);
  });

  // Modelos añadidos desde el catálogo para aerolíneas que no están en el
  // mapa base (aerolíneas creadas por el admin).
  try {
    getCatalogSnapshot().aircraftModels
      .filter(o => o.active)
      .forEach(o => add({
        model: o.modelCode,
        label: o.label,
        turnaroundMinutes: o.turnaroundMinutes,
        cleaningMinutes: o.cleaningMinutes ?? undefined,
      }));
  } catch { /* catálogo no disponible */ }

  return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
};

/**
 * Rotaciones que llevan su propio tiempo, distinto al de su modelo.
 *
 * En la hoja de la oficina está escrito a mano: «PC1101 / PC1102 → 55 MIN»,
 * cuando el A320 de Pegasus son 50. El tiempo va por la ROTACIÓN ENTERA, así
 * que vale igual que se mire el vuelo de llegada o el de salida.
 *
 * Importa porque el tiempo de escala fija la salida estimada cuando sólo hay
 * calzos de llegada, y con ella cuándo salta el aviso de puerta de carga.
 */
export const ROTACIONES_CON_TIEMPO_PROPIO: Array<{ vuelos: string[]; minutos: number }> = [
  { vuelos: ['PC1101', 'PC1102'], minutos: 55 },
];

/**
 * Un número de vuelo comparable: sin espacios ni guiones, en mayúsculas y sin
 * los ceros que ARION mete a veces entre la compañía y el número (PC01101 y
 * PC1101 son el mismo vuelo).
 */
export const normalizarVuelo = (v: string | null | undefined): string => {
  const limpio = (v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return limpio.replace(/^([A-Z0-9]*?[A-Z])0+(\d)/, '$1$2');
};

/** Los minutos propios de la rotación, si los tiene. */
export const tiempoDeLaRotacion = (vuelos: Array<string | null | undefined>): number | null => {
  const puestos = vuelos.map(normalizarVuelo).filter(Boolean);
  if (!puestos.length) return null;
  const r = ROTACIONES_CON_TIEMPO_PROPIO.find((x) =>
    x.vuelos.some((v) => puestos.includes(normalizarVuelo(v))),
  );
  return r ? r.minutos : null;
};

export const getTurnaroundDuration = (
  airline: AirlineCode,
  model: string,
  /** Llegada y salida. Si la rotación tiene tiempo propio, manda sobre el modelo. */
  vuelos: Array<string | null | undefined> = [],
): number => {
  const propio = tiempoDeLaRotacion(vuelos);
  if (propio !== null) return propio;
  const models = applyModelOverlay(airline);
  const found = models.find(m => m.model === model);
  return found?.turnaroundMinutes ?? models[0]?.turnaroundMinutes ?? 40;
};

export const getCleaningMinutes = (airline: AirlineCode, model: string): number | undefined => {
  const models = applyModelOverlay(airline);
  const found = models.find(m => m.model === model);
  return found?.cleaningMinutes;
};

