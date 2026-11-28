import { describe, it, expect, beforeEach } from 'vitest';
import { anotar, leerDiario, borrarDiario, diarioComoTexto } from './diario';

/**
 * El diario es lo que convierte «otra vez se bloqueó» en «aquí está la causa».
 * Si falla en silencio no sirve de nada, y si rompe la app es peor que no
 * tenerlo: por eso casi todo lo que se prueba aquí es que no estorba.
 */
describe('diario de a bordo', () => {
  beforeEach(() => { borrarDiario(); });

  it('apunta con hora, tipo y texto', () => {
    anotar('red', 'sin servidor');
    const [a] = leerDiario();
    expect(a.tipo).toBe('red');
    expect(a.texto).toBe('sin servidor');
    expect(a.t).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('no guarda la sesión del agente aunque venga en el error', () => {
    /*
     * Un error de red arrastra la dirección entera de la petición, y ahí
     * viaja la sesión. El reporte lo acaba leyendo el administrador: la
     * llave de otro no puede acabar en su pantalla.
     */
    anotar('error', 'falló GET /rest/v1/x?apikey=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abcdefghijklm.firmafirma');
    const t = diarioComoTexto();
    expect(t).not.toContain('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9');
    expect(t).toContain('«oculto»');
  });

  it('tapa también la firma de los enlaces de fotos', () => {
    anotar('error', 'no cargó /f/u1/foto.webp?exp=123&sig=deadbeefdeadbeef');
    expect(diarioComoTexto()).not.toContain('deadbeefdeadbeef');
  });

  it('se queda con lo último y no crece sin fin', () => {
    // localStorage es síncrono: un diario que crece sin tope acabaría
    // bloqueando la pantalla, que es el problema que viene a resolver.
    for (let i = 0; i < 400; i++) anotar('aviso', `n${i}`);
    const xs = leerDiario();
    expect(xs.length).toBeLessThanOrEqual(150);
    expect(xs[xs.length - 1].texto).toBe('n399');
  });

  it('recorta una anotación enorme en vez de tragársela entera', () => {
    anotar('error', 'x'.repeat(5000));
    expect(leerDiario()[0].texto.length).toBeLessThanOrEqual(500);
  });

  it('con el almacenamiento roto no revienta', () => {
    // Navegador en privado, cuota llena… el diario calla y la app sigue.
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new Error('lleno'); };
    expect(() => anotar('error', 'algo')).not.toThrow();
    Storage.prototype.setItem = real;
  });

  it('con basura guardada no revienta al leer', () => {
    localStorage.setItem('v2avel.diario', '{esto no es una lista');
    expect(leerDiario()).toEqual([]);
    expect(() => anotar('aviso', 'sigue')).not.toThrow();
  });

  it('en texto plano se lee con día y HORA LOCAL delante', () => {
    /*
     * En local, no en UTC. La app enseña las horas en local y el agente las
     * recuerda en local: un diario en UTC hace perder el tiempo justo cuando
     * se está buscando qué pasó y a qué hora.
     */
    anotar('guardado', 'bloqueado por subidas');
    expect(diarioComoTexto()).toMatch(/^\d{2}\/\d{2} \d{2}:\d{2}:\d{2} \[guardado\]/);
  });

  it('una fecha corrupta no rompe la lectura del diario', () => {
    localStorage.setItem('v2avel.diario', JSON.stringify([{ t: 'ni fecha ni nada', tipo: 'aviso', texto: 'x' }]));
    expect(() => diarioComoTexto()).not.toThrow();
    expect(diarioComoTexto()).toContain('ni fecha ni nada');
  });
});
