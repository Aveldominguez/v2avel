import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  FUERA, TABLAS, aNdjson, carpetaDe, rutaDeCompleta, rutaDePagina, rutaDelManifiesto,
  selloDe, tablasDe, cuadra, filtroDespuesDe, taparColumnas,
} from './volcado.ts';

describe('el catálogo de tablas', () => {
  it('no repite ninguna', () => {
    const nombres = TABLAS.map((t) => t.nombre);
    expect(new Set(nombres).size).toBe(nombres.length);
  });

  it('lo que está fuera no está también dentro', () => {
    const dentro = new Set(TABLAS.map((t) => t.nombre));
    for (const f of FUERA) expect(dentro.has(f.tabla)).toBe(false);
  });

  it('todo lo que se deja fuera dice por qué', () => {
    // Una tabla fuera sin motivo escrito es indistinguible de un olvido.
    for (const f of FUERA) expect(f.porque.trim().length).toBeGreaterThan(40);
  });

  it('todas tienen por dónde paginar', () => {
    for (const t of TABLAS) expect(t.clave.trim()).not.toBe('');
  });

  it('las tres que no se llaman «id» están puestas como son', () => {
    /*
     * Comprobado contra la base de datos, no supuesto. Si alguien las cambia
     * a `id` «por coherencia», la copia de esas tablas falla y las otras
     * veintiséis salen bien, así que el fallo pasa desapercibido.
     */
    const clave = (n: string) => TABLAS.find((t) => t.nombre === n)?.clave;
    expect(clave('catalog_airlines')).toBe('code');
    expect(clave('equipment_state')).toBe('unit_id');
    expect(clave('equipment_review_checks')).toBe('session_id,unit_id');
  });

  it('las páginas tienen un tamaño razonable', () => {
    for (const t of TABLAS) {
      expect(t.porPagina).toBeGreaterThan(0);
      expect(t.porPagina).toBeLessThanOrEqual(5000);
    }
  });

  it('la tabla del JSONB gordo va de pocas en pocas, por la memoria', () => {
    // ~29 KB por fila. A 400 son 11,6 MB por página, y cifrar la duplica un
    // instante. El Worker tiene 128 MB.
    expect(TABLAS.find((t) => t.nombre === 'turnarounds')?.porPagina).toBeLessThanOrEqual(400);
  });

  it('ninguna copia se pasa del tope de consultas a Supabase', () => {
    /*
     * El tope lo pone `[limits] subrequests` en wrangler.toml y se lee de ahí,
     * para que cambiarlo en un sitio y no en el otro se note. En el plan
     * gratuito eran 50 y la copia moría entera con «Too many subrequests»;
     * desde el 23/12/2026 el plan es de pago.
     *
     * Las filas son las medidas en producción el 24/12/2026. Se pide que sobre
     * sitio para crecer cuatro veces: si una tabla se dispara, esta prueba
     * avisa antes de que lo haga la copia.
     */
    const toml = readFileSync('workers/copias/wrangler.toml', 'utf8');
    const tope = Number(/^subrequests\s*=\s*(\d+)/m.exec(toml)![1]);
    const TOPE_DE_POSTGREST = 1000; // por respuesta, se pida lo que se pida
    const filas: Record<string, number> = {
      turnarounds: 1598, scheduled_flights: 9748, flight_cpm_data: 23817,
      equipment_activity_log: 2167, ac_load_sheet_data: 385, escala_meteo: 314,
    };
    for (const cadencia of ['diaria', 'semanal', 'mensual'] as const) {
      const consultas = tablasDe(cadencia).reduce((s, t) => {
        const paginas = Math.ceil((filas[t.nombre] ?? 1) / Math.min(t.porPagina, TOPE_DE_POSTGREST));
        // Con más de una página hay otra consulta al final: «¿queda algo?».
        return s + (paginas > 1 ? paginas + 1 : 1);
      }, 0);
      expect(consultas * 4, `la copia ${cadencia} hace ${consultas} consultas`).toBeLessThan(tope);
    }
  });
});

describe('qué entra en cada copia', () => {
  it('la caché de ARION sólo va en la mensual', () => {
    /*
     * Son 150 MB de los 215 de toda la base de datos, y se regeneran solos
     * cada día desde ARION. A diario serían 4,5 GB al mes por datos
     * reproducibles.
     */
    expect(tablasDe('diaria').map((t) => t.nombre)).not.toContain('scheduled_flights');
    expect(tablasDe('semanal').map((t) => t.nombre)).not.toContain('scheduled_flights');
    expect(tablasDe('mensual').map((t) => t.nombre)).toContain('scheduled_flights');
  });

  it('el trabajo de los agentes va en las tres', () => {
    for (const cadencia of ['diaria', 'semanal', 'mensual'] as const) {
      const nombres = tablasDe(cadencia).map((t) => t.nombre);
      for (const imprescindible of ['turnarounds', 'anotaciones', 'informes', 'profiles']) {
        expect(nombres).toContain(imprescindible);
      }
    }
  });

  it('las credenciales de ARION no van en ninguna', () => {
    for (const cadencia of ['diaria', 'semanal', 'mensual'] as const) {
      expect(tablasDe(cadencia).map((t) => t.nombre)).not.toContain('arion_credentials');
    }
  });

  it('la mensual lleva todo lo de la diaria y algo más', () => {
    const diaria = new Set(tablasDe('diaria').map((t) => t.nombre));
    const mensual = tablasDe('mensual').map((t) => t.nombre);
    for (const n of diaria) expect(mensual).toContain(n);
    expect(mensual.length).toBeGreaterThan(diaria.size);
  });
});

describe('dónde se guarda cada cosa', () => {
  it('la fecha va en ISO y delante, para que ordene sola', () => {
    expect(carpetaDe('2026-12-23T0100', 'diaria')).toBe('copias/diaria/2026-12-23T0100');
  });

  it('la cadencia va antes de la fecha, que es por donde se poda', () => {
    // Las diarias caducan; las mensuales se quedan bloqueadas. Si la fecha
    // fuera primero, no habría forma de poner una regla por cadencia.
    expect(carpetaDe('2026-12-23T0100', 'mensual').startsWith('copias/mensual/')).toBe(true);
  });

  it('las páginas van numeradas con ceros delante', () => {
    // Sin los ceros, la página 10 se ordena antes que la 2.
    expect(rutaDePagina('2026-12-23T0100', 'diaria', 'turnarounds', 0))
      .toBe('copias/diaria/2026-12-23T0100/turnarounds/0000.ndjson.enc');
    expect(rutaDePagina('2026-12-23T0100', 'diaria', 'turnarounds', 12))
      .toBe('copias/diaria/2026-12-23T0100/turnarounds/0012.ndjson.enc');
  });

  it('se ordenan bien de la 2 a la 10', () => {
    const rutas = [2, 10, 1].map((p) => rutaDePagina('2026-12-23T0100', 'diaria', 't', p));
    expect([...rutas].sort()).toEqual([rutas[2], rutas[0], rutas[1]]);
  });

  it('el manifiesto y la marca van en la carpeta de la copia', () => {
    const carpeta = carpetaDe('2026-12-23T0100', 'semanal');
    expect(rutaDelManifiesto('2026-12-23T0100', 'semanal')).toBe(`${carpeta}/manifiesto.json.enc`);
    expect(rutaDeCompleta('2026-12-23T0100', 'semanal')).toBe(`${carpeta}/COMPLETA`);
  });

  it('el manifiesto también va cifrado', () => {
    // Si fuera en claro, diría de qué tablas hay datos y cuántas filas.
    expect(rutaDelManifiesto('2026-12-23T0100', 'diaria').endsWith('.enc')).toBe(true);
  });
});

describe('el formato de las filas', () => {
  it('una fila por línea', () => {
    expect(aNdjson([{ a: 1 }, { a: 2 }])).toBe('{"a":1}\n{"a":2}\n');
  });

  it('acaba en salto de línea, para poder pegar páginas seguidas', () => {
    expect(aNdjson([{ a: 1 }]).endsWith('\n')).toBe(true);
  });

  it('sin filas no deja un salto suelto', () => {
    expect(aNdjson([])).toBe('');
  });

  it('un salto de línea dentro de un campo no parte la fila en dos', () => {
    /*
     * Hay informes con varios párrafos. En NDJSON el salto de dentro tiene que
     * ir escapado o la línea siguiente se lee como otra fila y revienta.
     */
    const salida = aNdjson([{ descripcion: 'primera\nsegunda' }]);
    expect(salida.split('\n').filter(Boolean)).toHaveLength(1);
    expect(JSON.parse(salida.trim()).descripcion).toBe('primera\nsegunda');
  });

  it('los acentos sobreviven', () => {
    const salida = aNdjson([{ autor: 'Óscar Dávila' }]);
    expect(JSON.parse(salida.trim()).autor).toBe('Óscar Dávila');
  });
});


describe('cada ejecución va a su propia carpeta', () => {
  it('el sello lleva la hora y el minuto, en UTC', () => {
    expect(selloDe(new Date('2026-12-23T01:00:00Z'))).toBe('2026-12-23T0100');
    expect(selloDe(new Date('2027-01-01T03:07:59Z'))).toBe('2027-01-01T0307');
  });

  it('dos intentos del mismo día NO comparten carpeta', () => {
    /*
     * Esto es lo que hace que el candado de R2 no sea una trampa. El candado
     * bloquea la SOBREESCRITURA, no sólo el borrado: si la copia mensual se
     * corta a mitad y el segundo intento escribiera en la misma carpeta,
     * chocaría con las páginas ya puestas y fallaría para siempre. Te
     * quedarías sin copia mensual de ese mes y sin forma de arreglarlo.
     */
    const primero = selloDe(new Date('2027-01-01T03:00:00Z'));
    const segundo = selloDe(new Date('2027-01-01T03:40:00Z'));
    expect(primero).not.toBe(segundo);
    expect(carpetaDe(primero, 'mensual')).not.toBe(carpetaDe(segundo, 'mensual'));
  });

  it('la fecha sigue delante, así que ordenan solas y se buscan por fecha', () => {
    const sellos = [
      selloDe(new Date('2026-12-23T01:00:00Z')),
      selloDe(new Date('2026-12-23T19:00:00Z')),
      selloDe(new Date('2026-12-24T01:00:00Z')),
    ];
    expect([...sellos].sort()).toEqual(sellos);
    expect(sellos.filter((s) => s.startsWith('2026-12-23'))).toHaveLength(2);
  });
});

describe('pedir lo que va detrás de una fila', () => {
  it('con una columna, y con el valor escapado para la URL', () => {
    expect(filtroDespuesDe('code', { code: 'A&B' })).toBe('code=gt.A%26B');
  });

  it('con dos, no se salta lo que queda del mismo grupo', () => {
    // «session_id mayor» a secas perdería el resto de unidades de la sesión.
    expect(decodeURIComponent(filtroDespuesDe('session_id,unit_id', { session_id: 's1', unit_id: 'u,2' })))
      .toBe('or=(session_id.gt."s1",and(session_id.eq."s1",unit_id.gt."u,2"))');
  });

  it('si falta la columna de orden se dice, en vez de pedir desde el principio', () => {
    expect(() => filtroDespuesDe('id', { otra: 1 })).toThrow(/id/);
  });
});

describe('si la cuenta es creíble', () => {
  it('con la app quieta tiene que ser exacta', () => {
    expect(cuadra(100, 100, 100)).toBe(true);
    expect(cuadra(99, 100, 100)).toBe(false);
  });
  it('si el total se ha movido, se admite sólo lo que se ha movido', () => {
    expect(cuadra(101, 100, 101)).toBe(true);
    expect(cuadra(99, 100, 98)).toBe(true);
    expect(cuadra(90, 100, 101)).toBe(false);
  });
  it('una tabla cortada en 1.000 filas no cuela por mucho que se mueva algo', () => {
    expect(cuadra(1000, 23817, 23820)).toBe(false);
  });
});

describe('las contraseñas no salen, estén en la tabla que estén', () => {
  it('la de arion_config va tapada en todas las copias', () => {
    expect(TABLAS.find((t) => t.nombre === 'arion_config')!.tapar).toContain('password');
  });
  it('se vacía el valor pero la columna sigue, y no se toca el original', () => {
    const fila = { id: 1, password: 'secreta' };
    expect(taparColumnas([fila], ['password'])).toEqual([{ id: 1, password: '' }]);
    expect(fila.password).toBe('secreta');
  });
});

it('scheduled_flights va en páginas que caben en la memoria del Worker', () => {
  // ~14 KB por fila de media: a 1.000 eran 15 MB por página, a 400 unos 6.
  expect(TABLAS.find((t) => t.nombre === 'scheduled_flights')!.porPagina).toBeLessThanOrEqual(400);
});
