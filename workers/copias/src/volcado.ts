/**
 * Qué se copia, cuándo y cómo se nombra.
 *
 * Todo lo de este fichero es decidible sin red, para poder probarlo. La parte
 * que habla con Supabase y con R2 está en `index.ts`.
 */

export type Cadencia = 'diaria' | 'semanal' | 'mensual';

export interface Tabla {
  nombre: string;
  /**
   * Por dónde se ordena para paginar. Sin un orden estable, dos páginas
   * seguidas pueden traer la misma fila y perderse otra.
   *
   * Casi todas son `id`, pero NO todas, y eso se comprobó contra la base de
   * datos en vez de darlo por hecho: `catalog_airlines` se identifica por
   * `code`, `equipment_state` por `unit_id` y `equipment_review_checks` por
   * dos columnas. Paginar por `id` en esas tres habría fallado en la primera
   * página, con la copia dándose por buena en las otras veintiséis.
   *
   * Varias columnas se separan por coma, como las espera `order=` de
   * PostgREST.
   */
  clave: string;
  /** En qué copias entra. */
  en: readonly Cadencia[];
  /**
   * Cuántas filas por página.
   *
   * Hay dos límites tirando en direcciones contrarias y el tamaño sale de
   * conciliarlos:
   *
   *  · La MEMORIA del Worker, 128 MB. Una página entra en memoria y además se
   *    cifra, así que ocupa el doble un instante. Las filas con JSONB gordo
   *    obligan a páginas cortas.
   *  · Las PETICIONES EXTERNAS: cada página es una consulta a Supabase, y el
   *    tope está en `[limits]` de wrangler.toml. En el plan gratuito eran 50 y
   *    la copia moría con «Too many subrequests»; en el de pago sobra sitio.
   *
   * Y por encima de 1.000 da igual lo que se ponga: es lo máximo que devuelve
   * PostgREST por respuesta.
   */
  porPagina: number;
  /**
   * Columnas que se vacían antes de cifrar. Van a cadena vacía y no se quitan,
   * porque son obligatorias y sin ellas la fila no entraría al restaurar.
   */
  tapar?: readonly string[];
}

const TODAS: readonly Cadencia[] = ['diaria', 'semanal', 'mensual'];
const SOLO_MENSUAL: readonly Cadencia[] = ['mensual'];

/**
 * Las tablas, con su tamaño medido en producción el 23/12/2026.
 *
 * El orden importa poco salvo por una cosa: las gordas van primero, para que
 * si el Worker se queda sin tiempo lo que falte sea lo pequeño y no al revés.
 */
export const TABLAS: readonly Tabla[] = [
  /*
   * 45 MB y JSONB enorme en cada fila (`times` y `field_values` rondan los
   * 60 campos). De 200 en 200: a 500 se junta medio volcado en memoria y el
   * Worker tiene 128 MB contados.
   */
  { nombre: 'turnarounds', clave: 'id', en: TODAS, porPagina: 400 },

  /*
   * 150 MB, el 70% de toda la base de datos, y SÓLO en la copia mensual.
   *
   * Es la caché de ARION: la sincronización la rellena entera cada día con
   * los ~9.660 vuelos de su ventana, así que no es un histórico, es una foto
   * de lo que ARION sirve hoy. Copiarla a diario serían 4,5 GB al mes de R2
   * por datos que se regeneran solos, y con eso la copia de lo que SÍ es
   * irrepetible —las escalas— saldría más cara y más lenta sin ganar nada.
   *
   * Va en la mensual y no en ninguna porque, aun siendo reproducible desde
   * ARION, si un día ARION deja de servir esa ventana no habría forma de
   * saber qué vuelos había. Doce fotos al año es un precio razonable por eso.
   *
   * De 400 en 400: medido el 24/12/2026, de 1.000 en 1.000 salían páginas de
   * 15 MB, y cada página ocupa varias veces su tamaño mientras se lee y se
   * cifra. Lo más grande que ha pasado de verdad son las de `turnarounds`, de
   * unos 10 MB. Como sólo corre el día 1, un fallo aquí tardaría un mes en
   * poder repetirse solo.
   */
  { nombre: 'scheduled_flights', clave: 'id', en: SOLO_MENSUAL, porPagina: 400 },

  { nombre: 'flight_cpm_data', clave: 'id', en: TODAS, porPagina: 5000 },
  { nombre: 'ac_load_sheet_data', clave: 'id', en: TODAS, porPagina: 1000 },
  { nombre: 'ac_bulk_data', clave: 'id', en: TODAS, porPagina: 1000 },

  // El trabajo de los agentes. Pequeñas y nada reproducibles: van siempre.
  { nombre: 'anotaciones', clave: 'id', en: TODAS, porPagina: 1000 },
  { nombre: 'informes', clave: 'id', en: TODAS, porPagina: 500 },
  { nombre: 'escala_personal', clave: 'id', en: TODAS, porPagina: 1000 },
  { nombre: 'escala_meteo', clave: 'id', en: TODAS, porPagina: 1000 },
  { nombre: 'issue_reports', clave: 'id', en: TODAS, porPagina: 500 },
  { nombre: 'turnaround_history', clave: 'id', en: TODAS, porPagina: 200 },

  // Equipos.
  { nombre: 'equipment_state', clave: 'unit_id', en: TODAS, porPagina: 1000 },
  { nombre: 'equipment_activity_log', clave: 'id', en: TODAS, porPagina: 5000 },
  { nombre: 'equipment_review_sessions', clave: 'id', en: TODAS, porPagina: 1000 },
  { nombre: 'equipment_review_checks', clave: 'session_id,unit_id', en: TODAS, porPagina: 1000 },

  // Quién es quién. Sin esto, al restaurar no se sabe de quién es cada escala.
  { nombre: 'profiles', clave: 'id', en: TODAS, porPagina: 1000 },
  { nombre: 'user_roles', clave: 'id', en: TODAS, porPagina: 1000 },
  { nombre: 'user_module_access', clave: 'id', en: TODAS, porPagina: 1000 },
  { nombre: 'admin_managed_users', clave: 'id', en: TODAS, porPagina: 1000 },

  // Catálogos: pequeños, pero rehacerlos a mano es un día de trabajo.
  { nombre: 'catalog_airlines', clave: 'code', en: TODAS, porPagina: 1000 },
  { nombre: 'catalog_aircraft_models', clave: 'id', en: TODAS, porPagina: 1000 },
  { nombre: 'catalog_compartments', clave: 'id', en: TODAS, porPagina: 1000 },
  { nombre: 'catalog_holds', clave: 'id', en: TODAS, porPagina: 1000 },
  { nombre: 'catalog_load_codes', clave: 'id', en: TODAS, porPagina: 1000 },
  { nombre: 'catalog_equipment_units', clave: 'id', en: TODAS, porPagina: 1000 },
  { nombre: 'catalog_equipment_categories', clave: 'id', en: TODAS, porPagina: 1000 },
  { nombre: 'catalog_time_field_overrides', clave: 'id', en: TODAS, porPagina: 1000 },
  { nombre: 'pending_airlines', clave: 'id', en: TODAS, porPagina: 1000 },
  /*
   * Esta tabla TAMBIÉN guarda la contraseña de ARION, además de
   * `arion_credentials`. Las primeras copias se la llevaron porque se miró el
   * nombre de las tablas y no sus columnas.
   */
  { nombre: 'arion_config', clave: 'id', en: TODAS, porPagina: 1000, tapar: ['password'] },
];

/**
 * Lo que NO se copia, y por qué. Esto no es un olvido, es una decisión.
 */
export const FUERA: readonly { tabla: string; porque: string }[] = [
  {
    tabla: 'arion_credentials',
    porque:
      'Son credenciales. Meterlas en un fichero que vive años fuera de aquí es ' +
      'crear un problema, no resolverlo: una copia filtrada de hace dos años daría ' +
      'acceso a ARION. Al restaurar se vuelven a escribir a mano, que es un minuto.',
  },
  {
    tabla: 'standalone_reports',
    porque:
      'Vacía y a punto de borrarse: los informes están en `informes`.',
  },
];

/** Las tablas que entran en una copia de esta cadencia. */
export const tablasDe = (cadencia: Cadencia): Tabla[] =>
  TABLAS.filter((t) => t.en.includes(cadencia));

/**
 * Dónde va cada cosa dentro del cubo.
 *
 * La fecha va delante y en ISO para que ordene sola, y la cadencia después
 * porque es lo que se mira para podar: las diarias caducan y las mensuales
 * se quedan bloqueadas para siempre.
 */
/**
 * El sello de una ejecución: `2026-12-23T0100`, en UTC.
 *
 * Lleva la hora y el minuto, y NO sólo la fecha, porque cada ejecución tiene
 * que escribir en su propia carpeta. Con la fecha a secas, un segundo intento
 * del mismo día pisaba al primero, y bajo el candado de R2 —que bloquea la
 * sobreescritura, no sólo el borrado— ese segundo intento fallaría para
 * siempre: una copia mensual que se corta a mitad se quedaría sin arreglo
 * posible hasta el mes siguiente.
 *
 * La fecha va delante, así que las carpetas siguen ordenando solas y siguen
 * encontrándose buscando por la fecha.
 */
export const selloDe = (ahora: Date): string =>
  `${ahora.toISOString().slice(0, 10)}T${ahora.toISOString().slice(11, 13)}${ahora.toISOString().slice(14, 16)}`;

export const carpetaDe = (sello: string, cadencia: Cadencia): string =>
  `copias/${cadencia}/${sello}`;

export const rutaDePagina = (
  sello: string, cadencia: Cadencia, tabla: string, pagina: number,
): string =>
  `${carpetaDe(sello, cadencia)}/${tabla}/${String(pagina).padStart(4, '0')}.ndjson.enc`;

export const rutaDelManifiesto = (sello: string, cadencia: Cadencia): string =>
  `${carpetaDe(sello, cadencia)}/manifiesto.json.enc`;

/**
 * La marca de que la copia está entera. Se escribe la ÚLTIMA.
 *
 * Es lo que distingue una copia buena de una que se quedó a medias porque al
 * Worker se le acabó el tiempo. Sin esto, una copia parcial tiene exactamente
 * el mismo aspecto que una completa, y eso se descubre el día que la
 * necesitas, que es el peor día posible para descubrirlo.
 */
export const rutaDeCompleta = (sello: string, cadencia: Cadencia): string =>
  `${carpetaDe(sello, cadencia)}/COMPLETA`;

/**
 * El filtro de PostgREST que pide «lo que va detrás de esta fila».
 *
 * Con una columna es `id=gt.X`. Con dos hay que decirlo entero —mayor en la
 * primera, o igual en la primera y mayor en la segunda—: pedir sólo «mayor en
 * la primera» se saltaría lo que quedase de la misma sesión de revisión.
 *
 * Dentro de un `or=(…)` la coma y el paréntesis son sintaxis, así que los
 * valores van entre comillas. Suelto (`id=gt.X`) NO: ahí las comillas se
 * tomarían como parte del valor.
 */
export function filtroDespuesDe(clave: string, ultima: Record<string, unknown>): string {
  const columnas = clave.split(',');
  const valor = (c: string): string => {
    const v = ultima[c];
    if (v === null || v === undefined) throw new Error(`la columna de orden «${c}» no viene en la fila`);
    return String(v);
  };
  if (columnas.length === 1) return `${columnas[0]}=gt.${encodeURIComponent(valor(columnas[0]))}`;

  const entreComillas = (c: string) => `"${valor(c).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  const ramas = columnas.map((c, i) => {
    const iguales = columnas.slice(0, i).map((x) => `${x}.eq.${entreComillas(x)}`);
    const mayor = `${c}.gt.${entreComillas(c)}`;
    return iguales.length ? `and(${[...iguales, mayor].join(',')})` : mayor;
  });
  return `or=${encodeURIComponent(`(${ramas.join(',')})`)}`;
}

/**
 * ¿Es creíble haber copiado `filas`, si había `antes` al empezar y `despues`
 * al acabar?
 *
 * Con la app parada tienen que ser iguales. Con gente trabajando, lo copiado
 * cae entre los dos totales, o muy cerca: una fila puede entrar en la copia y
 * borrarse después. De ahí el margen, que SÓLO existe si el total se ha
 * movido. Si está quieto y no cuadra, faltan filas y no hay más explicación.
 */
export function cuadra(filas: number, antes: number, despues: number): boolean {
  if (filas === antes) return true;
  if (!Number.isFinite(despues) || antes === despues) return false;
  const margen = Math.abs(despues - antes);
  return filas >= Math.min(antes, despues) - margen && filas <= Math.max(antes, despues) + margen;
}

/** Las filas con lo que no debe salir de casa ya vacío. */
export const taparColumnas = (
  filas: Record<string, unknown>[], tapar: readonly string[] = [],
): Record<string, unknown>[] =>
  tapar.length === 0 ? filas : filas.map((f) => {
    const limpia = { ...f };
    for (const c of tapar) if (c in limpia) limpia[c] = '';
    return limpia;
  });

/** Una fila por línea, que es lo que se lee sin cargarlo todo de golpe. */
export const aNdjson = (filas: readonly unknown[]): string =>
  filas.map((f) => JSON.stringify(f)).join('\n') + (filas.length ? '\n' : '');

export interface ResumenDeTabla {
  tabla: string;
  filas: number;
  paginas: number;
  bytes: number;
  /**
   * Las que decía la base de datos que había, para poder cotejarlas. Queda a
   * `null` si el servidor no mandó el total. Si no cuadra con `filas`, la
   * copia falla: es la comprobación que faltaba el día que `flight_cpm_data`
   * se quedó en 1.000 filas y la copia se dio por buena igualmente.
   */
  esperadas: number | null;
}

export interface Manifiesto {
  version: 1;
  fecha: string;
  /** La carpeta de ESTA ejecución: `2026-12-23T0100`. Dos intentos del mismo
   *  día tienen la misma `fecha` y distinto `sello`. */
  sello: string;
  cadencia: Cadencia;
  /** Cuándo empezó y cuándo acabó, para ver si se está acercando al límite. */
  empezada: string;
  terminada: string;
  tablas: ResumenDeTabla[];
  fuera: readonly { tabla: string; porque: string }[];
  /**
   * Lo que esta copia NO lleva aunque parezca que sí. Se escribe dentro del
   * propio manifiesto para que quien la abra dentro de tres años lo lea ahí
   * y no dependa de acordarse.
   */
  avisos: string[];
}

export const AVISOS: string[] = [
  'Las cuentas de acceso viven en el esquema `auth` de Supabase y NO salen aquí: ' +
  'esta copia se saca por la API de datos, que sólo ve `public`. Al restaurar, ' +
  '`profiles` y `user_roles` apuntarán a cuentas que hay que volver a crear. ' +
  'Para las cuentas hace falta la exportación propia de Supabase.',

  'Las fotos no están aquí: viven en el cubo de R2 `v2avel-fotos` y en Storage. ' +
  'Esta copia guarda las rutas, no las imágenes.',

  'Las credenciales de ARION están fuera a propósito (ver `fuera`), y la contraseña ' +
  'de `arion_config` va vacía: al restaurar hay que volver a escribirla.',
];
