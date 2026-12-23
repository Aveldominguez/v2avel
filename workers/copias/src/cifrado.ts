/**
 * Cifrado de las copias de seguridad.
 *
 * Una copia de seguridad guarda los datos de toda la plantilla y de la
 * operación entera. Es, en sí misma, el fichero más sensible del proyecto, y
 * vive fuera de aquí para siempre. Si el destino se compromete, los ficheros
 * tienen que ser ilegibles.
 *
 * Se cifra ANTES de salir y no se confía en que el destino cifre: que R2
 * cifre en reposo protege del disco, no de una credencial filtrada.
 *
 * AES-256-GCM. GCM y no CBC porque además de cifrar autentica: si alguien
 * cambia un byte del fichero, al descifrar salta en vez de devolver basura
 * silenciosamente.
 *
 * El mismo código lo usan el Worker que escribe las copias y el lector que
 * las abre en tu ordenador. Es a propósito: dos implementaciones del mismo
 * formato acaban separándose, y el día que se separan la copia no se puede
 * abrir, que es justo el día que importa.
 */

/** Marca al principio del fichero: dice qué es y en qué versión del formato. */
const MARCA = 'V2AVELC1';
const MARCA_BYTES = 8;
/** GCM pide 12 bytes. Ni más ni menos: con otro tamaño cambia el modo. */
const IV_BYTES = 12;

const texto = new TextEncoder();

/**
 * La clave, desde el secreto en base64.
 *
 * 32 bytes = AES-256. Se comprueba el tamaño a propósito: una clave corta no
 * da error al cifrar, simplemente cifra peor, y eso no se ve nunca.
 */
export async function claveDesdeBase64(b64: string): Promise<CryptoKey> {
  const limpio = (b64 ?? '').trim();
  if (!limpio) throw new Error('falta la clave de cifrado de las copias');

  let bruto: Uint8Array;
  try {
    const binario = atob(limpio);
    bruto = Uint8Array.from(binario, (c) => c.charCodeAt(0));
  } catch {
    throw new Error('la clave de cifrado no está en base64');
  }
  if (bruto.length !== 32) {
    throw new Error(`la clave de cifrado tiene que ser de 32 bytes y es de ${bruto.length}`);
  }
  return crypto.subtle.importKey('raw', bruto, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

/** Una clave nueva, en base64, para crear el secreto la primera vez. */
export function claveNuevaBase64(): string {
  const bruto = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bruto));
}

/**
 * Cifra y devuelve el sobre entero: marca + IV + cifrado.
 *
 * `atado` es la ruta del objeto dentro del cubo y va como dato autenticado
 * (AAD): no se cifra, pero entra en la comprobación. Así un fichero no se
 * puede mover a otro sitio del cubo ni colar en otra copia haciéndolo pasar
 * por otra tabla, porque al abrirlo desde su ruta nueva la comprobación
 * falla. Sin esto, alguien con acceso de escritura podría cambiar la copia
 * de `informes` por la de `profiles` y nadie se enteraría.
 */
export async function cifrar(
  clave: CryptoKey,
  datos: Uint8Array,
  atado: string,
): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const cifrado = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: texto.encode(atado) },
      clave,
      datos as unknown as ArrayBuffer,
    ),
  );

  const sobre = new Uint8Array(MARCA_BYTES + IV_BYTES + cifrado.length);
  sobre.set(texto.encode(MARCA), 0);
  sobre.set(iv, MARCA_BYTES);
  sobre.set(cifrado, MARCA_BYTES + IV_BYTES);
  return sobre;
}

/**
 * Abre un sobre. Falla si no es uno, si la ruta no es la suya o si está tocado.
 *
 * Los mensajes dicen qué pasa en concreto porque esto se usa el día malo, con
 * prisa, y «error al descifrar» no ayuda a nadie a las tres de la mañana.
 */
export async function descifrar(
  clave: CryptoKey,
  sobre: Uint8Array,
  atado: string,
): Promise<Uint8Array> {
  /*
   * Se mira la marca ANTES del tamaño, y no al revés.
   *
   * Un fichero de otra cosa y además corto —un zip, un PDF, lo que sea— con
   * el orden contrario respondía «demasiado corto», que manda a mirar si la
   * descarga se cortó cuando el problema es que ese fichero no es una copia.
   * El día que haga falta esto, el mensaje es la mitad del arreglo.
   */
  if (sobre.length < MARCA_BYTES) {
    throw new Error('el fichero está vacío o casi: no es una copia');
  }
  const marca = new TextDecoder().decode(sobre.subarray(0, MARCA_BYTES));
  if (marca !== MARCA) {
    throw new Error(`esto no es una copia de v2avel (pone «${marca}» y debería poner «${MARCA}»)`);
  }
  // Ya se sabe que es una copia: si no llega al mínimo, está truncada.
  if (sobre.length < MARCA_BYTES + IV_BYTES + 16) {
    throw new Error('la copia está truncada: le falta el final');
  }

  const iv = sobre.subarray(MARCA_BYTES, MARCA_BYTES + IV_BYTES);
  const cuerpo = sobre.subarray(MARCA_BYTES + IV_BYTES);
  try {
    const claro = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: texto.encode(atado) },
      clave,
      cuerpo as unknown as ArrayBuffer,
    );
    return new Uint8Array(claro);
  } catch {
    throw new Error(
      'no se ha podido abrir: o la clave no es la de esta copia, o el fichero está ' +
      `dañado, o no venía de «${atado}»`,
    );
  }
}
