/**
 * Descargador de copias de seguridad.
 *
 * Se trae una copia entera del cubo de R2 al disco, para después abrirla con
 * `leer-copia.ts`. Existe porque una copia de la que no sabes bajarte los
 * datos no es una copia: son 59 objetos sueltos y `wrangler` sólo sabe traer
 * uno por llamada.
 *
 * Igual que el lector, este programa NO SABE conectarse a Supabase. Sólo baja
 * ficheros. Así no hay forma de que una equivocación con los parámetros acabe
 * escribiendo en producción.
 *
 * Qué páginas se baja lo dice EL MANIFIESTO, no una suposición. El cubo no se
 * puede listar desde aquí, así que la alternativa sería pedir 0000, 0001, …
 * hasta que una diera 404 — y eso convierte un hueco en el medio (una página
 * que falta de verdad) en un final limpio, que es justo el fallo que ya nos
 * costó una copia dada por buena con el 83% de las filas fuera.
 *
 * Se ejecuta con Node 24 directamente, sin compilar:
 *
 *   node scripts/bajar-copia.ts --carpeta copias/diaria/2026-12-23T1900
 */
import { mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { claveDesdeBase64, descifrar } from '../workers/copias/src/cifrado.ts';
import { opciones } from './leer-copia.ts';
import { pedirClave } from './pedir-clave.ts';

const ejecutar = promisify(execFile);

/** El cubo y su jurisdicción. Si no coincide, `wrangler` no encuentra nada. */
const CUBO = 'v2avel-copias';
const JURISDICCION = 'eu';

/** Cuántas descargas a la vez. Cada una levanta un `wrangler`, que no es
 *  gratis; cuatro va sobrado y no satura la red ni la máquina. */
const A_LA_VEZ = 4;

const AYUDA = `
Descargador de copias de v2avel. No toca la base de datos: sólo baja ficheros.

  node scripts/bajar-copia.ts --carpeta <ruta en el cubo>

  --carpeta <ruta>   La copia que quieres, tal cual está en el cubo:
                     copias/diaria/2026-12-23T1900
                     El nombre te lo da /estado del Worker, o el panel de R2.
  --destino <ruta>   Dónde dejarla. Por defecto
                     ./copias-descargadas/<cadencia>/<sello>
  --clave <base64>   NO la pases así: se queda en el historial del shell y la
                     ve cualquiera que haga «ps». Si no la pasas, se pregunta
                     por teclado sin enseñarla, que es lo suyo.
  --ayuda            Esto.

Después, para abrirla:

  node scripts/leer-copia.ts --carpeta <destino> --manifiesto

La clave se pide al empezar, no al final: el manifiesto va cifrado y es él
quien dice qué páginas tiene cada tabla. Así, si la clave no es la buena, te
enteras antes de bajarte 44 MB que no se van a poder abrir.
`;

/**
 * Las rutas de todo lo que forma una copia, sacadas del manifiesto.
 *
 * Las tablas sin filas no tienen páginas y no se piden: pedirlas daría 404 y
 * ensuciaría el resultado con errores que no lo son.
 */
export const rutasDeLaCopia = (
  carpeta: string,
  manifiesto: { tablas: { tabla: string; paginas: number }[] },
): string[] => {
  const rutas: string[] = [];
  for (const t of manifiesto.tablas) {
    for (let i = 0; i < t.paginas; i += 1) {
      rutas.push(`${carpeta}/${t.tabla}/${String(i).padStart(4, '0')}.ndjson.enc`);
    }
  }
  return rutas;
};

/**
 * Dónde se deja por defecto:
 * `copias/diaria/2026-12-23T1900` → `./copias-descargadas/diaria/2026-12-23T1900`
 *
 * Conserva `<cadencia>/<sello>` como dos carpetas porque el lector deduce de
 * ahí la ruta con la que se cifró; con otro nombre no la abre. Y
 * `copias-descargadas/` está en .gitignore: lleva datos de la plantilla.
 */
export const destinoPorDefecto = (carpeta: string): string => {
  const trozos = carpeta.replace(/\/+$/, '').split('/');
  return `./copias-descargadas/${trozos.slice(-2).join('/')}`;
};

/** Reparte el trabajo en tandas, para no levantar 59 procesos de golpe. */
export const enTandas = <T>(cosas: T[], cuantas: number): T[][] => {
  const tandas: T[][] = [];
  for (let i = 0; i < cosas.length; i += cuantas) tandas.push(cosas.slice(i, i + cuantas));
  return tandas;
};

/** Baja un objeto del cubo. Devuelve `false` si no existe. */
async function traer(ruta: string, destino: string): Promise<boolean> {
  await mkdir(dirname(destino), { recursive: true });
  try {
    await ejecutar('npx', [
      'wrangler', 'r2', 'object', 'get', `${CUBO}/${ruta}`,
      '--file', destino, '--remote', '-J', JURISDICCION,
    ], { maxBuffer: 1024 * 1024 * 8 });
    return true;
  } catch (e) {
    const texto = e instanceof Error ? `${e.message}` : String(e);
    /*
     * Un 404 es información, no un fallo: así se sabe que falta la marca
     * COMPLETA. Cualquier otra cosa sí es un fallo y se deja salir, porque
     * tragárselo haría parecer que la copia está entera cuando no lo está.
     */
    if (/10007|does not exist|Not Found|404/i.test(texto)) return false;
    throw new Error(`No se pudo bajar ${ruta}:\n${texto}`);
  }
}

async function main() {
  const o = opciones(process.argv.slice(2));
  if (o.ayuda || !o.carpeta) { console.log(AYUDA); return; }

  // Hace falta YA, antes de bajar nada: el manifiesto va cifrado y es él quien
  // dice qué páginas tiene cada tabla.
  const clave = await claveDesdeBase64(await pedirClave(o));

  const carpeta = String(o.carpeta).replace(/\/+$/, '');
  const destino = String(o.destino ?? destinoPorDefecto(carpeta));
  await mkdir(destino, { recursive: true });

  // La marca primero: dice si la copia se terminó o se quedó a medias.
  const hayCompleta = await traer(`${carpeta}/COMPLETA`, join(destino, 'COMPLETA'));
  if (!hayCompleta) {
    console.error(
      '⚠️  Esta copia NO tiene la marca COMPLETA: se quedó a medias.\n' +
      '    Se baja igual —puede servir— pero le faltan tablas.',
    );
  }

  /*
   * Y ahora el manifiesto, que es el índice. Se descifra aquí mismo para
   * saber qué pedir: si la clave no es la buena, mejor enterarse antes de
   * bajarse 44 MB que no se van a poder abrir.
   */
  const rutaMan = `${carpeta}/manifiesto.json.enc`;
  if (!(await traer(rutaMan, join(destino, 'manifiesto.json.enc')))) {
    console.error(
      `No hay manifiesto en «${carpeta}».\n` +
      '    O la ruta está mal, o esa copia no llegó ni a empezar.\n' +
      '    El nombre exacto te lo da /estado del Worker, o el panel de R2.',
    );
    process.exit(1);
  }
  const sobre = new Uint8Array(await readFile(join(destino, 'manifiesto.json.enc')));
  const manifiesto = JSON.parse(new TextDecoder().decode(await descifrar(clave, sobre, rutaMan)));

  const rutas = rutasDeLaCopia(carpeta, manifiesto);
  const filas = manifiesto.tablas.reduce((s: number, t: { filas: number }) => s + t.filas, 0);
  console.log(
    `\nCopia ${manifiesto.cadencia} del ${manifiesto.fecha} (${manifiesto.sello ?? 'sin sello'})\n` +
    `${manifiesto.tablas.length} tablas · ${filas} filas · ${rutas.length} páginas\n`,
  );

  let hechas = 0;
  for (const tanda of enTandas(rutas, A_LA_VEZ)) {
    await Promise.all(tanda.map(async (ruta) => {
      const local = join(destino, ruta.slice(carpeta.length + 1));
      if (!(await traer(ruta, local))) {
        /*
         * Una página que el manifiesto declara y el cubo no tiene es una
         * copia rota. Se para: seguir bajando daría una carpeta que parece
         * completa y no lo es.
         */
        throw new Error(
          `Falta la página ${ruta}, que el manifiesto declara.\n` +
          '    Esta copia está incompleta en el propio cubo.',
        );
      }
      hechas += 1;
      process.stdout.write(`\r  ${hechas}/${rutas.length} páginas`);
    }));
  }
  process.stdout.write('\n');

  const bytes = (await Promise.all(
    rutas.map((r) => stat(join(destino, r.slice(carpeta.length + 1))).then((s) => s.size)),
  )).reduce((a, b) => a + b, 0);

  console.log(
    `\n${(bytes / 1024 / 1024).toFixed(1)} MB en ${destino}\n\n` +
    'Para abrirla:\n' +
    `  node scripts/leer-copia.ts --carpeta ${destino} --manifiesto\n` +
    `  node scripts/leer-copia.ts --carpeta ${destino} --tabla turnarounds --csv\n`,
  );
}

// Sólo se ejecuta si lo han llamado a él; si no, importarlo lanzaría la
// descarga, que es lo que rompía las pruebas del lector en su día.
if (process.argv[1]?.endsWith('bajar-copia.ts')) {
  main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
}
