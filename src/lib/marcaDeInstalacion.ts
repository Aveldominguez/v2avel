/**
 * La marca de instalación.
 *
 * 19/12/2026, 09:25. La app dejó de responder a los toques. A las 09:26:15
 * arrancó con el diario COMPLETAMENTE VACÍO —anoche tenía 400 anotaciones, su
 * tope— y sin latido anterior. Todo el almacenamiento local había
 * desaparecido. Ninguna línea del registro de toques, ninguna del detector de
 * ventana rota: la prueba del fallo se destruyó con el fallo.
 *
 * Nada de la app borra el almacén (se buscó: sólo hay borrados concretos de
 * borradores, cachés de logos y claves sueltas). Así que vino de fuera, y hay
 * dos culpables posibles que exigen respuestas opuestas:
 *
 *  · El usuario borró la app de la pantalla de inicio y la volvió a añadir.
 *    iOS borra los datos del sitio al quitar el icono. No es un fallo —pero
 *    hay que avisarle de que eso se lleva por delante las escalas que no
 *    hayan subido.
 *  · iOS tiró los datos por su cuenta (presión de almacenamiento). Eso sí es
 *    un fallo nuestro que arreglar, y además significa que el móvil no puede
 *    ser la única copia de nada.
 *
 * Desde el diario no se distinguen, y por eso existe este módulo. La marca se
 * escribe en DOS sitios con ciclos de vida distintos: `localStorage` y la
 * Cache Storage del service worker. Reinstalar se lleva los dos. Un desalojo
 * del almacén de scripts se lleva el primero y deja el paquete precargado.
 * Comparándolos al arrancar, la próxima vez la respuesta será inequívoca.
 */
import { anotar } from '@/lib/diario';

const CLAVE_LS = 'v2avel.marca';
const NOMBRE_CACHE = 'v2avel-marca';
const URL_MARCA = '/__marca-de-instalacion';

export interface Marca {
  /** Cuándo se instaló esto por primera vez. */
  desde: string;
  /** Cuántas veces ha arrancado la app desde entonces. */
  arranques: number;
}

export const esMarca = (x: unknown): x is Marca =>
  !!x && typeof x === 'object' &&
  typeof (x as Marca).desde === 'string' &&
  typeof (x as Marca).arranques === 'number';

/**
 * Qué ha pasado, comparando las dos marcas. Pura y sin efectos: es lo único
 * que hace falta probar.
 */
export type Veredicto =
  | 'normal'
  | 'primera-vez'
  | 'almacen-borrado'
  | 'cache-borrada';

export function diagnosticar(ls: Marca | null, cache: Marca | null): Veredicto {
  if (ls && cache) return 'normal';
  if (!ls && !cache) return 'primera-vez';
  // El paquete sigue precargado pero los datos no están: NO fue reinstalar.
  if (!ls && cache) return 'almacen-borrado';
  return 'cache-borrada';
}

/** Cómo contarlo en el diario. `null` cuando no hay nada que contar. */
export function comoContarlo(v: Veredicto, cache: Marca | null): string | null {
  if (v === 'normal') return null;
  if (v === 'primera-vez') {
    return 'primer arranque de esta instalación (o se borró y se volvió a añadir la app)';
  }
  if (v === 'almacen-borrado') {
    const desde = cache ? ` La instalación es del ${cache.desde.slice(0, 10)} y lleva ${cache.arranques} arranques.` : '';
    return 'EL ALMACÉN LOCAL SE BORRÓ SOLO: el paquete precargado sigue ahí, ' +
      'así que la app NO se ha reinstalado — los datos se han perdido sin que ' +
      'nadie los borre. Lo que no hubiera subido, se ha perdido.' + desde;
  }
  return 'se perdió el paquete precargado pero los datos siguen (caché desalojada)';
}

const leerLS = (): Marca | null => {
  try {
    const raw = localStorage.getItem(CLAVE_LS);
    if (!raw) return null;
    const m: unknown = JSON.parse(raw);
    return esMarca(m) ? m : null;
  } catch {
    return null;
  }
};

const escribirLS = (m: Marca): void => {
  try { localStorage.setItem(CLAVE_LS, JSON.stringify(m)); } catch { /* lleno */ }
};

const leerCache = async (): Promise<Marca | null> => {
  try {
    if (typeof caches === 'undefined') return null;
    const c = await caches.open(NOMBRE_CACHE);
    const r = await c.match(URL_MARCA);
    if (!r) return null;
    const m: unknown = await r.json();
    return esMarca(m) ? m : null;
  } catch {
    return null;
  }
};

const escribirCache = async (m: Marca): Promise<void> => {
  try {
    if (typeof caches === 'undefined') return;
    const c = await caches.open(NOMBRE_CACHE);
    await c.put(URL_MARCA, new Response(JSON.stringify(m), {
      headers: { 'Content-Type': 'application/json' },
    }));
  } catch { /* sin cachés */ }
};

/**
 * Cuánto almacenamiento queda.
 *
 * Si iOS está tirando los datos por presión de espacio, esto lo enseña antes
 * de que pase. Sólo se apunta cuando va justo: una línea por arranque con el
 * hueco libre no la lee nadie.
 */
export const APRETADO = 0.8;

export function comoContarElAlmacen(usado: number, tope: number): string | null {
  if (!tope || usado / tope < APRETADO) return null;
  const mb = (n: number) => (n / 1024 / 1024).toFixed(1);
  return `el almacén del móvil va al ${Math.round((usado / tope) * 100)} % ` +
    `(${mb(usado)} MB de ${mb(tope)} MB): iOS puede tirar los datos`;
}

/** Mira las dos marcas, lo cuenta si hay algo que contar, y las deja puestas. */
export async function revisarMarcaDeInstalacion(): Promise<Veredicto> {
  const ls = leerLS();
  const cache = await leerCache();
  const veredicto = diagnosticar(ls, cache);

  const texto = comoContarlo(veredicto, cache);
  if (texto) anotar(veredicto === 'almacen-borrado' ? 'bloqueo' : 'aviso', `al arrancar: ${texto}`);

  const nueva: Marca = {
    desde: ls?.desde ?? cache?.desde ?? new Date().toISOString(),
    arranques: Math.max(ls?.arranques ?? 0, cache?.arranques ?? 0) + 1,
  };
  escribirLS(nueva);
  await escribirCache(nueva);

  try {
    const e = await navigator.storage?.estimate?.();
    const aviso = e ? comoContarElAlmacen(e.usage ?? 0, e.quota ?? 0) : null;
    if (aviso) anotar('aviso', aviso);
  } catch { /* sin medidor */ }

  return veredicto;
}
