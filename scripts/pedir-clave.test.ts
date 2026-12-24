import { describe, it, expect, vi, afterEach } from 'vitest';
import { pedirClave, limpiarTecleado } from './pedir-clave.ts';

afterEach(() => { delete process.env.COPIAS_CLAVE; vi.restoreAllMocks(); });

describe('de dónde sale la clave de las copias', () => {
  it('por defecto se pregunta por teclado, sin enseñarla', async () => {
    /*
     * Es la única vía que no deja rastro. Perder la clave deja las copias
     * inservibles para siempre; que se filtre las deja legibles para quien la
     * tenga. Es el único punto del sistema sin red debajo.
     */
    const preguntar = vi.fn(async () => 'LA-CLAVE\n');
    expect(await pedirClave({}, preguntar)).toBe('LA-CLAVE');
    expect(preguntar).toHaveBeenCalledOnce();
  });

  it('la variable de entorno gana a la pregunta', async () => {
    process.env.COPIAS_CLAVE = 'DEL-ENTORNO';
    const preguntar = vi.fn(async () => 'no-deberia-preguntar');
    expect(await pedirClave({}, preguntar)).toBe('DEL-ENTORNO');
    expect(preguntar).not.toHaveBeenCalled();
  });

  it('--clave funciona, pero avisa de por qué está mal', async () => {
    // Lo que va en argv se queda en el historial del shell y lo ve cualquiera
    // que haga ps mientras el programa corre.
    const aviso = vi.spyOn(console, 'error').mockImplementation(() => {});
    const preguntar = vi.fn(async () => 'no-deberia-preguntar');
    expect(await pedirClave({ clave: 'EN-LA-LINEA' }, preguntar)).toBe('EN-LA-LINEA');
    expect(preguntar).not.toHaveBeenCalled();
    expect(aviso.mock.calls[0][0]).toMatch(/historial del shell/);
  });

  it('un --clave vacío no cuenta como clave', async () => {
    // `--clave` sin valor lo deja a `true`, y `--clave ""` a cadena vacía:
    // ni una ni otra son una clave, así que se pregunta igual.
    const preguntar = vi.fn(async () => 'TECLEADA');
    expect(await pedirClave({ clave: '' }, preguntar)).toBe('TECLEADA');
    expect(await pedirClave({ clave: true }, preguntar)).toBe('TECLEADA');
  });
});

describe('lo que se cuela al pegar', () => {
  const CLAVE = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA+/8=';

  it.each([
    ['tal cual', CLAVE],
    ['envuelta por la terminal', `\x1b[200~${CLAVE}\x1b[201~`],
    ['con espacio de no separación', `${CLAVE}\u00a0`],
    ['entre comillas', `"${CLAVE}"`],
  ])('%s, llega la clave limpia', (_caso, pegado) => {
    expect(limpiarTecleado(pegado)).toBe(CLAVE);
  });

  it('dice cuántos caracteres llegaron, pero nunca cuáles', async () => {
    const aviso = vi.spyOn(console, 'error').mockImplementation(() => {});
    await pedirClave({}, async () => `\x1b[200~${CLAVE}\x1b[201~`);
    const dicho = aviso.mock.calls.flat().join(' ');
    expect(dicho).toContain(String(CLAVE.length));
    expect(dicho).not.toContain(CLAVE);
  });
});
