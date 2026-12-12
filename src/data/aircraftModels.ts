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
    { model: '737_MAX', label: '737 Max', turnaroundMinutes: 45 },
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
    { model: 'A319', label: 'A319', turnaroundMinutes: 40 },
    { model: 'A320', label: 'A320', turnaroundMinutes: 40 },
    { model: 'A321', label: 'A321', turnaroundMinutes: 45 },
  ],
  CROATIA: [
    { model: 'A220-300', label: 'A220-300', turnaroundMinutes: 45 },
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
    { model: 'B744F', label: 'B747-400F', turnaroundMinutes: 120 },
    { model: 'B767F', label: 'B767F', turnaroundMinutes: 90 },
    { model: 'OTHER', label: 'Genérico', turnaroundMinutes: 90 },
  ],
  ATLAS_FLORES: [
    { model: 'B744F', label: 'B747-400F', turnaroundMinutes: 120 },
    { model: 'B767F', label: 'B767F', turnaroundMinutes: 90 },
    { model: 'OTHER', label: 'Genérico', turnaroundMinutes: 90 },
  ],
  BBN: [
    { model: 'OTHER', label: 'Genérico', turnaroundMinutes: 60 },
  ],
  CMA_CGM: [
    { model: 'OTHER', label: 'Genérico', turnaroundMinutes: 90 },
  ],
  NILE_AIR: [
    { model: 'A320', label: 'A320', turnaroundMinutes: 40 },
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
    { model: 'A320', label: 'A320', turnaroundMinutes: 40 },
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

export const getTurnaroundDuration = (airline: AirlineCode, model: string): number => {
  const models = applyModelOverlay(airline);
  const found = models.find(m => m.model === model);
  return found?.turnaroundMinutes ?? models[0]?.turnaroundMinutes ?? 40;
};

export const getCleaningMinutes = (airline: AirlineCode, model: string): number | undefined => {
  const models = applyModelOverlay(airline);
  const found = models.find(m => m.model === model);
  return found?.cleaningMinutes;
};

