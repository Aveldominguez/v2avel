import { describe, it, expect } from 'vitest';
import { cifrar, claveDesdeBase64, claveNuevaBase64, descifrar } from './cifrado.ts';

const texto = new TextEncoder();
const leer = (b: Uint8Array) => new TextDecoder().decode(b);

const CLAVE = 'bfQ0mXh8kZ2pL5vR7tY9cA1dE3gJ6nM4qS8wU0xB2zI=';
const RUTA = 'copias/2026-12-23/diaria/turnarounds/0000.ndjson.enc';

describe('la vuelta entera', () => {
  it('lo que se cifra se vuelve a leer igual', async () => {
    const clave = await claveDesdeBase64(CLAVE);
    const original = '{"id":"e1","vuelo":"W47540"}\n{"id":"e2","vuelo":"TP1014"}\n';
    const sobre = await cifrar(clave, texto.encode(original), RUTA);
    expect(leer(await descifrar(clave, sobre, RUTA))).toBe(original);
  });

  it('el sobre no lleva el texto dentro a la vista', async () => {
    const clave = await claveDesdeBase64(CLAVE);
    const sobre = await cifrar(clave, texto.encode('Óscar Dávila'), RUTA);
    expect(leer(sobre)).not.toContain('Óscar');
  });

  it('dos veces lo mismo no da el mismo fichero', async () => {
    // Si saliera igual, se vería desde fuera qué copias no han cambiado.
    const clave = await claveDesdeBase64(CLAVE);
    const a = await cifrar(clave, texto.encode('igual'), RUTA);
    const b = await cifrar(clave, texto.encode('igual'), RUTA);
    expect(leer(a.subarray(8))).not.toBe(leer(b.subarray(8)));
  });

  it('aguanta un volcado grande de verdad', async () => {
    const clave = await claveDesdeBase64(CLAVE);
    const gordo = 'x'.repeat(2 * 1024 * 1024);
    const sobre = await cifrar(clave, texto.encode(gordo), RUTA);
    expect((await descifrar(clave, sobre, RUTA)).length).toBe(gordo.length);
  });
});

describe('lo que tiene que fallar', () => {
  it('con otra clave no se abre', async () => {
    const clave = await claveDesdeBase64(CLAVE);
    const otra = await claveDesdeBase64(claveNuevaBase64());
    const sobre = await cifrar(clave, texto.encode('secreto'), RUTA);
    await expect(descifrar(otra, sobre, RUTA)).rejects.toThrow(/no se ha podido abrir/);
  });

  it('un byte cambiado se nota, no devuelve basura', async () => {
    // Esto es lo que da GCM y no da CBC: la copia dañada avisa.
    const clave = await claveDesdeBase64(CLAVE);
    const sobre = await cifrar(clave, texto.encode('intacto'), RUTA);
    sobre[sobre.length - 3] ^= 0xff;
    await expect(descifrar(clave, sobre, RUTA)).rejects.toThrow(/dañado/);
  });

  it('un fichero movido de sitio no se abre desde el nuevo', async () => {
    /*
     * Con acceso de escritura al cubo, alguien podría cambiar la copia de una
     * tabla por la de otra. Al ir la ruta en la comprobación, no cuela.
     */
    const clave = await claveDesdeBase64(CLAVE);
    const sobre = await cifrar(clave, texto.encode('{"rol":"admin"}'), 'copias/x/diaria/user_roles/0000.ndjson.enc');
    await expect(
      descifrar(clave, sobre, 'copias/x/diaria/profiles/0000.ndjson.enc'),
    ).rejects.toThrow(/no venía de/);
  });

  it('un fichero que no es una copia lo dice claro', async () => {
    const clave = await claveDesdeBase64(CLAVE);
    const cualquiera = texto.encode('PK\u0003\u0004esto es un zip, no una copia');
    await expect(descifrar(clave, cualquiera, RUTA)).rejects.toThrow(/no es una copia de v2avel/);
  });

  it('un fichero vacío no se toma por una copia', async () => {
    const clave = await claveDesdeBase64(CLAVE);
    await expect(descifrar(clave, new Uint8Array(0), RUTA)).rejects.toThrow(/vacío o casi/);
  });

  it('una copia a medio descargar lo dice, y no la confunde con otra cosa', async () => {
    const clave = await claveDesdeBase64(CLAVE);
    const sobre = await cifrar(clave, texto.encode('entero'), RUTA);
    await expect(descifrar(clave, sobre.subarray(0, 20), RUTA)).rejects.toThrow(/truncada/);
  });
});

describe('la clave', () => {
  it('sin clave no se cifra nada', async () => {
    await expect(claveDesdeBase64('')).rejects.toThrow(/falta la clave/);
    await expect(claveDesdeBase64('   ')).rejects.toThrow(/falta la clave/);
  });

  it('una clave corta se rechaza en vez de cifrar peor', async () => {
    // 16 bytes cifran sin quejarse y dan AES-128. No se ve, así que se mira.
    const corta = btoa(String.fromCharCode(...new Uint8Array(16)));
    await expect(claveDesdeBase64(corta)).rejects.toThrow(/32 bytes y es de 16/);
  });

  it('algo que no es base64 se rechaza', async () => {
    await expect(claveDesdeBase64('esto no es base64 ñ')).rejects.toThrow(/no está en base64/);
  });

  it('la que se genera sirve para cifrar', async () => {
    const nueva = claveNuevaBase64();
    const clave = await claveDesdeBase64(nueva);
    const sobre = await cifrar(clave, texto.encode('va'), RUTA);
    expect(leer(await descifrar(clave, sobre, RUTA))).toBe('va');
  });

  it('cada clave que se genera es distinta', () => {
    expect(claveNuevaBase64()).not.toBe(claveNuevaBase64());
  });
});
