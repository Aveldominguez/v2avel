// Los vuelos del día, del servidor y de la copia del móvil.
//
// El selector de escalas tiene que abrirse en rampa, que es donde la cobertura
// va y viene. Por eso lo que se descarga se guarda en el móvil: si al abrirlo
// no hay red, se enseña la última lista buena en vez de una pantalla vacía.

import { supabase } from '@/integrations/supabase/client';
import { isBackendReachable } from '@/lib/backendReachability';
import { aFormatoArion, type FilaArion } from '@/utils/escalasDelDia';

const CLAVE = (dateISO: string) => `vuelos_del_dia_${dateISO}`;

/** Las columnas que el selector necesita, ni una más. */
const COLUMNAS =
  'flight_number, departure_fn, airline_code, aircraft_type, registration, parking_code, source_station, sdt, edt, adt, cancelled, synced_at, flight_date';

export interface VuelosDelDia {
  filas: FilaArion[];
  /** Cuándo se bajó esta lista. Null si nunca se ha podido. */
  bajadaEl: string | null;
  /** La lista viene del móvil porque el servidor no contestó. */
  deLaCopia: boolean;
}

/**
 * La última lista buena guardada en el móvil, sin tocar la red.
 *
 * Es lo que se enseña al instante mientras se baja la de verdad: la lista de
 * un día entero cambia poco entre consulta y consulta, y mirar una lista de
 * hace diez minutos es infinitamente mejor que mirar una ruleta girando.
 */
export const copiaGuardada = (dateISO: string): VuelosDelDia | null => leerCopia(dateISO);

const leerCopia = (dateISO: string): VuelosDelDia | null => {
  try {
    const raw = localStorage.getItem(CLAVE(dateISO));
    if (!raw) return null;
    const g = JSON.parse(raw) as { filas: FilaArion[]; bajadaEl: string };
    if (!Array.isArray(g?.filas)) return null;
    return { filas: g.filas, bajadaEl: g.bajadaEl ?? null, deLaCopia: true };
  } catch {
    return null;
  }
};

const guardarCopia = (dateISO: string, filas: FilaArion[]) => {
  try {
    localStorage.setItem(CLAVE(dateISO), JSON.stringify({ filas, bajadaEl: new Date().toISOString() }));
  } catch {
    // El móvil está lleno. No es grave: la lista se vuelve a pedir al servidor.
  }
};

/** Borra las listas de días que ya no interesan a nadie. */
export const limpiarCopiasViejas = (dateISO: string) => {
  try {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith('vuelos_del_dia_') && k !== CLAVE(dateISO)) localStorage.removeItem(k);
    }
  } catch { /* sin almacenamiento */ }
};

/**
 * Trae los vuelos de llegada de un día.
 *
 * Se piden también las filas del día anterior y el siguiente porque
 * `flight_date` es a veces el día en que se sincronizó la fila, no el día en
 * que vuela el avión; el filtro de verdad lo hace `esDelDia` mirando la hora
 * programada. Sin esto, los vuelos de primera hora se quedan fuera.
 */
export async function cargarVuelosDelDia(dateISO: string): Promise<VuelosDelDia> {
  const dias = [dateISO];
  const m = dateISO.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const base = new Date(+m[1], +m[2] - 1, +m[3]);
    const iso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const antes = new Date(base); antes.setDate(antes.getDate() - 1);
    const despues = new Date(base); despues.setDate(despues.getDate() + 1);
    dias.push(iso(antes), iso(despues));
  }

  /*
   * Si la app ya sabe que no se llega al servidor, no se pide: se devuelve lo
   * guardado en el acto. Antes se intentaba igual y el selector se quedaba
   * girando los 20 s del tope de consulta antes de caer a la copia — y eso
   * sucede justo en rampa, que es donde el selector tiene que servir. El
   * 18/12/2026 hubo 2 h 24 min de servidor inalcanzable repartidas en catorce
   * cortes.
   */
  if (!isBackendReachable()) {
    const copia = leerCopia(dateISO);
    if (copia) return copia;
    return { filas: [], bajadaEl: null, deLaCopia: false };
  }

  try {
    const { data, error } = await supabase
      .from('scheduled_flights')
      .select(COLUMNAS)
      .eq('movement_type', 'A')
      .in('flight_date', dias)
      .limit(2000);

    /*
     * Supabase NO lanza: devuelve el fallo en `error` y `data` en null. Si no
     * se mira, un fallo de red pasa por "hoy no hay vuelos" — y encima se
     * guardaría esa nada en el móvil, borrando la lista buena que ya había.
     */
    if (error) throw error;

    const filas = (data ?? []) as FilaArion[];

    /*
     * Y tampoco se guarda una lista vacía. Con las reglas de acceso de
     * Supabase, una consulta sin permiso devuelve [] sin error ninguno: eso
     * no es "no hay vuelos", es "no me he enterado". Pisar la copia buena con
     * eso dejaría al operario sin lista justo cuando no tiene red.
     */
    if (filas.length > 0) guardarCopia(dateISO, filas);

    if (filas.length === 0) {
      const copia = leerCopia(dateISO);
      if (copia && copia.filas.length > 0) return copia;
    }

    return { filas, bajadaEl: new Date().toISOString(), deLaCopia: false };
  } catch (err) {
    console.warn('[vuelos] no se pudo bajar la lista del día', err);
    const copia = leerCopia(dateISO);
    if (copia) return copia;
    return { filas: [], bajadaEl: null, deLaCopia: false };
  }
}
