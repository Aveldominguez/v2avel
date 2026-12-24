// Types for Turnaround (Scale) Management
import { getCatalogSnapshot } from '@/lib/catalogStore';

// Airline code is a free-form string so admins can register new airlines from the
// catalog admin panel without code changes. Known built-in codes are listed in AIRLINES.
export type AirlineCode = string;
export type KnownAirlineCode = 'TAP' | 'WIZZ' | 'ITA' | 'AEGEAN' | 'PEGASUS' | 'TRANSAVIA' | 'SKYEXPRESS' | 'SKYUP' | 'FEDEX' | 'AIR_CANADA' | 'AIR_CANADA_CARGO' | 'AIR_MALTA' | 'ALBASTAR' | 'ICELANDAIR' | 'AZUL' | 'AMAZON' | 'A_JET' | 'NILE_AIR' | 'EUROWINGS' | 'CROATIA' | 'AIR_EST' | 'SIN_MARCA' | 'WESTJET' | 'DAN_AIR' | 'BBN' | 'CMA_CGM' | 'ATLAS' | 'ATLAS_FLORES';

export interface TurnaroundTimes {
  manualCompleted?: boolean;             // Marcada como completada a mano desde el historial
  lirReception: string | null;           // Recepción de LIR (edición 1)
  // Reediciones de la LIR durante la escala. Ver utils/lirEditions.ts.
  lirReception2?: string | null;
  lirReception3?: string | null;
  lirReception4?: string | null;
  lirReception5?: string | null;
  chocksOnArrival: string | null;        // Calzos Llegada
  // Visto bueno del coordinador tras el walk around de la aeronave. Hasta que
  // no lo da no se pueden abrir bodegas ni empezar a trabajar, así que va
  // entre los calzos de llegada y el inicio de descarga.
  coordinatorApproval: string | null;    // VB Coordinador (walk around)
  // Quién es el coordinador. Llega de ARION, que lo deja en el "breve
  // comentario" del vuelo, y se puede escribir a mano: cuando se abre la
  // escala muchas veces todavía no ha firmado nadie.
  coordinator: string | null;            // Nombre del coordinador
  stairsTime: string | null;             // Puesta de Escalera (Llegada)
  stairsRemovalArrival: string | null;   // Retirada de Escalera (Llegada)
  unloadingStart: string | null;         // Inicio Descarga
  unloadingEnd: string | null;           // Fin Descarga
  loadingStart: string | null;           // Inicio Carga
  loadingEnd: string | null;             // Fin Carga
  // Momento distinto del fin de carga: se puede terminar de cargar y no poder
  // cerrar todavía (repostaje, espera de última maleta…). La normativa de
  // cierre en H-5 se mide con ESTE campo, no con el fin de carga.
  cargoDoorsClosed: string | null;       // Cierre Puertas Bodega
  lastHandBag: string | null;            // Cierre Coordinador
  stairsPlacementDeparture: string | null; // Puesta de Escalera (Salida)
  specialEndLoading: string | null;      // Retirada Escalera (Salida)
  chocksOff: string | null;              // Calzos Salida
  busArrival: string | null;             // 1ª Jardinera
  lastBus: string | null;                // (legacy - no longer used)
  bus2: string | null;                   // 2ª Jardinera
  bus3: string | null;                   // 3ª Jardinera
  bus4: string | null;                   // 4ª Jardinera
  bus5: string | null;                   // 5ª Jardinera
  bus6: string | null;                   // 6ª Jardinera
  cargoArrival: boolean;                 // Cargo de llegada
  cargoDeparture: boolean;               // Cargo de salida
  firstBag: string | null;               // 1ª Maleta / Envío 1ª Ristra
  ristra2: string | null;                // Envío 2ª Ristra (Amazon)
  ristra3: string | null;                // Envío 3ª Ristra (Amazon)
  ristra4: string | null;                // Envío 4ª Ristra (Amazon)
  gpuOn: string | null;                  // Puesta de GPU
  gpuOff: string | null;                 // Retirada de GPU
  mailArrival: boolean;                  // Correo Llegada
  mailDeparture: boolean;                // Correo Salida
  aviArrival: boolean;                   // AVI Llegada
  aviDeparture: boolean;                 // AVI Salida
  departureFlightNumber: string | null;  // Número de vuelo de salida
  dock1: string | null;                   // 1ª Muelle / 1ª Ristra Llegada (FedEx)
  // FedEx controla dos ristras: la que sale del avión que llega y la que se
  // monta para el que sale. Campo aparte para no mezclarlas en el histórico.
  ristraDeparture: string | null;         // 1ª Ristra Salida (FedEx)
  dock2: string | null;                   // 2ª Muelle
  dock3: string | null;                   // 3ª Muelle
  dock4: string | null;                   // 4ª Muelle
  tango: string | null;                  // Tango
  parkingArrival: string | null;          // Llegada a Parking (FedEx)
  fedexSuperArrival: string | null;       // Llegada FedEx Súper (FedEx)
  isRemote: boolean;                     // En remoto
  remoteLocation: string | null;         // Ubicación remoto
  asu: boolean;                          // ASU activo
  asuData: string | null;               // Datos ASU
  acu: boolean;                          // ACU activo
  acuData: string | null;                // Datos ACU
  acuStart: string | null;               // ACU Inicio
  acuEnd: string | null;                 // ACU Retirada
  aircraftModel: string | null;         // Modelo de avión
  loadingSheetUrl: string | null;       // Hoja de carga (legacy single - backward compat)
  loadingSheetUrls: string[];           // Hoja de carga (múltiples, máx 7)
  fileUrl: string | null;               // File (legacy single - backward compat)
  fileUrls: string[];                   // Adjuntar File (múltiples, máx 7)
  observationPhotos: string[];          // Fotos de observaciones (máx 7)
  matricula: string | null;             // Matrícula de la aeronave
  soloLlegada: boolean;                 // Sólo llegada (arrival only)
  soloSalida: boolean;                  // Sólo salida (departure only)
  pushBack: boolean;                    // Push Back requerido (parking T)
  pushBackTime: string | null;          // Hora de Push Back
  // Recuentos de la hoja de Control de Rampa. Son cantidades, no horas.
  // El tránsito se marca primero sí/no y sólo entonces se cuenta: en la
  // mayoría de las escalas no hay, y obligar a escribir un 0 es peor que una
  // casilla que ya dice que no.
  transit: boolean;                     // ¿Hay tránsitos?
  transitBags: string | null;           // Cuántos (sólo si los hay)
  ropeCount: string | null;             // Nº de cuerdas usadas
  ringCount: string | null;             // Nº de anillas usadas
  bagSearchStart: string | null;        // Inicio búsqueda maleta
  bagSearchEnd: string | null;          // Fin búsqueda maleta
  departureTime: string | null;         // Hora de salida programada
  incidentReport?: {                    // Informe de incidente
    nombre: string;
    descripcion: string;
  } | null;
  /**
   * La meteorología real del rato en que se trabajó la escala.
   *
   * Se registra sola al poner calzos de salida y NO se vuelve a tocar: es la
   * prueba para explicar, semanas después, por qué se tomó una decisión de
   * seguridad. Ver src/utils/meteoEscala.ts.
   */
  meteo?: import('@/utils/meteoEscala').MeteoEscala | null;

  /**
   * Quién trabaja en esta escala y con qué función.
   *
   * Va DENTRO de la escala, no en una tabla aparte, para heredar todo lo que
   * ya protege a la escala: el borrador del móvil, la cola sin cobertura y el
   * historial de pérdidas. La tabla `escala_personal` se rellena sola con un
   * disparador, para poder consultarla y exportarla.
   *
   * `employeeId` es null cuando el nombre se escribió a mano (un eventual, o
   * alguien que ARION todavía no tiene).
   */
  personal?: Array<{
    employeeId: string | null;
    nombre: string;
    funcion: string;
  }>;
  equipment?: Array<{                   // Equipos utilizados
    categoryId: string;
    equipmentId: string;
    percentage: string;
  }>;
  bodegasData?: {                       // Bodegas AFT y FWD (FedEx/Amazon)
    f1: string;
    f2: string;
    f3: string;
    a1: string;
    a2: string;
    a3: string;
  };
  originStation?: string | null;       // Estación origen del vuelo de llegada (ARION)
  destStation?: string | null;         // Estación destino del vuelo de salida (ARION)
  homeStation?: string | null;         // Estación local / base (ARION)
  ldmRaw?: string | null;              // LDM bruto recibido de ARION
  airlineLogo?: string | null;         // Logo aerolínea (data URL) recibido de ARION
  // Sala y cinta de entrega de equipaje, tal cual las publica ARION ("N617").
  // Se guarda sin partir: ver utils/baggageBelt.ts.
  baggageBelt?: string | null;
  scheduledArrival?: string | null;    // STA (HH:mm)
  scheduledEta?: string | null;        // ETA (HH:mm)
  scheduledStd?: string | null;        // STD (HH:mm)
  scheduledEtd?: string | null;        // ETD (HH:mm)
  cpmRawLines?: string[] | null;       // CPM raw lines snapshot (persistente)
  lastTaxi?: string | null;            // Último Carreteo (Air Canada - llegada)
  crewArrival?: string | null;         // Llegada Tripulación (Air Canada - salida)
  lirChangeNotice?: string | null;     // Aviso Cambio de LIR (Air Canada - salida)
  lirNewReceived?: string | null;      // Recibo Nueva LIR (Air Canada - salida)
}

export interface FieldDefinition {
  id: string;
  airline: AirlineCode;
  code: string;
  label: string;
  inputType: 'alphanumeric';
  sortOrder: number;
  active: boolean;
}

export interface FieldValue {
  fieldDefinitionId: string;
  value: string;
  previousValue?: string;
  nilSetAt?: string;           // ISO timestamp when NIL was set (expires after 24h)
  updatedAt: Date;
  updatedBy?: string;
}

export interface Turnaround {
  id: string;
  flightNumber: string;
  date: Date;
  airline: AirlineCode;
  times: TurnaroundTimes;
  fieldValues: FieldValue[];
  observations: string;
  createdBy?: string;
  updatedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

// Validation errors for time fields
export interface TimeValidationError {
  field: string;
  message: string;
}

// Airline display info
export interface AirlineInfo {
  code: AirlineCode;
  name: string;
  shortName: string;
  color: string;
}

export const AIRLINES: AirlineInfo[] = [
  { code: 'A_JET', name: 'A Jet', shortName: 'A JET', color: 'hsl(190, 75%, 45%)' },
  { code: 'AIR_EST', name: 'Air Est', shortName: 'AIR EST', color: 'hsl(160, 65%, 40%)' },
  { code: 'AEGEAN', name: 'Aegean Airlines', shortName: 'AEGEAN', color: 'hsl(200, 80%, 45%)' },
  { code: 'AIR_CANADA', name: 'Air Canada', shortName: 'AIR CANADA', color: 'hsl(0, 70%, 50%)' },
  { code: 'AIR_CANADA_CARGO', name: 'Air Canada Cargo', shortName: 'AC CARGO', color: 'hsl(0, 65%, 40%)' },
  { code: 'AIR_MALTA', name: 'Air Malta', shortName: 'AIR MALTA', color: 'hsl(350, 85%, 33%)' },
  { code: 'ALBASTAR', name: 'AlbaStar', shortName: 'ALBASTAR', color: 'hsl(45, 80%, 50%)' },
  { code: 'AMAZON', name: 'Amazon Air', shortName: 'AMAZON', color: 'hsl(35, 100%, 50%)' },
  { code: 'AZUL', name: 'Azul', shortName: 'AZUL', color: 'hsl(220, 90%, 55%)' },
  { code: 'CROATIA', name: 'Croatia Airlines', shortName: 'CROATIA', color: 'hsl(210, 80%, 40%)' },
  { code: 'EUROWINGS', name: 'Eurowings', shortName: 'EUROWINGS', color: 'hsl(340, 75%, 50%)' },
  { code: 'FEDEX', name: 'FedEx', shortName: 'FEDEX', color: 'hsl(270, 60%, 45%)' },
  { code: 'ICELANDAIR', name: 'Icelandair', shortName: 'ICELANDAIR', color: 'hsl(210, 60%, 45%)' },
  { code: 'NILE_AIR', name: 'Nile Air', shortName: 'NILE AIR', color: 'hsl(15, 80%, 50%)' },
  { code: 'ITA', name: 'ITA Airways', shortName: 'ITA', color: 'hsl(210, 100%, 52%)' },
  { code: 'PEGASUS', name: 'Pegasus Airlines', shortName: 'PEGASUS', color: 'hsl(30, 90%, 50%)' },
  { code: 'SIN_MARCA', name: 'Sin Marca', shortName: 'SIN MARCA', color: 'hsl(0, 0%, 55%)' },
  { code: 'SKYEXPRESS', name: 'Sky Express', shortName: 'SKY EXPRESS', color: 'hsl(220, 80%, 55%)' },
  { code: 'SKYUP', name: 'SkyUp', shortName: 'SKYUP', color: 'hsl(145, 70%, 40%)' },
  { code: 'TAP', name: 'TAP Air Portugal', shortName: 'TAP', color: 'hsl(142, 76%, 36%)' },
  { code: 'TRANSAVIA', name: 'Transavia', shortName: 'TRANSAVIA', color: 'hsl(145, 70%, 40%)' },
  { code: 'WESTJET', name: 'WestJet', shortName: 'WESTJET', color: 'hsl(200, 85%, 45%)' },
  { code: 'WIZZ', name: 'Wizz Air', shortName: 'WIZZ', color: 'hsl(316, 73%, 52%)' },
  { code: 'DAN_AIR', name: 'Dan Air', shortName: 'DAN AIR', color: 'hsl(200, 85%, 45%)' },
  /*
   * Cargueras, dadas de alta el 28/11/2026 como genéricas.
   *
   * Estaban en el cuadro de mercancía de la oficina y no en la app, así que
   * no se les podía abrir escala. Van con el juego de campos por defecto (sin
   * escaleras: no llevan pasaje) y con el nombre corto que usa el cuadro, que
   * es como las llama todo el mundo en plataforma.
   *
   * «GTI Flores» es el mismo Atlas Air: va aparte porque su carga descarga en
   * OTRO almacén (WFS1 en vez de WFS2), y confundirlos manda al agente al
   * sitio equivocado. En el cuadro también figuran como dos filas.
   */
  { code: 'BBN', name: 'BBN Airlines Türkiye', shortName: 'BBT', color: 'hsl(355, 70%, 45%)' },
  { code: 'CMA_CGM', name: 'CMA CGM Air Cargo', shortName: 'CMA', color: 'hsl(205, 90%, 35%)' },
  { code: 'ATLAS', name: 'Atlas Air', shortName: 'GTI', color: 'hsl(25, 70%, 38%)' },
  { code: 'ATLAS_FLORES', name: 'Atlas Air (flores)', shortName: 'GTI FLORES', color: 'hsl(100, 50%, 36%)' },
];

/**
 * Returns the merged airline list: built-in `AIRLINES` overlaid with any
 * admin-managed entries from the catalog store (renames, color/short-name overrides,
 * activation flags, and brand-new airlines).
 */
export function getAllAirlines(): AirlineInfo[] {
  const overrides = getCatalogSnapshot().airlines;
  const byCode = new Map(overrides.map(o => [o.code, o]));
  const base = AIRLINES.map(a => {
    const ov = byCode.get(a.code);
    if (!ov) return a;
    return { code: a.code, name: ov.name || a.name, shortName: ov.shortName || a.shortName, color: ov.color || a.color };
  }).filter(a => {
    const ov = byCode.get(a.code);
    return ov ? ov.active : true;
  });
  const extras: AirlineInfo[] = overrides
    .filter(o => o.active && !AIRLINES.some(a => a.code === o.code))
    .map(o => ({ code: o.code, name: o.name, shortName: o.shortName, color: o.color }));
  return [...base, ...extras].sort((a, b) => a.name.localeCompare(b.name));
}

export function findAirline(code: string): AirlineInfo | undefined {
  return getAllAirlines().find(a => a.code === code);
}

// Time field configuration for airline-specific rendering
export interface TimeFieldConfig {
  key: keyof TurnaroundTimes;
  label: string;
  clockColor?: 'green' | 'red' | 'default';
  type: 'time' | 'boolean' | 'boolean-text' | 'acu' | 'number' | 'number-toggle' | 'text';
  /** Para 'number-toggle': dónde se guarda el recuento que acompaña al sí/no. */
  countKey?: keyof TurnaroundTimes;
  /**
   * Oculta el "+" de reediciones de la recepción de LIR. En FedEx ese campo
   * es la recepción de la PDA, que es un aparato: no tiene ediciones.
   */
  sinEdiciones?: boolean;
}

// Arrival fields (for non-FedEx/Amazon split layout)
const ARRIVAL_FIELDS_WITH_STAIRS: TimeFieldConfig[] = [
  { key: 'chocksOnArrival', label: 'Calzos Llegada', clockColor: 'green', type: 'time' },
  { key: 'coordinatorApproval', label: 'VB Coordinador', clockColor: 'green', type: 'time' },
  { key: 'stairsTime', label: 'Puesta Escalera', clockColor: 'green', type: 'time' },
  { key: 'unloadingStart', label: 'Inicio Descarga', clockColor: 'green', type: 'time' },
  { key: 'unloadingEnd', label: 'Fin Descarga', clockColor: 'red', type: 'time' },
  { key: 'firstBag', label: '1ª Maleta', clockColor: 'green', type: 'time' },
  { key: 'transit', label: 'Tránsitos', type: 'number-toggle', countKey: 'transitBags' },
  { key: 'cargoArrival', label: 'Cargo Llegada', type: 'boolean' },
  { key: 'mailArrival', label: 'Correo Llegada', type: 'boolean' },
  { key: 'aviArrival', label: 'AVI Llegada', type: 'boolean' },
];

const ARRIVAL_FIELDS_NO_STAIRS: TimeFieldConfig[] = [
  { key: 'chocksOnArrival', label: 'Calzos Llegada', clockColor: 'green', type: 'time' },
  { key: 'coordinatorApproval', label: 'VB Coordinador', clockColor: 'green', type: 'time' },
  { key: 'unloadingStart', label: 'Inicio Descarga', clockColor: 'green', type: 'time' },
  { key: 'unloadingEnd', label: 'Fin Descarga', clockColor: 'red', type: 'time' },
  { key: 'firstBag', label: '1ª Maleta', clockColor: 'green', type: 'time' },
  { key: 'transit', label: 'Tránsitos', type: 'number-toggle', countKey: 'transitBags' },
  { key: 'cargoArrival', label: 'Cargo Llegada', type: 'boolean' },
  { key: 'mailArrival', label: 'Correo Llegada', type: 'boolean' },
  { key: 'aviArrival', label: 'AVI Llegada', type: 'boolean' },
];

// Departure fields (for non-FedEx/Amazon split layout)
const DEPARTURE_FIELDS_WITH_STAIRS: TimeFieldConfig[] = [
  { key: 'loadingStart', label: 'Inicio Carga', clockColor: 'green', type: 'time' },
  { key: 'loadingEnd', label: 'Fin Carga', clockColor: 'red', type: 'time' },
  { key: 'cargoDoorsClosed', label: 'Cierre Puertas Bodega', clockColor: 'red', type: 'time' },
  { key: 'lirReception', label: 'Recepción de LIR', type: 'time' },
  { key: 'lastHandBag', label: 'Cierre Coordinador', clockColor: 'red', type: 'time' },
  { key: 'dock1', label: '1ª Muelle', clockColor: 'green', type: 'time' },
  { key: 'specialEndLoading', label: 'Retirada Escalera', clockColor: 'red', type: 'time' },
  { key: 'cargoDeparture', label: 'Cargo Salida', type: 'boolean' },
  { key: 'mailDeparture', label: 'Correo Salida', type: 'boolean' },
  { key: 'aviDeparture', label: 'AVI Salida', type: 'boolean' },
  { key: 'asu', label: 'ASU', type: 'boolean-text' },
  { key: 'acu', label: 'ACU', type: 'acu' },
  { key: 'bagSearchStart', label: 'Inicio Búsqueda Maleta', clockColor: 'green', type: 'time' },
  { key: 'bagSearchEnd', label: 'Fin Búsqueda Maleta', clockColor: 'red', type: 'time' },
  { key: 'ropeCount', label: 'Nº Cuerdas', type: 'number' },
  { key: 'ringCount', label: 'Nº Anillas', type: 'number' },
  { key: 'chocksOff', label: 'Calzos Salida', clockColor: 'red', type: 'time' },
];

const DEPARTURE_FIELDS_NO_STAIRS: TimeFieldConfig[] = [
  { key: 'loadingStart', label: 'Inicio Carga', clockColor: 'green', type: 'time' },
  { key: 'loadingEnd', label: 'Fin Carga', clockColor: 'red', type: 'time' },
  { key: 'cargoDoorsClosed', label: 'Cierre Puertas Bodega', clockColor: 'red', type: 'time' },
  { key: 'lirReception', label: 'Recepción de LIR', type: 'time' },
  { key: 'lastHandBag', label: 'Cierre Coordinador', clockColor: 'red', type: 'time' },
  { key: 'dock1', label: '1ª Muelle', clockColor: 'green', type: 'time' },
  { key: 'cargoDeparture', label: 'Cargo Salida', type: 'boolean' },
  { key: 'mailDeparture', label: 'Correo Salida', type: 'boolean' },
  { key: 'aviDeparture', label: 'AVI Salida', type: 'boolean' },
  { key: 'asu', label: 'ASU', type: 'boolean-text' },
  { key: 'acu', label: 'ACU', type: 'acu' },
  { key: 'bagSearchStart', label: 'Inicio Búsqueda Maleta', clockColor: 'green', type: 'time' },
  { key: 'bagSearchEnd', label: 'Fin Búsqueda Maleta', clockColor: 'red', type: 'time' },
  { key: 'ropeCount', label: 'Nº Cuerdas', type: 'number' },
  { key: 'ringCount', label: 'Nº Anillas', type: 'number' },
  { key: 'chocksOff', label: 'Calzos Salida', clockColor: 'red', type: 'time' },
];

// Base fields for TAP/AEGEAN/ITA (with stairs) - kept for FedEx/Amazon legacy
const FIELDS_WITH_STAIRS: TimeFieldConfig[] = [
  { key: 'chocksOnArrival', label: 'Calzos Llegada', clockColor: 'green', type: 'time' },
  { key: 'coordinatorApproval', label: 'VB Coordinador', clockColor: 'green', type: 'time' },
  { key: 'chocksOff', label: 'Calzos Salida', clockColor: 'red', type: 'time' },
  { key: 'stairsTime', label: 'Puesta Escalera', clockColor: 'green', type: 'time' },
  { key: 'specialEndLoading', label: 'Retirada Escalera', clockColor: 'red', type: 'time' },
  { key: 'unloadingStart', label: 'Inicio Descarga', clockColor: 'green', type: 'time' },
  { key: 'unloadingEnd', label: 'Fin Descarga', clockColor: 'red', type: 'time' },
  { key: 'loadingStart', label: 'Inicio Carga', clockColor: 'green', type: 'time' },
  { key: 'loadingEnd', label: 'Fin Carga', clockColor: 'red', type: 'time' },
  { key: 'firstBag', label: '1ª Maleta', clockColor: 'green', type: 'time' },
  { key: 'lastHandBag', label: 'Cierre Coordinador', clockColor: 'red', type: 'time' },
  { key: 'lirReception', label: 'Recepción de LIR', type: 'time' },
  { key: 'dock1', label: '1ª Muelle', clockColor: 'green', type: 'time' },
  { key: 'cargoArrival', label: 'Cargo Llegada', type: 'boolean' },
  { key: 'mailArrival', label: 'Correo Llegada', type: 'boolean' },
  { key: 'asu', label: 'ASU', type: 'boolean-text' },
  { key: 'acu', label: 'ACU', type: 'acu' },
];

// Fields without stairs (WIZZ, etc.) - kept for FedEx/Amazon legacy
const FIELDS_NO_STAIRS: TimeFieldConfig[] = [
  { key: 'chocksOnArrival', label: 'Calzos Llegada', clockColor: 'green', type: 'time' },
  { key: 'coordinatorApproval', label: 'VB Coordinador', clockColor: 'green', type: 'time' },
  { key: 'chocksOff', label: 'Calzos Salida', clockColor: 'red', type: 'time' },
  { key: 'unloadingStart', label: 'Inicio Descarga', clockColor: 'green', type: 'time' },
  { key: 'unloadingEnd', label: 'Fin Descarga', clockColor: 'red', type: 'time' },
  { key: 'loadingStart', label: 'Inicio Carga', clockColor: 'green', type: 'time' },
  { key: 'loadingEnd', label: 'Fin Carga', clockColor: 'red', type: 'time' },
  { key: 'firstBag', label: '1ª Maleta', clockColor: 'green', type: 'time' },
  { key: 'lastHandBag', label: 'Cierre Coordinador', clockColor: 'red', type: 'time' },
  { key: 'lirReception', label: 'Recepción de LIR', type: 'time' },
  { key: 'dock1', label: '1ª Muelle', clockColor: 'green', type: 'time' },
  { key: 'cargoArrival', label: 'Cargo Llegada', type: 'boolean' },
  { key: 'mailArrival', label: 'Correo Llegada', type: 'boolean' },
  { key: 'asu', label: 'ASU', type: 'boolean-text' },
  { key: 'acu', label: 'ACU', type: 'acu' },
];

/*
 * FedEx, en dos bloques como el resto de aerolíneas.
 *
 * Tenía una lista única con las horas de llegada y de salida mezcladas sin
 * orden: los calzos de salida entre los de llegada y la escalera, la carga
 * antes de la recepción del documento. En plataforma hay que ir buscando.
 *
 * Dos cosas propias de FedEx, confirmadas con el usuario:
 * - "Recepción de PDA" es el mismo campo que en el resto es la LIR: el avión
 *   se trabaja con una PDA que da FedEx. Se recoge al empezar, así que va en
 *   llegada, y tiene que seguir estando en las escalas de "sólo salida",
 *   donde no hay bloque de llegada (ver getDepartureFields).
 * - La ristra se controla dos veces: la que sale del avión que llega y la que
 *   se monta para el que sale.
 */
const FEDEX_ARRIVAL_FIELDS: TimeFieldConfig[] = [
  { key: 'parkingArrival', label: 'Llegada a Parking', clockColor: 'green', type: 'time' },
  { key: 'fedexSuperArrival', label: 'Llegada FedEx Súper', clockColor: 'green', type: 'time' },
  { key: 'chocksOnArrival', label: 'Calzos Llegada', clockColor: 'green', type: 'time' },
  { key: 'coordinatorApproval', label: 'VB Coordinador', clockColor: 'green', type: 'time' },
  { key: 'lirReception', label: 'Recepción de PDA', type: 'time', sinEdiciones: true },
  { key: 'stairsTime', label: 'Puesta Escalera', clockColor: 'green', type: 'time' },
  { key: 'unloadingStart', label: 'Inicio Descarga', clockColor: 'green', type: 'time' },
  { key: 'unloadingEnd', label: 'Fin Descarga', clockColor: 'red', type: 'time' },
  { key: 'dock1', label: '1ª Ristra Llegada', clockColor: 'green', type: 'time' },
];

const FEDEX_DEPARTURE_FIELDS: TimeFieldConfig[] = [
  { key: 'loadingStart', label: 'Inicio Carga', clockColor: 'green', type: 'time' },
  { key: 'loadingEnd', label: 'Fin Carga', clockColor: 'red', type: 'time' },
  { key: 'ristraDeparture', label: '1ª Ristra Salida', clockColor: 'green', type: 'time' },
  { key: 'specialEndLoading', label: 'Retirada Escalera', clockColor: 'red', type: 'time' },
  { key: 'chocksOff', label: 'Calzos Salida', clockColor: 'red', type: 'time' },
  { key: 'asu', label: 'ASU', type: 'boolean-text' },
  { key: 'acu', label: 'ACU', type: 'acu' },
];

// Una sola fuente: lo que usa el panel de catálogos para los ajustes por
// aerolínea sale de los mismos dos bloques, no de una tercera lista.
const FIELDS_FEDEX: TimeFieldConfig[] = [...FEDEX_ARRIVAL_FIELDS, ...FEDEX_DEPARTURE_FIELDS];

// Remote-only fields
const REMOTE_FIELDS: TimeFieldConfig[] = [
  { key: 'gpuOn', label: 'Puesta de GPU', type: 'time' },
  { key: 'busArrival', label: '1ª Jardinera', type: 'time' },
];

const REMOTE_STAIRS_FIELDS: TimeFieldConfig[] = [
  { key: 'stairsTime', label: 'Puesta Escalera', clockColor: 'green', type: 'time' },
  { key: 'specialEndLoading', label: 'Retirada Escalera', clockColor: 'red', type: 'time' },
];

const AIRLINES_WITH_STAIRS: AirlineCode[] = ['TAP', 'AEGEAN', 'ITA', 'AIR_CANADA', 'AIR_CANADA_CARGO', 'AZUL', 'AMAZON', 'PEGASUS', 'SIN_MARCA', 'A_JET', 'SKYEXPRESS', 'SKYUP', 'WESTJET'];

// Airlines that use the split layout (all except Amazon). FedEx se pasó al
// reparto en dos bloques: ver FEDEX_ARRIVAL_FIELDS.
const SPLIT_LAYOUT_EXCLUDED: AirlineCode[] = ['AMAZON'];

export const usesSplitLayout = (airline: AirlineCode): boolean => {
  return !SPLIT_LAYOUT_EXCLUDED.includes(airline);
};

// Friendly default labels for known time field keys. Used when an admin override
// enables a field without providing a custom label, so the form never shows
// the raw technical key (e.g. "AVIARRIVAL", "GPUOFF").
export const TIME_FIELD_FALLBACK_LABELS: Record<string, string> = {
  chocksOnArrival: 'Calzos Llegada',
  coordinatorApproval: 'VB Coordinador',
  chocksOff: 'Calzos Salida',
  stairsTime: 'Puesta Escalera',
  stairsRemovalArrival: 'Retirada Escalera',
  stairsPlacementDeparture: 'Puesta Escalera',
  specialEndLoading: 'Retirada Escalera',
  unloadingStart: 'Inicio Descarga',
  unloadingEnd: 'Fin Descarga',
  loadingStart: 'Inicio Carga',
  loadingEnd: 'Fin Carga',
  cargoDoorsClosed: 'Cierre Puertas Bodega',
  firstBag: '1ª Maleta',
  lastHandBag: 'Cierre Coordinador',
  lirReception: 'Recepción de LIR',
  lirReception2: 'LIR Ed. 2',
  lirReception3: 'LIR Ed. 3',
  lirReception4: 'LIR Ed. 4',
  lirReception5: 'LIR Ed. 5',
  dock1: '1ª Muelle',
  dock2: '2ª Muelle',
  dock3: '3ª Muelle',
  dock4: '4ª Muelle',
  ristraDeparture: '1ª Ristra Salida',
  cargoArrival: 'Cargo Llegada',
  cargoDeparture: 'Cargo Salida',
  mailArrival: 'Correo Llegada',
  mailDeparture: 'Correo Salida',
  aviArrival: 'AVI Llegada',
  aviDeparture: 'AVI Salida',
  asu: 'ASU',
  acu: 'ACU',
  coordinator: 'Coordinador',
  transit: 'Tránsitos',
  transitBags: 'Tránsitos (cuántos)',
  ropeCount: 'Nº Cuerdas',
  ringCount: 'Nº Anillas',
  bagSearchStart: 'Inicio Búsqueda Maleta',
  bagSearchEnd: 'Fin Búsqueda Maleta',
  gpuOn: 'Puesta de GPU',
  gpuOff: 'Retirada de GPU',
  busArrival: 'Última Jardinera',
  parkingArrival: 'Llegada a Parking',
  fedexSuperArrival: 'Llegada FedEx Súper',
  pushBackTime: 'Fin Push Back',
};

// Apply admin overrides (catalog_time_field_overrides) to a list of fields.
// - Drops fields where override sets visible=false
// - Overrides label / clockColor when provided
// - Appends extra fields the admin explicitly enabled (visible=true) that aren't
//   present in the defaults, so a toggle ON in admin actually surfaces a field.
// - `allowedAppendKeys`: when provided, only append unknown overrides whose
//   fieldKey is in this set (used to keep arrival-only fields out of the
//   departure block and vice-versa).
const applyTimeFieldOverrides = (
  airline: AirlineCode,
  fields: TimeFieldConfig[],
  allowedAppendKeys?: Set<string>,
): TimeFieldConfig[] => {
  let overrides: ReturnType<typeof getCatalogSnapshot>['timeFieldOverrides'] = [];
  try {
    overrides = getCatalogSnapshot().timeFieldOverrides.filter(o => o.airlineCode === airline);
  } catch { /* ignore */ }
  if (!overrides.length) return fields;

  const overrideMap = new Map(overrides.map(o => [o.fieldKey, o]));
  const present = new Set(fields.map(f => String(f.key)));

  const patched = fields
    .map(f => {
      const ov = overrideMap.get(String(f.key));
      if (!ov) return f;
      if (ov.visible === false) return null;
      return {
        ...f,
        label: ov.label && ov.label.trim() ? ov.label : f.label,
        clockColor: (ov.clockColor as TimeFieldConfig['clockColor']) ?? f.clockColor,
      } as TimeFieldConfig;
    })
    .filter((f): f is TimeFieldConfig => !!f);

  overrides
    .filter(o => o.visible === true && !present.has(o.fieldKey))
    .filter(o => !allowedAppendKeys || allowedAppendKeys.has(o.fieldKey))
    .sort((a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999))
    .forEach(o => {
      patched.push({
        key: o.fieldKey as keyof TurnaroundTimes,
        label:
          (o.label && o.label.trim()) ||
          TIME_FIELD_FALLBACK_LABELS[o.fieldKey] ||
          o.fieldKey,
        clockColor: (o.clockColor as TimeFieldConfig['clockColor']) ?? 'default',
        type: (o.type as TimeFieldConfig['type']) || 'time',
      });
    });

  return patched;
};

// Get arrival fields for split layout
export const getArrivalFields = (airline: AirlineCode, isRemote: boolean, soloLlegada: boolean = false): TimeFieldConfig[] => {
  if (airline === 'FEDEX') {
    const fedex = [...FEDEX_ARRIVAL_FIELDS];
    if (isRemote) fedex.push({ key: 'gpuOn', label: 'Puesta de GPU', type: 'time' });
    return applyTimeFieldOverrides(airline, fedex, ARRIVAL_ONLY_KEYS as Set<string>);
  }

  const hasStairs = AIRLINES_WITH_STAIRS.includes(airline);
  let fields = hasStairs ? [...ARRIVAL_FIELDS_WITH_STAIRS] : [...ARRIVAL_FIELDS_NO_STAIRS];

  if (isRemote) {
    fields.push({ key: 'gpuOn', label: 'Puesta de GPU', type: 'time' });
    // "Última Jardinera" vive en Vuelo de salida (justo antes de la búsqueda
    // de maleta): solo aparece aquí en llegada si no habrá sección de salida
    // (Sólo llegada), que es el único caso donde salida no se va a mostrar.
    if (soloLlegada) {
      fields.push({ key: 'busArrival', label: 'Última Jardinera', type: 'time' });
    }

    if (!hasStairs) {
      const stairsField: TimeFieldConfig = { key: 'stairsTime', label: 'Puesta Escalera', clockColor: 'green', type: 'time' };
      const chocksIdx = fields.findIndex(f => f.key === 'chocksOnArrival');
      fields.splice(chocksIdx + 1, 0, stairsField);
    }
  }

  // Air Canada exclusive: Último Carreteo (at the end of arrival fields)
  if (airline === 'AIR_CANADA') {
    fields.push({ key: 'lastTaxi', label: 'Último Carreteo', clockColor: 'green', type: 'time' });
  }

  return applyTimeFieldOverrides(airline, fields, ARRIVAL_ONLY_KEYS as Set<string>);
};

// Get departure fields for split layout
export const getDepartureFields = (
  airline: AirlineCode,
  isRemote: boolean,
  soloLlegada: boolean = false,
  soloSalida: boolean = false,
): TimeFieldConfig[] => {
  if (airline === 'FEDEX') {
    const fedex = [...FEDEX_DEPARTURE_FIELDS];
    // En "sólo salida" no hay bloque de llegada, y la PDA hace falta igual:
    // el avión se trabaja con ella. Se trae aquí para que no desaparezca.
    if (soloSalida) {
      const pda = FEDEX_ARRIVAL_FIELDS.find(x => x.key === 'lirReception');
      if (pda) fedex.unshift(pda);
    }
    if (isRemote) fedex.push({ key: 'gpuOff', label: 'Retirada de GPU', type: 'time' });
    const permitidas = new Set<string>(DEPARTURE_ONLY_KEYS as Set<string>);
    if (!isRemote) permitidas.delete('gpuOff');
    let salida = applyTimeFieldOverrides(airline, fedex, permitidas);
    if (!isRemote) salida = salida.filter(x => x.key !== 'gpuOff');
    return salida;
  }

  const hasStairs = AIRLINES_WITH_STAIRS.includes(airline) || isRemote;
  let fields = hasStairs ? [...DEPARTURE_FIELDS_WITH_STAIRS] : [...DEPARTURE_FIELDS_NO_STAIRS];

  if (isRemote) {
    fields.splice(fields.length - 1, 0, { key: 'gpuOff', label: 'Retirada de GPU', type: 'time' });

    // "Última Jardinera": justo encima de "Inicio Búsqueda Maleta". No aparece
    // aquí en modo Sólo llegada, donde se muestra en Vuelo de llegada en su lugar.
    if (!soloLlegada) {
      const bagSearchIdx = fields.findIndex(f => f.key === 'bagSearchStart');
      const jardineraField: TimeFieldConfig = { key: 'busArrival', label: 'Última Jardinera', type: 'time' };
      if (bagSearchIdx >= 0) {
        fields.splice(bagSearchIdx, 0, jardineraField);
      } else {
        fields.push(jardineraField);
      }
    }
  }

  // Air Canada exclusive: Llegada Tripulación + Aviso/Recibo LIR
  if (airline === 'AIR_CANADA') {
    const lirIdx = fields.findIndex(f => f.key === 'lirReception');
    const extras: TimeFieldConfig[] = [
      { key: 'crewArrival', label: 'Llegada Tripulación', clockColor: 'green', type: 'time' },
      { key: 'lirChangeNotice', label: 'Aviso Cambio de LIR', type: 'time' },
    ];
    if (lirIdx >= 0) fields.splice(lirIdx + 1, 0, ...extras);
    else fields.push(...extras);
  }

  // Restrict admin-override appended keys when not remote: gpuOff must only
  // appear on remote parkings, regardless of airline-specific overrides.
  const allowedKeys = new Set<string>(DEPARTURE_ONLY_KEYS as Set<string>);
  if (!isRemote) allowedKeys.delete('gpuOff');

  let result = applyTimeFieldOverrides(airline, fields, allowedKeys);
  if (!isRemote) result = result.filter(f => f.key !== 'gpuOff');
  return result;
};

// Fields to keep in "Sólo llegada" mode (arrival only)
const ARRIVAL_ONLY_KEYS: Set<keyof TurnaroundTimes> = new Set([
  'chocksOnArrival',
  'coordinatorApproval',
  'parkingArrival',
  'fedexSuperArrival',
  'transit',
  'transitBags',
  'stairsTime',
  'unloadingStart',
  'unloadingEnd',
  'firstBag',
  'gpuOn',
  'busArrival',
  'cargoArrival',
  'mailArrival',
  'aviArrival',
  'lastTaxi',
]);

// Fields to keep in "Sólo salida" mode (departure only)
const DEPARTURE_ONLY_KEYS: Set<keyof TurnaroundTimes> = new Set([
  'chocksOff',
  'ristraDeparture',
  'ropeCount',
  'ringCount',
  'specialEndLoading',
  'loadingStart',
  'loadingEnd',
  'firstBag',
  'lirReception',
  'lastHandBag',
  'dock1',
  'pushBackTime',
  'asu',
  'acu',
  'acuStart',
  'acuEnd',
  'cargoDeparture',
  'mailDeparture',
  'aviDeparture',
  'gpuOff',
  'bagSearchStart',
  'bagSearchEnd',
  'crewArrival',
  'lirChangeNotice',
  'lirNewReceived',
]);

export const getTimeFieldsForAirline = (airline: AirlineCode, isRemote: boolean, soloLlegada: boolean = false, soloSalida: boolean = false): TimeFieldConfig[] => {
  let baseFields: TimeFieldConfig[];

  if (airline === 'FEDEX') {
    baseFields = [...FIELDS_FEDEX];
  } else if (AIRLINES_WITH_STAIRS.includes(airline)) {
    baseFields = [...FIELDS_WITH_STAIRS];
  } else {
    baseFields = [...FIELDS_NO_STAIRS];
  }

  // Amazon-specific overrides
  if (airline === 'AMAZON') {
    baseFields = baseFields.map(f => {
      if (f.key === 'firstBag') return { ...f, label: 'Envío 1ª Ristra' };
      if (f.key === 'mailArrival') return { key: 'cargoDeparture', label: 'Cargo de Salida', type: 'boolean' } as TimeFieldConfig;
      return f;
    });
  }

  if (isRemote) {
    const remoteToAdd = (airline === 'AMAZON' || airline === 'FEDEX')
      ? REMOTE_FIELDS.filter(f => f.key !== 'busArrival')
      : [...REMOTE_FIELDS];
    baseFields = [...baseFields, ...remoteToAdd];

    if (!AIRLINES_WITH_STAIRS.includes(airline) && airline !== 'FEDEX') {
      baseFields.push(...REMOTE_STAIRS_FIELDS);
    }

    if (airline !== 'FEDEX') {
      const stairsField = baseFields.find(f => f.key === 'stairsTime');
      const retStairsField = baseFields.find(f => f.key === 'specialEndLoading');
      const chocksOffField = baseFields.find(f => f.key === 'chocksOff');
      const rest = baseFields.filter(f => f.key !== 'stairsTime' && f.key !== 'specialEndLoading' && f.key !== 'chocksOff' && f.key !== 'chocksOnArrival');
      const chocksOn = baseFields.find(f => f.key === 'chocksOnArrival');

      if (chocksOn && stairsField && retStairsField && chocksOffField) {
        baseFields = [chocksOn, chocksOffField, stairsField, retStairsField, ...rest];
      }
    }
  }

  if (soloLlegada) {
    baseFields = baseFields.filter(f => ARRIVAL_ONLY_KEYS.has(f.key));
  }

  if (soloSalida) {
    baseFields = baseFields.filter(f => DEPARTURE_ONLY_KEYS.has(f.key));
    if (airline === 'AMAZON') {
      baseFields = baseFields.filter(f => f.key !== 'firstBag');
    }
  }

  return applyTimeFieldOverrides(airline, baseFields);
};

/**
 * Los campos de hora que la escala muestra realmente, en su mismo orden.
 *
 * El PDF llamaba a `getTimeFieldsForAirline`, que es el selector heredado que
 * hoy sólo usan FedEx y Amazon. Para el resto de aerolíneas la escala se pinta
 * con `getArrivalFields` + `getDepartureFields`, y los dos listados se habían
 * separado: al PDF le faltaban entre 7 y 11 campos por aerolínea (búsqueda de
 * maleta, AVI, cargo y correo de salida, cierre de puertas de bodega…).
 *
 * Con esto el PDF deja de tener criterio propio: exporta lo que se ve.
 */
export const getEscalaTimeFields = (
  airline: AirlineCode,
  isRemote: boolean,
  soloLlegada: boolean = false,
  soloSalida: boolean = false,
): TimeFieldConfig[] => {
  if (!usesSplitLayout(airline)) {
    return getTimeFieldsForAirline(airline, isRemote, soloLlegada, soloSalida);
  }

  const llegada = soloSalida ? [] : getArrivalFields(airline, isRemote, soloLlegada);
  const salida = soloLlegada ? [] : getDepartureFields(airline, isRemote, soloLlegada, soloSalida);

  // Alguna clave puede salir en los dos bloques; en el PDF una fila basta.
  const vistas = new Set<string>();
  return [...llegada, ...salida].filter(f => {
    const k = String(f.key);
    if (vistas.has(k)) return false;
    vistas.add(k);
    return true;
  });
};

/** Claves de hora que delatan que se trabaja con escalera. */
const STAIRS_TIME_KEYS: Set<string> = new Set([
  'stairsTime', 'stairsRemovalArrival', 'stairsPlacementDeparture', 'specialEndLoading',
]);

/**
 * ¿La aerolínea trabaja con escalera estando en puerta, no sólo en remoto?
 *
 * Se deduce de los propios campos de hora de la escala en vez de mantener una
 * segunda lista a mano. Si en parking aparece "Puesta Escalera" o "Retirada
 * Escalera", es que se usa escalera y el equipo tiene que poder registrarse.
 *
 * Se hace así porque las dos listas ya se habían desincronizado: cinco
 * aerolíneas pedían la hora de la escalera pero no dejaban apuntar qué
 * escalera se había usado. Al leer los campos reales también se respetan los
 * ajustes del panel de administración, que `applyTimeFieldOverrides` aplica.
 */
export const airlineUsesStairsAtGate = (airline: AirlineCode): boolean => {
  const enParking = usesSplitLayout(airline)
    ? [...getArrivalFields(airline, false), ...getDepartureFields(airline, false)]
    : getTimeFieldsForAirline(airline, false);
  return enParking.some(f => STAIRS_TIME_KEYS.has(f.key as string));
};

// Airline prefixes for flight numbers
export const AIRLINE_PREFIXES: Record<string, string> = {
  FEDEX: '3V',
  AIR_CANADA: 'AC',
  AIR_CANADA_CARGO: 'AC',
  TRANSAVIA: 'TO',
  WIZZ: 'W',
  DAN_AIR: 'DN',
  TAP: 'TP',
  ITA: 'AZ0',
  NILE_AIR: 'NP',
  AEGEAN: 'A',
  PEGASUS: 'PC',
  SKYEXPRESS: 'GQ',
  // U5, comprobado en ARION: sus 14 vuelos son U5407/U5408, ninguno PQ. En
  // producción manda el catálogo, que tiene puesto «U» y también los reconoce.
  SKYUP: 'U5',
  AMAZON: 'ABR',
  A_JET: 'VF',
  ALBASTAR: 'AP',
  ICELANDAIR: 'FI',
  AZUL: 'AD',
  EUROWINGS: 'EW',
  /*
   * Air Malta va con KM, comprobado en ARION: KM586 de llegada y KM587 de
   * salida el 07/12/2026. No sale en el histórico de escalas porque ese día
   * la compañía todavía no estaba en el catálogo y el agente NO PUDO ABRIR LA
   * ESCALA; lo reportó de palabra.
   *
   * KM es el código que heredó KM Malta Airlines cuando Air Malta cerró en
   * marzo de 2024, así que es como ARION la va a nombrar de aquí en adelante.
   * En plataforma se la sigue llamando Air Malta.
   */
  AIR_MALTA: 'KM',
  CROATIA: 'OU',
  AIR_EST: 'AEG',
  SIN_MARCA: 'SM',
  WESTJET: 'WS',
  /*
   * Cargueras.
   *
   * Atlas va con 5Y, NO con GTI, aunque el cuadro de la oficina la llame
   * "GTI": comprobado en el histórico de ARION, 25 vuelos y todos 5Y8418,
   * 5Y8758, 5Y9476… GTI es su designador OACI y es como se la nombra de
   * palabra en plataforma, pero en el parte llega el código comercial.
   *
   * De BBN y CMA CGM no hay ni un vuelo en el histórico, así que su prefijo
   * es una suposición razonable (su código OACI) y habrá que confirmarlo el
   * día que aparezca una. La mercancía sí está bien, que es lo que importa.
   */
  BBN: 'BBT',
  CMA_CGM: 'CMA',
  ATLAS: '5Y',
  ATLAS_FLORES: '5Y',
};

// Resolves the active prefix for an airline, preferring the admin override
// stored in catalog_airlines.prefix and falling back to the built-in map.
// Parkings de terminal con finger que ARION publica SIN la "T" delante.
// Son la excepción a la regla de "sin T = remoto".
export const FINGER_PARKINGS_WITHOUT_T = ['70', '71', '72', '73', '74'];

/**
 * Decide si un parking es remoto a partir del código tal cual lo publica ARION.
 *
 * Regla operativa en LEMD: los puestos de terminal llegan con "T" delante
 * (T1, T17, T18…) y los que llegan sólo con número son remotos. La única
 * excepción es el grupo 70-74, que son de terminal con finger pese a no
 * llevar la T.
 *
 * Devuelve null cuando no hay código, para poder distinguir "no se sabe"
 * de "no es remoto" y no tocar el interruptor sin motivo.
 */
export const isRemoteParking = (parkingCode: string | null | undefined): boolean | null => {
  const clean = (parkingCode ?? '').replace(/\s+/g, '').toUpperCase();
  if (!clean) return null;
  if (clean.startsWith('T')) return false;
  if (FINGER_PARKINGS_WITHOUT_T.includes(clean)) return false;
  return true;
};

export const getAirlinePrefix = (airline: string | null | undefined): string => {
  if (!airline) return '';
  try {
    const ov = getCatalogSnapshot().airlines.find((a) => a.code === airline);
    if (ov && typeof ov.prefix === 'string' && ov.prefix.trim() !== '') {
      return ov.prefix;
    }
  } catch { /* ignore */ }
  return AIRLINE_PREFIXES[airline] || '';
};

// Cargo/Mail destination per airline (per-flow). Returns null when no aviso should appear.
export const getCargoMailDestination = (
  airline: AirlineCode,
  key: 'cargoArrival' | 'cargoDeparture' | 'mailArrival' | 'mailDeparture'
): string | null => {
  const isCargo = key === 'cargoArrival' || key === 'cargoDeparture';
  const isArrival = key === 'cargoArrival' || key === 'mailArrival';

  const map: Partial<Record<AirlineCode, { cargoArr: string | null; cargoDep: string | null; mailArr: string | null; mailDep: string | null }>> = {
    // Actualizado el 28/11/2026 contra el cuadro de la oficina.
    AEGEAN:           { cargoArr: 'Swissport', cargoDep: 'Swissport', mailArr: 'Swissport', mailDep: 'Swissport' },
    ITA:              { cargoArr: 'Swissport', cargoDep: 'Swissport', mailArr: 'Swissport', mailDep: 'Swissport' },
    // TAP pasó de Swissport a IAS, mercancía y correo.
    TAP:              { cargoArr: 'IAS',       cargoDep: 'IAS',       mailArr: 'IAS',       mailDep: 'IAS' },
    AMAZON:           { cargoArr: 'ACL',       cargoDep: 'ACL',       mailArr: null,        mailDep: null },
    AIR_CANADA:       { cargoArr: 'WFS1',      cargoDep: 'WFS4',      mailArr: 'Correos',   mailDep: 'Correos' },
    AIR_CANADA_CARGO: { cargoArr: 'WFS1',      cargoDep: 'WFS4',      mailArr: null,        mailDep: null },
    AZUL:             { cargoArr: 'WFS1',      cargoDep: 'WFS1',      mailArr: null,        mailDep: null },
    FEDEX:            { cargoArr: 'FedEx',     cargoDep: 'FedEx',     mailArr: null,        mailDep: null },
    PEGASUS:          { cargoArr: 'WFS2',      cargoDep: 'WFS4',      mailArr: null,        mailDep: null },
    NILE_AIR:         { cargoArr: 'Swissport', cargoDep: 'Swissport', mailArr: null,        mailDep: null },
    SKYEXPRESS:       { cargoArr: 'Swissport', cargoDep: null,        mailArr: null,        mailDep: null },
    // AJet dejó de ser Swissport en llegada: ahora WFS2.
    A_JET:            { cargoArr: 'WFS2',      cargoDep: null,        mailArr: null,        mailDep: null },
    WESTJET:          { cargoArr: 'WFS2',      cargoDep: null,        mailArr: null,        mailDep: null },
    /*
     * Croatia y Sky Up no estaban en esta tabla y sí en el cuadro, así que
     * sus escalas no avisaban de dónde dejar la mercancía.
     *
     * Croatia va corregido a bolígrafo en el cuadro: el correo de LLEGADA es
     * Correos y el de SALIDA es IAS. Son distintos, y es el único caso de la
     * tabla donde no coinciden: no "simplificar" poniendo el mismo en los dos.
     */
    CROATIA:          { cargoArr: 'IAS',       cargoDep: 'IAS',       mailArr: 'Correos',   mailDep: 'IAS' },
    SKYUP:            { cargoArr: 'WFS2-B',    cargoDep: 'WFS3',      mailArr: null,        mailDep: null },
    // Air Est ya existía; lo que faltaba era su almacén: Alaire.
    AIR_EST:          { cargoArr: 'Alaire',    cargoDep: 'Alaire',    mailArr: null,        mailDep: null },
    BBN:              { cargoArr: 'IAS',       cargoDep: 'IAS',       mailArr: null,        mailDep: null },
    CMA_CGM:          { cargoArr: 'IAS',       cargoDep: 'IAS',       mailArr: null,        mailDep: null },
    // Atlas y Atlas flores comparten salida y se separan en la llegada.
    ATLAS:            { cargoArr: 'WFS2',      cargoDep: 'WFS4 (atados W3)', mailArr: null,  mailDep: null },
    ATLAS_FLORES:     { cargoArr: 'WFS1',      cargoDep: 'WFS4',      mailArr: null,        mailDep: null },
  };

  const row = map[airline];
  if (!row) return null;
  if (isCargo) return isArrival ? row.cargoArr : row.cargoDep;
  return isArrival ? row.mailArr : row.mailDep;
};

// Get push back field (shown when pushBack=true and not remote)
export const getPushBackField = (): TimeFieldConfig => ({
  key: 'pushBackTime',
  label: 'Fin Push Back',
  clockColor: 'red',
  type: 'time',
});
