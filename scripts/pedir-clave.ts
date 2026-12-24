/**
 * De dónde sale la clave de cifrado de las copias.
 *
 * Tres sitios, en este orden, y el orden importa:
 *
 *  1. `--clave <base64>` en la línea de comandos. Funciona, pero es la PEOR
 *     opción y por eso está la primera sólo para no romper lo que ya hubiera
 *     escrito: lo que va en `argv` se queda en el historial del shell y lo ve
 *     cualquiera que haga `ps` mientras el programa corre. Se avisa al usarla.
 *  2. La variable de entorno `COPIAS_CLAVE`. Aceptable: no entra en el
 *     historial si se pone delante del comando, aunque sigue heredándose a
 *     los procesos hijos.
 *  3. Preguntándola por teclado sin enseñarla. Es lo que se usa por defecto, y
 *     lo único que no deja rastro en ninguna parte.
 *
 * Esto no es paranoia de más: perder la clave deja las copias inservibles para
 * siempre, y que se filtre las deja legibles para quien la tenga. Es el único
 * punto del sistema sin red debajo.
 */

/**
 * Quita lo que se cuela al PEGAR y no es parte de la clave.
 *
 * Muchas terminales envuelven lo pegado en `ESC[200~ … ESC[201~`. Como no se ve
 * nada al teclear, quien pega no tiene forma de saber que su clave llegó con
 * diez caracteres de más. También se quitan espacios (el de no separación
 * incluido) y las comillas de alrededor: ninguno existe en base64.
 */
export function limpiarTecleado(texto: string): string {
  return texto
    // eslint-disable-next-line no-control-regex
    .replace(/\x1b\[[0-9;]*[~A-Za-z]/g, '')
    .replace(/\s/g, '')
    .replace(/^["'«“]+|["'»”]+$/g, '');
}

/** Pregunta algo por teclado sin que se vea lo tecleado. */
export async function preguntarOculto(aviso: string): Promise<string> {
  const entrada = process.stdin;
  if (!entrada.isTTY) {
    throw new Error(
      'No hay terminal donde preguntar la clave.\n' +
      '    Si esto corre dentro de un script, pásala por el entorno:\n' +
      '    COPIAS_CLAVE=... node scripts/<programa>.ts ...',
    );
  }
  process.stdout.write(aviso);
  entrada.setRawMode(true);
  entrada.resume();

  return await new Promise<string>((listo, falla) => {
    const bytes: number[] = [];
    const acabar = (fn: () => void) => {
      entrada.setRawMode(false);
      entrada.pause();
      entrada.removeListener('data', alTeclear);
      process.stdout.write('\n');
      fn();
    };
    const alTeclear = (trozo: Buffer) => {
      for (const byte of trozo) {
        if (byte === 3) { acabar(() => falla(new Error('Cancelado.'))); return; }   // Ctrl-C
        if (byte === 13 || byte === 10) { acabar(() => listo(Buffer.from(bytes).toString('utf8'))); return; } // Intro
        if (byte === 127 || byte === 8) { bytes.pop(); continue; }   // Borrar
        bytes.push(byte);
      }
    };
    entrada.on('data', alTeclear);
  });
}

/**
 * La clave, venga de donde venga. `preguntar` se puede sustituir en las
 * pruebas, que es la razón de que sea un parámetro y no una llamada directa.
 */
export async function pedirClave(
  o: Record<string, string | boolean>,
  preguntar: (aviso: string) => Promise<string> = preguntarOculto,
): Promise<string> {
  if (typeof o.clave === 'string' && o.clave) {
    console.error(
      '⚠️  La clave pasada con --clave se queda en el historial del shell y\n' +
      '    la ve cualquiera que haga `ps`. Mejor no pasarla y teclearla\n' +
      '    cuando se pida, o ponerla en COPIAS_CLAVE.',
    );
    return o.clave;
  }
  if (process.env.COPIAS_CLAVE) return process.env.COPIAS_CLAVE;
  const clave = limpiarTecleado(await preguntar('Clave de las copias (no se verá al teclear): '));
  // Sólo el largo, nunca el contenido: basta para distinguir «no se pegó nada»
  // de «se pegó otra cosa», que a ciegas son el mismo fallo.
  console.error(`(recibidos ${clave.length} caracteres; una clave de copias tiene 44)`);
  return clave;
}
