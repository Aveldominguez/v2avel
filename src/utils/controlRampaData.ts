/**
 * Traducción de una escala a la hoja de papel «CONTROL RAMPA» de Aviapartner.
 *
 * Es la hoja que se rellena a mano en plataforma y de la que nació la app. Se
 * respeta su rejilla tal cual para que se reconozca de un vistazo, con tres
 * decisiones tomadas con el usuario:
 *
 * - Las casillas que nunca se rellenan (TTL. BAGS A/C, FORMA DE CARGA, DESC.
 *   EXTRA, CGA EXTRA, N1 BULTOS, Nº BULTOS) se quitan: ese espacio hace falta.
 * - «JARD. SALIDA» pasa a llamarse «Última Jardinera», que es como se llama en
 *   la app, y «CIERRE BAGS» es el total de maletas facturadas de la salida.
 * - Todo lo que la app registra y no tiene casilla propia (VB del coordinador,
 *   ediciones de la LIR, muelles, ACU…) baja a «Otros registros», que se
 *   rellena solo con lo que tenga esa escala y esa aerolínea. Así cabe en un
 *   A4 sin perder un dato.
 */

import type { AirlineCode, FieldValue, TurnaroundTimes } from '@/types/turnaround';
import { getEscalaTimeFields, getPushBackField } from '@/types/turnaround';
import { getCompartmentsByAirline, isPairedHold, activeSubHolds } from '@/data/compartmentDefinitions';
import { getEquipmentCategories } from '@/data/equipmentDefinitions';
import { resumenMeteo } from '@/utils/meteoEscala';
import type { EquipmentSelection } from '@/data/equipmentDefinitions';
import { formatBaggageBelt } from './baggageBelt';
import { filledLirEditions } from './lirEditions';
import { camposQueCuelgan } from '@/lib/camposQueCuelgan';

export interface ControlRampaInput {
  flightNumber: string;
  date: Date;
  airline: AirlineCode;
  aircraftModel: string;
  isRemote: boolean;
  remoteLocation: string;
  tango: string;
  times: TurnaroundTimes;
  fieldValues: FieldValue[];
  observations: string;
  /** Nombre del capataz: el del perfil, o el correo si no hay nombre puesto. */
  capataz: string;
}

export interface ParejaDato { label: string; value: string }
export interface Contenedor { posicion: string; uld: string }

export interface ControlRampa {
  cabecera: {
    fecha: string;
    capataz: string;
    tipoAvion: string;
    matricula: string;
    coordinador: string;
  };
  vuelo: {
    llegada: string; origen: string; sta: string; parking: string; pushback: string;
    salida: string; destino: string; std: string;
  };
  /** Las dos filas de tiempos, en el orden de la hoja. */
  tiempos: ParejaDato[];
  bodegas: ParejaDato[];
  extras: ParejaDato[];
  especial: string[];
  codigos: string[];
  /** Resumen del viento durante la escala, vacío si no se registró. */
  meteo: string;
  /** Quién trabajó en la escala: label = nombre, value = función. */
  personal: ParejaDato[];
  equipos: ParejaDato[];
  contenedores: Contenedor[];
  observaciones: string;
  otros: ParejaDato[];
}

const V = (x: string | null | undefined): string => (x ?? '').toString().trim();

/**
 * Nombre de bodega para el papel: sin "Bodega" delante ni el emoji de puerta,
 * que en el PDF sale como un cuadrado. La puerta se marca con un asterisco.
 */
export const nombreBodega = (etiqueta: string): string =>
  etiqueta.replace(/^Bodega\s*/i, '').replace(/🚪/g, '*').replace(/\s+/g, ' ').trim();
const siNo = (b: boolean | null | undefined): string => (b ? 'SÍ' : 'NO');

/** Claves de jardinera, en el orden en que las enseña la escala. */
const JARDINERAS: Array<keyof TurnaroundTimes> = ['busArrival', 'bus2', 'bus3', 'bus4', 'bus5', 'bus6'];

export const jardinerasConHora = (times: TurnaroundTimes): string[] =>
  JARDINERAS.map((k) => V(times[k] as string | null)).filter(Boolean);

/**
 * Casillas de la hoja que ya llevan un dato de la escala. Lo que no esté aquí
 * y tenga valor baja a «Otros registros»: así no se duplica ni se pierde nada.
 */
const EN_LA_HOJA = new Set<string>([
  'chocksOnArrival', 'stairsTime', 'loadingStart', 'loadingEnd', 'chocksOff',
  'unloadingStart', 'unloadingEnd', 'firstBag', 'transit', 'transitBags',
  'cargoArrival', 'cargoDeparture', 'gpuOn', 'gpuOff', 'asu', 'acu', 'cargoDoorsClosed',
  'ropeCount', 'ringCount', 'pushBackTime', 'aviArrival', 'aviDeparture', 'coordinator',
  'mailArrival', 'mailDeparture', 'bagSearchStart', 'bagSearchEnd',
  ...JARDINERAS.map(String),
]);

/**
 * Número de compartimento. Sale del nombre ("COMPARTIMIENTO 3 AFT" → 3) y, si
 * el nombre no lo lleva (el Bulk), de la primera cifra de sus bodegas: en el
 * A320 el bulk es la bodega 5, que en la hoja es BOD-5.
 */
export const numeroCompartimento = (nombre: string, etiquetasBodegas: string[] = []): string => {
  const m = nombre.match(/(\d+)/);
  if (m) return m[1];
  for (const etiqueta of etiquetasBodegas) {
    const n = etiqueta.match(/(\d)/);
    if (n) return n[1];
  }
  return '';
};

export function buildControlRampa(d: ControlRampaInput): ControlRampa {
  const t = d.times;
  const valor = (id: string): string => V(d.fieldValues.find((v) => v.fieldDefinitionId === id)?.value);

  // --- Jardineras: la hoja pide la primera, cuántas hubo y la última ---
  // «Última Jardinera» es la de hora más tardía, no la del campo que la app
  // llama así: con tres jardineras, la última es la tercera. Con una sola no
  // hay «posicionada» y «última» que distinguir, y se deja sólo la última.
  const jards = jardinerasConHora(t);
  const primeraJard = jards.length > 1 ? jards[0] : '';
  const ultimaJard = jards.length > 0 ? jards[jards.length - 1] : '';

  // --- Bodegas y contenedores, de los compartimentos de esa aerolínea/modelo ---
  const compartimentos = getCompartmentsByAirline(d.airline, d.aircraftModel);
  const bodegas: ParejaDato[] = [];
  const contenedores: Contenedor[] = [];

  for (const comp of compartimentos) {
    const contenido: string[] = [];
    // Una posición divisible aporta las posiciones que tenga puestas ese día:
    // el palé, o las dos mitades L y R.
    const sueltas = comp.holds.flatMap((h) =>
      isPairedHold(h) ? [h.left, h.right] : activeSubHolds(h, valor),
    );
    for (const hold of sueltas) {
      const v = valor(hold.id);
      if (!v) continue;
      contenido.push(v);
      // Sólo los compartimentos paletizados (ITA y TAP) van al control de
      // contenedores: en el resto el dato son bultos, no ULD.
      if (comp.holdStyle === 'ita') {
        contenedores.push({ posicion: nombreBodega(hold.label), uld: v });
      }
    }
    const n = numeroCompartimento(comp.compartmentName, sueltas.map((x) => x.label));
    if (n) bodegas.push({ label: `BOD-${n}`, value: contenido.join(' · ') });
  }

  // --- Equipaje y cargo especial: se marca lo que la app sabe ---
  const especial: string[] = [];
  if (t.aviArrival) especial.push('AVI llegada');
  if (t.aviDeparture) especial.push('AVI salida');
  if (t.mailArrival) especial.push('MAIL llegada');
  if (t.mailDeparture) especial.push('MAIL salida');

  // --- Códigos de carga/descarga que la app puede deducir ---
  const codigos: string[] = [];
  if (V(t.bagSearchStart) || V(t.bagSearchEnd)) {
    const desde = V(t.bagSearchStart);
    const hasta = V(t.bagSearchEnd);
    codigos.push(`Búsqueda de bags${desde || hasta ? ` (${desde || '—'} → ${hasta || '—'})` : ''}`);
  }

  // --- Equipos utilizados ---
  const categorias = getEquipmentCategories(d.aircraftModel);
  const equipos: ParejaDato[] = ((t.equipment ?? []) as EquipmentSelection[])
    .filter((e) => e.equipmentId)
    .flatMap((sel) => {
      const cat = categorias.find((c) => c.id === sel.categoryId);
      const item = cat?.items.find((i) => i.id === sel.equipmentId);
      if (!cat || !item) return [];
      return [{ label: cat.label, value: sel.percentage ? `${item.label} (${sel.percentage}%)` : item.label }];
    });

  // --- Meteorología ---
  // Una sola línea: la hoja va justísima de espacio y lo que hace falta ahí
  // es poder decir "ese día había rachas de 30 kt". El detalle va al informe.
  const meteo = resumenMeteo(t.meteo);

  // --- Personal de la escala ---
  // La hoja de papel ya tiene una casilla "PERSONAL / EQUIPOS ASIGNADOS
  // AVIÓN": el personal va ahí, que es donde el capataz lo busca.
  const personal: ParejaDato[] = (t.personal ?? [])
    .filter((x) => V(x?.nombre))
    .map((x) => ({ label: V(x.nombre), value: V(x.funcion) || '—' }));

  // --- Otros registros: lo que la escala tiene y la hoja no contempla ---
  const campos = [
    ...getEscalaTimeFields(d.airline, d.isRemote, t.soloLlegada, t.soloSalida),
    ...(!d.isRemote || t.pushBack ? [getPushBackField()] : []),
  ];
  const otros: ParejaDato[] = [];
  const yaPuesto = new Set<string>();
  /** Añade una fila si tiene valor y la hoja no la lleva ya en su sitio. */
  const bajarAOtros = (clave: string, label: string, bruto: unknown) => {
    if (EN_LA_HOJA.has(clave) || yaPuesto.has(clave)) return;
    yaPuesto.add(clave);
    if (typeof bruto === 'boolean') {
      if (bruto) otros.push({ label, value: 'SÍ' });
      return;
    }
    const v = V(bruto as string | null);
    if (v) otros.push({ label, value: v });
  };

  for (const campo of campos) {
    bajarAOtros(String(campo.key), campo.label, t[campo.key]);
    /*
     * Y lo que cuelga del campo: muelles 2º a 4º, jardineras, ristras, las
     * reediciones de la LIR y el recuento de un sí/no.
     *
     * Aquí sólo faltaban los muelles —264 escalas los tenían y la hoja no los
     * sacaba—, pero se piden todos a `camposQueCuelgan` igual que el PDF y el
     * registro. Los que la hoja ya lleva en su casilla (jardineras,
     * tránsitos) los filtra `EN_LA_HOJA`, así que no se duplica nada.
     */
    for (const extra of camposQueCuelgan(campo, d.airline)) {
      bajarAOtros(extra.key, extra.label, t[extra.key as keyof TurnaroundTimes]);
    }
  }

  // Datos de la escala que no son campos de hora pero interesan en la hoja.
  const equipaje = formatBaggageBelt(t.baggageBelt);
  if (equipaje) otros.push({ label: 'Equipaje', value: equipaje });
  if (V(t.scheduledEta)) otros.push({ label: 'ETA', value: V(t.scheduledEta) });
  if (V(t.scheduledEtd)) otros.push({ label: 'ETD', value: V(t.scheduledEtd) });
  if (t.soloLlegada) otros.push({ label: 'Modo', value: 'Sólo llegada' });
  if (t.soloSalida) otros.push({ label: 'Modo', value: 'Sólo salida' });

  const parking = V(d.tango) || V(d.remoteLocation);

  return {
    cabecera: {
      fecha: `${String(d.date.getDate()).padStart(2, '0')}/${String(d.date.getMonth() + 1).padStart(2, '0')}/${String(d.date.getFullYear()).slice(2)}`,
      capataz: d.capataz,
      tipoAvion: V(d.aircraftModel),
      matricula: V(t.matricula),
      coordinador: V(t.coordinator),
    },
    vuelo: {
      llegada: t.soloSalida ? '' : V(d.flightNumber),
      origen: V(t.originStation),
      sta: V(t.scheduledArrival),
      parking: parking + (d.isRemote ? ' (R)' : ''),
      pushback: V(t.pushBackTime),
      salida: t.soloLlegada ? '' : V(t.departureFlightNumber),
      destino: V(t.destStation),
      std: V(t.scheduledStd) || V(t.departureTime),
    },
    tiempos: [
      { label: 'CALZOS LLEG.', value: V(t.chocksOnArrival) },
      { label: 'ESC. POSIC.', value: V(t.stairsTime) },
      { label: 'JARD. POSIC.', value: primeraJard },
      { label: 'Nº JARD. LLEG.', value: jards.length ? String(jards.length) : '' },
      { label: 'COM. CARGA', value: V(t.loadingStart) },
      { label: 'FIN CARGA', value: V(t.loadingEnd) },
      { label: 'ÚLTIMA JARDINERA', value: ultimaJard },
      { label: 'CALZOS SAL.', value: V(t.chocksOff) },
      // El tránsito es un sí/no y, cuando lo hay, cuántos.
      { label: 'TRÁNSITOS', value: t.transit ? (V(t.transitBags) || 'SÍ') : 'NO' },
      { label: 'COM. DESC.', value: V(t.unloadingStart) },
      { label: '1ª MALETA', value: V(t.firstBag) },
      { label: 'FIN DESCARGA', value: V(t.unloadingEnd) },
      { label: 'CIERRE BODEGAS', value: V(t.cargoDoorsClosed) },
      { label: 'GPU', value: [V(t.gpuOn), V(t.gpuOff)].filter(Boolean).join(' → ') },
      { label: 'CGO LLEG.', value: siNo(t.cargoArrival) },
      { label: 'CGO SAL.', value: siNo(t.cargoDeparture) },
    ],
    bodegas,
    extras: [
      { label: 'ASU', value: t.asu ? (V(t.asuData) || 'SÍ') : 'NO' },
      { label: 'Nº CUERDAS', value: V(t.ropeCount) },
      { label: 'Nº ANILLAS', value: V(t.ringCount) },
    ],
    especial,
    codigos,
    meteo,
    personal,
    equipos,
    contenedores,
    observaciones: [
      V(d.observations),
      t.incidentReport?.descripcion
        ? `Incidencia${t.incidentReport.nombre ? ` (${t.incidentReport.nombre})` : ''}: ${t.incidentReport.descripcion}`
        : '',
    ].filter(Boolean).join('\n'),
    otros,
  };
}
