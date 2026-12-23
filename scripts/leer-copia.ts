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

const AYUDA = `
Lector de copias de v2avel. No toca la base de datos: sólo lee ficheros.

  node scripts/leer-copia.ts --carpeta <copia> [opciones]

  --carpeta <ruta>     La copia descargada del cubo (la que tiene COMPLETA).
  --clave <base64>     La clave de cifrado. Mejor por variable de entorno:
                       COPIAS_CLAVE=... node scripts/leer-copia.ts ...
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

async function main() {
  const o = opciones(process.argv.slice(2));
  if (o.ayuda || !o.carpeta) { console.log(AYUDA); process.exit(o.ayuda ? 0 : 1); }

  const carpeta = String(o.carpeta);
  const claveB64 = String(o.clave ?? process.env.COPIAS_CLAVE ?? '');
  if (!claveB64) {
    console.error('Falta la clave. Pásala en COPIAS_CLAVE o con --clave.');
    process.exit(1);
  }
  const clave = await claveDesdeBase64(claveB64);
  const forzada = o['ruta-original'] ? String(o['ruta-original']) : undefined;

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

  // Lo primero: ¿está entera? Una copia sin la marca se quedó a medias.
  const dentro = await readdir(carpeta, { withFileTypes: true });
  if (!dentro.some((d) => d.name === 'COMPLETA')) {
    console.error(
      '⚠️  Esta copia NO tiene la marca COMPLETA: se quedó a medias.\n' +
      '    Se puede leer igual, pero le faltan tablas. Mira el manifiesto.',
    );
  }

  if (o.manifiesto) {
    const claro = await abrir('manifiesto.json.enc');
    const m = JSON.parse(new TextDecoder().decode(claro));

    console.log(`\nCopia ${m.cadencia} del ${m.fecha}`);
    console.log(`Empezada ${m.empezada}, terminada ${m.terminada}\n`);
    console.log('Tablas:');
    for (const t of m.tablas.filter((x: { filas: number }) => x.filas > 0)) {
      console.log(`  ${t.tabla.padEnd(32)} ${String(t.filas).padStart(7)} filas  ${(t.bytes / 1024).toFixed(0)} kB`);
    }
    const vacias = m.tablas.filter((x: { filas: number }) => x.filas === 0);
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
    await mkdir(salida, { recursive: true });

    const paginas = (await readdir(join(carpeta, tabla))).filter((f) => f.endsWith('.enc')).sort();
    if (paginas.length === 0) { console.error(`No hay páginas de «${tabla}» en esta copia.`); process.exit(1); }

    const lineas: string[] = [];
    for (const pagina of paginas) {
      const claro = await abrir(`${tabla}/${pagina}`);
      lineas.push(...new TextDecoder().decode(claro).split('\n').filter(Boolean));
    }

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

export { aCsv, opciones, rutaOriginal };
