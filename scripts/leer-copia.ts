/**
 * Lector de copias de seguridad.
 *
 * Abre una copia y deja consultarla SIN TOCAR la base de datos de la app. Eso
 * es lo que lo distingue de restaurar: para contestar «qué pasó en marzo» no
 * hay que machacar lo que hay hoy. Restaurar encima para mirar algo es
 * exactamente lo que no se puede hacer.
 *
 * Por eso este programa NO SABE conectarse a Supabase. No es un olvido: no
 * tiene el código para hacerlo. Así no hay forma de que una equivocación con
 * los parámetros acabe escribiendo en producción.
 *
 * Se ejecuta con Node 24 directamente, sin compilar:
 *
 *   node scripts/leer-copia.ts --ayuda
 */
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { claveDesdeBase64, descifrar } from '../workers/copias/src/cifrado.ts';
import type { Manifiesto } from '../workers/copias/src/volcado.ts';
import { pedirClave } from './pedir-clave.ts';

const AYUDA = `
Lector de copias de v2avel. No toca la base de datos: sólo lee ficheros.

  node scripts/leer-copia.ts --carpeta <copia> [opciones]

  --carpeta <ruta>     La copia descargada del cubo (la que tiene COMPLETA).
  --clave <base64>     NO la pases así: se queda en el historial del shell y
                       la ve cualquiera que haga «ps». Si no la pasas, se
                       pregunta por teclado sin enseñarla, que es lo suyo.
  --manifiesto         Enseña qué lleva la copia y qué no.
  --tabla <nombre>     Abre una tabla y la deja en claro.
  --salida <carpeta>   Dónde dejar lo descifrado. Por defecto, ./copia-abierta
  --csv                Además del NDJSON, un CSV para abrir en Excel.
  --ruta-original <r>  Si renombraste la carpeta al descargarla, la ruta que
                       tenía en el cubo. Por ejemplo: copias/diaria/2026-03-01
  --ayuda

Ejemplos:

  # Qué hay dentro
  COPIAS_CLAVE=... node scripts/leer-copia.ts --carpeta ~/Descargas/2026-03-01 --manifiesto

  # Sacar las escalas de aquella copia a CSV
  COPIAS_CLAVE=... node scripts/leer-copia.ts --carpeta ~/Descargas/2026-03-01 \\
      --tabla turnarounds --csv
`;

function opciones(argv: string[]): Record<string, string | boolean> {
  const o: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const nombre = a.slice(2);
    const siguiente = argv[i + 1];
    if (siguiente && !siguiente.startsWith('--')) { o[nombre] = siguiente; i++; }
    else o[nombre] = true;
  }
  return o;
}

/**
 * La ruta con la que se cifró, que es la que va en la comprobación.
 *
 * Se deduce del nombre de la carpeta descargada, que normalmente conserva el
 * del cubo (`.../diaria/2026-03-01`). Pero una carpeta renombrada es de lo más
 * normal —se baja a Descargas y se le cambia el nombre sin pensarlo— y
 * entonces la copia no se abre. Eso, el día que hace falta, es una trampa, así
 * que `--ruta-original` deja decirla a mano.
 *
 * No debilita nada: sin la clave no se abre igual, y la atadura sigue
 * impidiendo cambiar la copia de una tabla por la de otra dentro de la misma
 * copia, que es de lo que protege.
 */
function rutaOriginal(carpeta: string, relativa: string, forzada?: string): string {
  if (forzada) return `${forzada.replace(/\/+$/, '')}/${relativa}`;
  const trozos = carpeta.replace(/\/+$/, '').split('/');
  const fecha = trozos.at(-1);
  const cadencia = trozos.at(-2);
  return `copias/${cadencia}/${fecha}/${relativa}`;
}

/**
 * Los nombres de las páginas que una copia declara: 0000, 0001, … Van con
 * cuatro cifras para que ordenen bien como texto, que es como las lista el
 * cubo y como las devuelve `readdir`: sin ellas, «10» iría antes que «9» y
 * las filas saldrían desordenadas al juntar las páginas.
 */
const paginasDeclaradas = (cuantas: number): string[] =>
  Array.from({ length: cuantas }, (_, i) => `${String(i).padStart(4, '0')}.ndjson.enc`);

const aCsv = (filas: Record<string, unknown>[]): string => {
  if (filas.length === 0) return '';
  // Todas las columnas que aparezcan en cualquier fila: en JSONB no todas las
  // filas traen las mismas claves.
  const columnas = [...new Set(filas.flatMap((f) => Object.keys(f)))];
  const celda = (v: unknown): string => {
    if (v === null || v === undefined) return '';
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [
    columnas.join(';'),
    ...filas.map((f) => columnas.map((c) => celda(f[c])).join(';')),
  ].join('\n') + '\n';
};

/** Una copia descargada, ya con su clave, lista para sacarle cosas. */
export interface CopiaAbierta {
  manifiesto(): Promise<Manifiesto>;
  /** Las filas de una tabla, una por línea y en JSON, sin interpretar. */
  lineas(tabla: string): Promise<string[]>;
  completa: boolean;
}

/**
 * Abre una copia del disco. Lo usan el lector y el que prepara restauraciones,
 * para que las comprobaciones sean UNAS y no dos versiones que se separen.
 */
export async function abrirCopia(
  carpeta: string, clave: CryptoKey, forzada?: string,
): Promise<CopiaAbierta> {
  /** Descifra y, si falla por la ruta, dice qué hacer en vez de dejarte a oscuras. */
  const abrir = async (relativa: string) => {
    const sobre = new Uint8Array(await readFile(join(carpeta, relativa)));
    try {
      return await descifrar(clave, sobre, rutaOriginal(carpeta, relativa, forzada));
    } catch (e) {
      if (!forzada && e instanceof Error && /no venía de/.test(e.message)) {
        throw new Error(
          `${e.message}\n\n` +
          '    Si renombraste la carpeta al descargarla es esto. Dile cuál era su\n' +
          '    ruta en el cubo, por ejemplo:  --ruta-original copias/diaria/2026-03-01',
        );
      }
      throw e;
    }
  };

  let leido: Manifiesto | undefined;
  const manifiesto = async (): Promise<Manifiesto> =>
    (leido ??= JSON.parse(new TextDecoder().decode(await abrir('manifiesto.json.enc'))));

  /*
   * Las páginas las dice el MANIFIESTO, no lo que haya en la carpeta.
   *
   * Antes esto hacía un `readdir` y se tragaba todos los `.enc` que
   * encontrase. Si una copia se repite el mismo día y la tabla ha encogido
   * —o cambia el tamaño de página—, la copia nueva pisa las primeras
   * páginas y las ÚLTIMAS DE LA VIEJA SE QUEDAN AHÍ. El lector las leía
   * como datos buenos: filas de otra ejecución mezcladas con las de esta,
   * y la marca COMPLETA diciendo que todo estaba en orden.
   *
   * El manifiesto va cifrado y autenticado junto con su ruta, así que es la
   * única fuente fiable de qué páginas forman esta copia.
   */
  const lineas = async (tabla: string): Promise<string[]> => {
    const dice = ((await manifiesto()).tablas ?? []).find((x) => x.tabla === tabla);
    if (!dice) {
      throw new Error(
        `El manifiesto de esta copia no menciona la tabla «${tabla}».\n` +
        '    Mira qué tablas lleva con:  --manifiesto',
      );
    }
    if (dice.paginas === 0) return [];

    const paginas = paginasDeclaradas(dice.paginas);
    const enDisco = (await readdir(join(carpeta, tabla))).filter((f) => f.endsWith('.enc')).sort();
    const sobran = enDisco.filter((f) => !paginas.includes(f));
    if (sobran.length) {
      console.error(
        `⚠️  La carpeta de «${tabla}» tiene ${sobran.length} página(s) que esta copia NO declara:\n` +
        `    ${sobran.join(', ')}\n` +
        '    Son restos de una ejecución anterior. Se IGNORAN: el manifiesto manda.',
      );
    }

    const salida: string[] = [];
    for (const pagina of paginas) {
      const claro = await abrir(`${tabla}/${pagina}`);
      for (const l of new TextDecoder().decode(claro).split('\n')) if (l) salida.push(l);
    }

    /*
     * Y se cuentan. Si no salen las que dice el manifiesto, algo falta o
     * sobra y NO se sigue: más vale quedarse sin el volcado y enterarse, que
     * trabajar sobre datos a medias creyéndolos completos.
     */
    if (salida.length !== dice.filas) {
      throw new Error(
        `El manifiesto dice ${dice.filas} filas de «${tabla}» y se han leído ${salida.length}.\n` +
        '    La copia está dañada o incompleta. No se escribe nada.',
      );
    }
    return salida;
  };

  const dentro = await readdir(carpeta, { withFileTypes: true });
  return { manifiesto, lineas, completa: dentro.some((d) => d.name === 'COMPLETA') };
}

async function main() {
  const o = opciones(process.argv.slice(2));
  if (o.ayuda || !o.carpeta) { console.log(AYUDA); process.exit(o.ayuda ? 0 : 1); }

  const carpeta = String(o.carpeta);
  const clave = await claveDesdeBase64(await pedirClave(o));
  const forzada = o['ruta-original'] ? String(o['ruta-original']) : undefined;

  const copia = await abrirCopia(carpeta, clave, forzada);

  // Lo primero: ¿está entera? Una copia sin la marca se quedó a medias.
  if (!copia.completa) {
    console.error(
      '⚠️  Esta copia NO tiene la marca COMPLETA: se quedó a medias.\n' +
      '    Se puede leer igual, pero le faltan tablas. Mira el manifiesto.',
    );
  }

  if (o.manifiesto) {
    const m = await copia.manifiesto();

    console.log(`\nCopia ${m.cadencia} del ${m.fecha}`);
    console.log(`Empezada ${m.empezada}, terminada ${m.terminada}\n`);
    console.log('Tablas:');
    for (const t of m.tablas.filter((x) => x.filas > 0)) {
      console.log(`  ${t.tabla.padEnd(32)} ${String(t.filas).padStart(7)} filas  ${(t.bytes / 1024).toFixed(0)} kB`);
    }
    const vacias = m.tablas.filter((x) => x.filas === 0);
    if (vacias.length) console.log(`  (${vacias.length} tablas sin filas)`);

    console.log('\nFuera de la copia, a propósito:');
    for (const f of m.fuera) console.log(`  ${f.tabla}: ${f.porque}`);
    console.log('\nOjo:');
    for (const a of m.avisos) console.log(`  · ${a}`);
    console.log();
    return;
  }

  if (o.tabla) {
    const tabla = String(o.tabla);
    const salida = String(o.salida ?? './copia-abierta');
    const lineas = await copia.lineas(tabla);
    if (lineas.length === 0) { console.error(`«${tabla}» no tiene filas en esta copia.`); process.exit(1); }

    await mkdir(salida, { recursive: true });
    const destino = join(salida, `${tabla}.ndjson`);
    await writeFile(destino, lineas.join('\n') + '\n');
    console.log(`${lineas.length} filas → ${destino}`);

    if (o.csv) {
      const filas = lineas.map((l) => JSON.parse(l) as Record<string, unknown>);
      const csv = join(salida, `${tabla}.csv`);
      await writeFile(csv, aCsv(filas));
      console.log(`${filas.length} filas → ${csv}`);
    }
    return;
  }

  console.log(AYUDA);
}

/*
 * Sólo se ejecuta si lo han llamado a él, y no si alguien lo importa.
 *
 * Sin esta comprobación, `main()` arrancaba con sólo importar el fichero: las
 * pruebas lo cargaban para probar `aCsv` y el programa se ponía a pedir una
 * carpeta y a llamar a `process.exit`. Lo mismo le pasaría a cualquier cosa
 * que mañana reutilice el lector.
 */
const meHanLlamado = process.argv[1]?.endsWith('leer-copia.ts');
if (meHanLlamado) {
  main().catch((e) => {
    console.error(`\n${e instanceof Error ? e.message : e}\n`);
    process.exit(1);
  });
}

export { aCsv, opciones, rutaOriginal, paginasDeclaradas };
