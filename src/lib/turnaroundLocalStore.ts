// Local cache for turnarounds — enables offline reads and optimistic writes.
// Stored in localStorage as JSON arrays keyed by user_id. Volume is small (one
// record per escala) so localStorage (5 MB+) is sufficient and synchronous.
import { Turnaround, TurnaroundTimes, AirlineCode, FieldValue } from '@/types/turnaround';
import { getAirlineLogo, setAirlineLogo } from '@/lib/airlineLogoCache';
import { pruneByAge } from '@/lib/localStoreUpkeep';

const KEY = (userId: string) => `turnarounds_local_v1_${userId}`;

export interface LocalTurnaround {
  id: string;
  user_id: string;
  flightNumber: string;
  date: string;            // ISO yyyy-mm-dd
  airline: AirlineCode;
  times: TurnaroundTimes;
  fieldValues: Array<Omit<FieldValue, 'updatedAt'> & { updatedAt: string }>;
  observations: string;
  createdAt: string;       // ISO datetime
  updatedAt: string;       // ISO datetime
  _pendingSync?: boolean;  // true while not yet pushed to Supabase
  _localId?: string;       // present if id is a client-generated UUID
  /*
   * El servidor ha confirmado alguna vez que esta escala existe allí.
   *
   * Hace falta desde que las escalas se crean CON su identificador del móvil:
   * a partir de ahí `_localId === id` también en las ya subidas, y ese era el
   * único indicio que tenía `esCreacion` para decidir si tocaba crear o
   * actualizar. Sin esto, un guardado fallido de una escala ya subida se
   * reintentaría como creación, chocaría con la clave primaria, se daría por
   * bueno y el cambio del operario se perdería sin decir nada.
   */
  _enServidor?: boolean;
}

const readAll = (userId: string): LocalTurnaround[] => {
  try {
    const raw = localStorage.getItem(KEY(userId));
    const lista = raw ? (JSON.parse(raw) as LocalTurnaround[]) : [];
    // El logo no se guarda con cada escala: se repone desde la caché por
    // aerolínea, de modo que todo lo que lo usa lo sigue viendo igual.
    return lista.map(e => e.times?.airlineLogo
      ? e
      : { ...e, times: { ...e.times, airlineLogo: getAirlineLogo(e.airline) } });
  } catch {
    return [];
  }
};

/** Saca el logo a su caché por aerolínea y lo quita de la escala. */
const aligerar = (e: LocalTurnaround): LocalTurnaround => {
  const logo = e.times?.airlineLogo;
  if (!logo) return e;
  setAirlineLogo(e.airline, logo);
  return { ...e, times: { ...e.times, airlineLogo: null } };
};

/** Avisa UNA vez de que la copia local se ha quedado congelada. */
let avisadoAlmacenLleno = false;

const writeAll = (userId: string, list: LocalTurnaround[]): boolean => {
  const limpia = pruneByAge(list, new Date()).map(aligerar);
  try {
    localStorage.setItem(KEY(userId), JSON.stringify(limpia));
    avisadoAlmacenLleno = false;
    return true;
  } catch (e) {
    /*
     * Esto fallaba en silencio, y es grave: la copia local se queda
     * CONGELADA en un estado viejo. A partir de ahí, cualquier apertura de
     * escala que no consiga hablar con el servidor sirve esa copia vieja, y
     * antes el guardado automático la subía encima de la buena.
     *
     * El bloqueo del guardado automático ya evita el destrozo; esto saca el
     * problema a la luz para poder arreglarlo (hacer sitio en el móvil).
     */
    console.warn('turnaroundLocalStore: no se pudo escribir la copia local', e);
    if (!avisadoAlmacenLleno) {
      avisadoAlmacenLleno = true;
      try {
        window.dispatchEvent(new CustomEvent('almacen-local-lleno'));
      } catch { /* entorno sin ventana */ }
    }
    return false;
  }
};

export const localTurnaroundStore = {
  list(userId: string): LocalTurnaround[] {
    return readAll(userId).sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.createdAt < b.createdAt ? 1 : -1;
    });
  },

  get(userId: string, id: string): LocalTurnaround | null {
    return readAll(userId).find(t => t.id === id || t._localId === id) || null;
  },

  upsert(userId: string, t: LocalTurnaround) {
    const list = readAll(userId);
    const idx = list.findIndex(x => x.id === t.id || (t._localId && x._localId === t._localId));
    if (idx >= 0) list[idx] = t;
    else list.push(t);
    writeAll(userId, list);
  },

  upsertMany(userId: string, items: LocalTurnaround[]) {
    if (items.length === 0) return;
    const list = readAll(userId);
    const byKey = new Map(list.map(x => [x.id, x]));
    for (const it of items) byKey.set(it.id, { ...byKey.get(it.id), ...it });
    writeAll(userId, Array.from(byKey.values()));
  },

  remove(userId: string, id: string) {
    const list = readAll(userId).filter(x => x.id !== id && x._localId !== id);
    writeAll(userId, list);
  },

  /** Replace a local-generated id with the real server id after sync. */
  remapId(userId: string, localId: string, serverId: string) {
    const list = readAll(userId);
    const idx = list.findIndex(x => x.id === localId);
    if (idx < 0) return;
    list[idx] = { ...list[idx], id: serverId, _localId: localId, _pendingSync: false, _enServidor: true };
    writeAll(userId, list);
  },

  markSynced(userId: string, id: string) {
    const list = readAll(userId);
    const idx = list.findIndex(x => x.id === id || x._localId === id);
    if (idx < 0) return;
    list[idx] = { ...list[idx], _pendingSync: false, _enServidor: true };
    writeAll(userId, list);
  },
};

export const localToTurnaround = (l: LocalTurnaround): Turnaround => ({
  id: l.id,
  flightNumber: l.flightNumber,
  date: new Date(l.date),
  airline: l.airline,
  times: l.times,
  fieldValues: l.fieldValues.map(fv => ({ ...fv, updatedAt: new Date(fv.updatedAt) })),
  observations: l.observations,
  createdAt: new Date(l.createdAt),
  updatedAt: new Date(l.updatedAt),
});
