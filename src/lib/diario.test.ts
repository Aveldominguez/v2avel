import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { anotar, leerDiario, borrarDiario, diarioComoTexto, resumirDiario, marcarDiarioEnviado, engancharDiario } from './diario';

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
    /*
     * El tope es de 400 para que quepa una JORNADA entera: el agente no puede
     * ponerse a mandar informes con el avión en puerta, así que lo manda al
     * terminar el turno y para entonces lo de primera hora tiene que seguir
     * ahí. Pero tope hay, porque escribir en el almacenamiento del móvil
     * bloquea la pantalla y eso es lo que venimos a evitar.
     */
    for (let i = 0; i < 1200; i++) anotar('aviso', `n${i}`);
    const xs = leerDiario();
    expect(xs.length).toBeLessThanOrEqual(400);
    expect(xs[xs.length - 1].texto).toBe('n1199');
  });

  it('no escribe en el almacenamiento en cada anotación', () => {
    /*
     * Ésta es la que importa. Cuando la red falla, los errores llegan en
     * ráfagas de decenas seguidas; una escritura por cada uno convertiría al
     * diario en la causa de las congelaciones que viene a diagnosticar.
     */
    const real = Storage.prototype.setItem;
    let escrituras = 0;
    Storage.prototype.setItem = function (...args: [string, string]) {
      if (args[0] === 'v2avel.diario') escrituras++;
      return real.apply(this, args);
    };
    for (let i = 0; i < 50; i++) anotar('error', `ráfaga ${i}`);
    const durante = escrituras;
    const xs = leerDiario(); // leer fuerza el volcado
    Storage.prototype.setItem = real;

    expect(durante).toBe(0);            // ni una escritura durante la ráfaga
    expect(xs.length).toBe(50);         // y no se pierde nada
    expect(escrituras).toBe(1);         // un solo volcado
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
    // La anotación empieza por la hora local. Delante va la cabecera de
    // versión, que marca con qué paquete se escribió lo que sigue.
    expect(diarioComoTexto()).toMatch(/^--- v[\d.]+ ---$/m);
    expect(diarioComoTexto()).toMatch(/^\d{2}\/\d{2} \d{2}:\d{2}:\d{2} \[guardado\]/m);
  });

  it('una fecha corrupta no rompe la lectura del diario', () => {
    localStorage.setItem('v2avel.diario', JSON.stringify([{ t: 'ni fecha ni nada', tipo: 'aviso', texto: 'x' }]));
    expect(() => diarioComoTexto()).not.toThrow();
    expect(diarioComoTexto()).toContain('ni fecha ni nada');
  });
});

/*
 * El contador que mintió el 16/12.
 *
 * El diario no se poda, así que la congelación del 09/12 viajaba en todos
 * los envíos y cada reporte decía «1 congelación» como si fuera nueva. Dos
 * reportes distintos del mismo día dijeron lo mismo, y era la misma de una
 * semana antes.
 */
describe('qué trae de nuevo el diario', () => {
  beforeEach(() => { borrarDiario(); localStorage.clear(); });

  it('antes de enviar nada, todo es nuevo', () => {
    anotar('error', 'uno');
    anotar('bloqueo', 'se quedó parada');
    const r = resumirDiario();
    expect(r.nuevas).toBe(2);
    expect(r.bloqueos).toBe(1);
    expect(r.bloqueosViejos).toBe(0);
  });

  it('lo ya enviado deja de contar como nuevo, pero no se oculta', () => {
    anotar('bloqueo', 'la del 09/12');
    marcarDiarioEnviado();

    const r = resumirDiario();
    expect(r.nuevas).toBe(0);
    expect(r.bloqueos).toBe(0);
    expect(r.bloqueosViejos).toBe(1);
    expect(r.total).toBe(1);
  });

  it('una congelación nueva después de enviar SÍ cuenta', () => {
    anotar('bloqueo', 'la vieja');
    marcarDiarioEnviado();
    anotar('bloqueo', 'ésta es de hoy');

    const r = resumirDiario();
    expect(r.bloqueos).toBe(1);
    expect(r.bloqueosViejos).toBe(1);
    expect(r.nuevas).toBe(1);
  });

  it('la versión se escribe una vez y sólo se repite cuando cambia', () => {
    anotar('aviso', 'una');
    anotar('aviso', 'dos');
    const cabeceras = diarioComoTexto().split('\n').filter((l) => l.startsWith('--- v'));
    expect(cabeceras).toHaveLength(1);
  });

  it('un diario de un paquete viejo, sin versión, se marca como tal', () => {
    localStorage.setItem('v2avel.diario', JSON.stringify([
      { t: new Date().toISOString(), tipo: 'aviso', texto: 'de antes' },
    ]));
    expect(diarioComoTexto()).toContain('versión sin registrar');
  });
});

/*
 * Lo que `console.error` deja escrito.
 *
 * Es la entrada principal del diario —casi todo lo que se lee de un fallo
 * entra por aquí— y no tenía ni una prueba. El 22/12/2026 dejó escrito
 * «Error saving: [object Object]» en el instante exacto en que nació la
 * W61701, y con eso no se pudo averiguar nada.
 */
describe('lo que console.error deja escrito', () => {
  let soltar: () => void;
  beforeEach(() => {
    borrarDiario();
    soltar = engancharDiario();
  });
  afterEach(() => soltar());

  const ultima = () => leerDiario().at(-1)?.texto ?? '';

  it('un error de Supabase sale legible, no como objeto', () => {
    console.error('Error saving:', { message: 'JWT expired', code: 'PGRST301' });
    expect(ultima()).toContain('JWT expired');
    expect(ultima()).not.toContain('[object Object]');
  });

  it('un Error cuyo mensaje no dice nada se identifica igual', () => {
    const e = new Error('[object Object]');
    e.name = 'PostgrestError';
    console.error('Error saving:', e);
    expect(ultima()).toContain('Error saving:');
    expect(ultima()).toContain('PostgrestError');
    expect(ultima()).not.toContain('[object Object]');
  });

  it('un Error normal conserva su mensaje tal cual', () => {
    console.error('Error saving:', new Error('Load failed'));
    expect(ultima()).toBe('Error saving: Load failed');
  });
});
