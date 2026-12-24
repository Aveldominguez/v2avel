/**
 * Prepara una restauración: convierte una copia en un fichero SQL.
 *
 * Igual que el lector, este programa NO SABE conectarse a ninguna base de
 * datos. Escribe un fichero, y quien decide dónde se ejecuta es una persona.
 *
 * Y el propio fichero se protege: lo primero que hace es mirar si donde lo
 * están ejecutando ya hay escalas o usuarios, y si los hay SE NIEGA. Lanzado
 * por error contra producción no cambia nada.
 *
 *   node scripts/restaurar-copia.ts --ayuda
 */
import { mkdir, open, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { claveDesdeBase64 } from '../workers/copias/src/cifrado.ts';
import { abrirCopia, opciones } from './leer-copia.ts';
import { pedirClave } from './pedir-clave.ts';

const AYUDA = `
Prepara una restauración de v2avel. No se conecta a nada: escribe un fichero SQL.

  node scripts/restaurar-copia.ts --carpeta <copia descargada>

  --carpeta <ruta>     La copia que bajó bajar-copia.ts.
  --salida <carpeta>   Dónde dejar el SQL. Por defecto, ./copia-abierta
  --ruta-original <r>  Si renombraste la carpeta, su ruta en el cubo.
  --ayuda

El fichero sólo funciona en una base de datos VACÍA que ya tenga las tablas,
o sea, un proyecto nuevo con las migraciones de supabase/migrations pasadas.
Si encuentra escalas o usuarios, se para sin tocar nada.

Lleva los datos SIN CIFRAR. Bórralo en cuanto termines.
`;

/** Cuántas filas van en cada INSERT. */
const POR_TANDA = 200;

const literal = (s: string): string => `'${s.replace(/'/g, "''")}'`;

/** Unas comillas de dólar que no aparezcan dentro del texto que envuelven. */
export function entreDolares(texto: string): string {
  let marca = '$copia$';
  for (let i = 0; texto.includes(marca); i++) marca = `$copia${i}$`;
  return `${marca}${texto}${marca}`;
}

/** Sólo nombres de tabla normales: van sueltos dentro del SQL. */
export function nombreSeguro(tabla: string): string {
  if (!/^[a-z_][a-z0-9_]*$/.test(tabla)) throw new Error(`nombre de tabla raro en el manifiesto: «${tabla}»`);
  return `public.${tabla}`;
}

/** Lo primero que se ejecuta: comprobar que aquí no hay nada que perder. */
export function sqlDeEntrada(tablas: string[], origen: string): string {
  return `-- Restauración de v2avel desde ${origen.replace(/[\r\n]/g, ' ')}
-- LLEVA DATOS SIN CIFRAR. Bórralo al terminar.
\\set ON_ERROR_STOP on
\\set QUIET on
BEGIN;

DO $guardia$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[${tablas.map((x) => literal(nombreSeguro(x))).join(', ')}] LOOP
    IF to_regclass(t) IS NULL THEN
      RAISE EXCEPTION 'Falta la tabla %. Pasa antes las migraciones de supabase/migrations.', t;
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM public.turnarounds) OR EXISTS (SELECT 1 FROM public.profiles) THEN
    RAISE EXCEPTION 'Esta base de datos YA TIENE escalas o usuarios. No se restaura encima. No se ha tocado nada.';
  END IF;
END $guardia$;

-- Los disparadores se apagan: si no, volverían a generar personal, meteo e
-- histórico que ya vienen en la copia, y cambiarían las fechas de modificación.
SET LOCAL session_replication_role = replica;

-- Las migraciones traen catálogos de fábrica. Mandan los de la copia.
TRUNCATE ${tablas.map(nombreSeguro).join(', ')};
`;
}

/** Los INSERT de una tabla, y la comprobación de que cabe todo lo que trae. */
export function* sqlDeTabla(tabla: string, lineas: string[]): Generator<string> {
  if (lineas.length === 0) return;
  const nombre = nombreSeguro(tabla);

  // Una columna que la tabla no tenga se perdería EN SILENCIO al insertar.
  const columnas = new Set<string>();
  for (const l of lineas) for (const c of Object.keys(JSON.parse(l) as object)) columnas.add(c);
  yield `
DO $columnas$
DECLARE faltan text;
BEGIN
  SELECT string_agg(c, ', ') INTO faltan
    FROM unnest(ARRAY[${[...columnas].map(literal).join(', ')}]) c
   WHERE NOT EXISTS (SELECT 1 FROM pg_attribute
                      WHERE attrelid = '${nombre}'::regclass AND attname = c AND NOT attisdropped);
  IF faltan IS NOT NULL THEN
    RAISE EXCEPTION 'En ${tabla} la copia trae columnas que aquí no existen: %', faltan;
  END IF;
END $columnas$;
`;
  for (let i = 0; i < lineas.length; i += POR_TANDA) {
    const json = `[${lineas.slice(i, i + POR_TANDA).join(',\n')}]`;
    yield `INSERT INTO ${nombre} SELECT * FROM jsonb_populate_recordset(null::${nombre}, ${entreDolares(json)}::jsonb);\n`;
  }
}

/** Lo último: contar, buscar huérfanas y, sólo si todo cuadra, confirmar. */
export function sqlDeSalida(cuentas: { tabla: string; filas: number }[]): string {
  return `
DO $cuentas$
DECLARE r record; hay bigint;
BEGIN
  FOR r IN SELECT * FROM (VALUES ${cuentas.map((c) => `(${literal(nombreSeguro(c.tabla))}, ${c.filas})`).join(', ')}) v(tabla, filas) LOOP
    EXECUTE format('SELECT count(*) FROM %s', r.tabla) INTO hay;
    IF hay <> r.filas THEN
      RAISE EXCEPTION '%: la copia tiene % filas y han entrado %. Se deshace todo.', r.tabla, r.filas, hay;
    END IF;
  END LOOP;
END $cuentas$;

-- Con los disparadores apagados tampoco se comprueban las claves foráneas, así
-- que se comprueban aquí. Sólo avisa: una fila suelta no invalida la copia.
DO $huerfanas$
DECLARE r record; sueltas bigint;
BEGIN
  FOR r IN
    SELECT c.conname, c.conrelid::regclass AS de, c.confrelid::regclass AS a,
           quote_ident(x.attname) AS col, quote_ident(y.attname) AS pk
      FROM pg_constraint c
      JOIN pg_attribute x ON x.attrelid = c.conrelid AND x.attnum = c.conkey[1]
      JOIN pg_attribute y ON y.attrelid = c.confrelid AND y.attnum = c.confkey[1]
     WHERE c.contype = 'f' AND cardinality(c.conkey) = 1
       AND c.connamespace = 'public'::regnamespace
       AND c.confrelid IN (SELECT oid FROM pg_class WHERE relnamespace = 'public'::regnamespace)
  LOOP
    EXECUTE format('SELECT count(*) FROM %s d WHERE d.%s IS NOT NULL AND NOT EXISTS (SELECT 1 FROM %s p WHERE p.%s = d.%s)',
                   r.de, r.col, r.a, r.pk, r.col) INTO sueltas;
    IF sueltas > 0 THEN RAISE WARNING '% filas de % apuntan a algo que no está en %', sueltas, r.de, r.a; END IF;
  END LOOP;
END $huerfanas$;

COMMIT;
\\echo 'Restauración terminada: ${cuentas.reduce((s, c) => s + c.filas, 0)} filas en ${cuentas.length} tablas.'
`;
}

async function main() {
  const o = opciones(process.argv.slice(2));
  if (o.ayuda || typeof o.carpeta !== 'string') { console.log(AYUDA); process.exit(o.ayuda ? 0 : 1); }

  const clave = await claveDesdeBase64(await pedirClave(o));
  const copia = await abrirCopia(
    o.carpeta, clave, typeof o['ruta-original'] === 'string' ? o['ruta-original'] : undefined,
  );
  if (!copia.completa) {
    throw new Error('Esta copia no tiene la marca COMPLETA: se quedó a medias. No se restaura desde ella.');
  }

  const m = await copia.manifiesto();
  const carpeta = typeof o.salida === 'string' ? o.salida : './copia-abierta';
  await mkdir(carpeta, { recursive: true });
  const destino = join(carpeta, `restaurar-${m.cadencia}-${m.sello ?? m.fecha}.sql`);

  await rm(destino, { force: true });
  // Sólo lo puede leer quien lo crea: son datos personales en claro.
  const f = await open(destino, 'wx', 0o600);
  try {
    await f.write(sqlDeEntrada(m.tablas.map((t) => t.tabla), `la copia ${m.cadencia} del ${m.fecha}`));
    for (const t of m.tablas) {
      for (const trozo of sqlDeTabla(t.tabla, await copia.lineas(t.tabla))) await f.write(trozo);
    }
    await f.write(sqlDeSalida(m.tablas));
  } catch (e) {
    // Medio fichero no sirve, y serían datos en claro olvidados en el disco.
    await f.close();
    await rm(destino, { force: true });
    throw e;
  }
  await f.close();

  console.log(`${m.tablas.reduce((s, t) => s + t.filas, 0)} filas de ${m.tablas.length} tablas → ${destino}`);
  console.log('⚠️  Lleva los datos SIN CIFRAR. Bórralo en cuanto termines.');
}

if (process.argv[1]?.endsWith('restaurar-copia.ts')) {
  main().catch((e) => {
    console.error(`\n${e instanceof Error ? e.message : e}\n`);
    process.exit(1);
  });
}
