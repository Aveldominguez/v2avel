#!/usr/bin/env node
/**
 * Sube la versión de la app antes de publicar. ES EL ÚNICO SITIO QUE LA SUBE.
 *
 * Antes el servidor de desarrollo también la subía solo, con cada fichero
 * guardado. Daba dos problemas opuestos: quien trabaja editando y compilando
 * —o la máquina que despliega— nunca lo disparaba y la app se publicaba sin
 * avisar de que había versión nueva (pasó con quince cambios seguidos); y
 * quien sí tenía el servidor abierto inflaba el número con trabajo a medias
 * (el 18/12/2026 se publicó la 4.928 habiendo trabajado la 4.923).
 *
 * Ahora la versión sube cuando alguien decide publicar, y sólo entonces:
 *
 *   npm run version:subir
 */
import { readFileSync, writeFileSync } from 'node:fs';

const FICHERO = 'src/config/version.ts';
const fuente = readFileSync(FICHERO, 'utf-8');

const m = fuente.match(/APP_VERSION\s*=\s*'(\d+)\.(\d+)'/);
if (!m) {
  console.error(`No encuentro APP_VERSION en ${FICHERO}`);
  process.exit(1);
}

const nueva = `${m[1]}.${Number(m[2]) + 1}`;
writeFileSync(FICHERO, fuente.replace(/APP_VERSION\s*=\s*'[^']+'/, `APP_VERSION = '${nueva}'`), 'utf-8');

console.log(`Versión ${m[1]}.${m[2]} → ${nueva}`);
console.log('Ahora edita el changelog en', FICHERO, 'y compila: los usuarios verán esa lista.');
