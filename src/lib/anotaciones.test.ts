/**
 * Fase 1 de PLAN_POR_BLOQUES.md.
 *
 * Lo que más importa aquí es que la marca de agua NO avance si la inserción no
 * entró: si avanzara, esas anotaciones se perderían para siempre y el registro
 * dejaría de valer como testigo. Es el mismo fallo que ya costó caro con
 * Supabase, que devuelve el error en vez de lanzarlo.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { FieldValue } from '@/types/turnaround';

const insert = vi.fn();
/** Lo que el servidor contesta cuando se le pregunta qué tiene ya anotado. */
type Contestación = { data: unknown[] | null; error: { message: string } | null };
const loQueHay = vi.fn((): Contestación => ({ data: [], error: null }));
vi.mock('@/integrations/supabase/client', () => {
  const cadena = () => {
    const eslabón = {
      insert: (...a: unknown[]) => insert(...a),
      // Desde el 22/12/2026 se manda con `upsert` + `ignoreDuplicates`, para
      // que el índice único de la base no tumbe tandas enteras. Comparte espía
      // con `insert` a propósito: lo que las pruebas miran son las filas.
      upsert: (...a: unknown[]) => insert(...a),
      select: () => eslabón,
      eq: () => eslabón,
      limit: () => Promise.resolve(loQueHay()),
    };
    return eslabón;
  };
  return { supabase: { from: () => cadena() } };
});

const alcanzable = vi.fn(() => true);
vi.mock('@/lib/backendReachability', () => ({
  isBackendReachable: () => alcanzable(),
}));

vi.mock('@/lib/cabeceraDelMovil', () => ({
  nombreDelAparato: () => 'iPhone 18.7',
}));

import {
  bloqueDelCampo,
  puedoFirmarlo,
  llaveDeAnotacion,
  loYaAnotado,
  olvidarLoYaAnotado,
  camposPorAnotar,
  marcaMasAlta,
  marcaDeLaEscala,
  guardarMarca,
  registrarAnotaciones,
  olvidarLaFila,
} from './anotaciones';

const ESCALA = '30151736-09e4-48d3-be62-e1642a271529';
const AGENTE = '41778992-28da-42e9-94ab-4d0b66164c62';
const OTRO = '3730e0e9-1a29-4b00-b972-88de1ae78000';

const campo = (id: string, valor: string, cuando: number): FieldValue =>
  ({ fieldDefinitionId: id, value: valor, updatedAt: new Date(cuando) }) as FieldValue;

describe('bloqueDelCampo', () => {
  it('una hora es del bloque tiempos, por su prefijo', () => {
    expect(bloqueDelCampo('tiempos.chocksOnArrival')).toBe('tiempos');
    expect(bloqueDelCampo('tiempos.cargoArrival')).toBe('tiempos');
  });

  /*
   * Las horas ganan: el prefijo lo pone `tiemposDelRegistro.ts` y no se
   * adivina, mientras que la lista de equipaje viene de la aerolínea y podría
   * tener un campo que se llamara igual que una clave de `times`.
   */
  it('y gana al equipaje si alguna aerolínea llamara igual a un campo suyo', () => {
    const equipaje = new Set(['tiempos.chocksOff']);
    expect(bloqueDelCampo('tiempos.chocksOff', equipaje)).toBe('tiempos');
  });

  it('las bodegas reales del 20/12 caen en bodegas', () => {
    expect(bloqueDelCampo('wizz-hold-a32111')).toBe('bodegas');
    expect(bloqueDelCampo('wizz-hold-a32133')).toBe('bodegas');
  });

  it('los compartimentos y el granel también', () => {
    expect(bloqueDelCampo('wizz-a321-comp2')).toBe('bodegas');
    expect(bloqueDelCampo('aegean-a320-bulk5')).toBe('bodegas');
    expect(bloqueDelCampo('aircanada-a333-aft')).toBe('bodegas');
    expect(bloqueDelCampo('wizz-hold-a32111-modo')).toBe('bodegas');
  });

  it('los pesos de Air Est van a pesos', () => {
    expect(bloqueDelCampo('airest-340f-w-b3')).toBe('pesos');
  });

  it('los códigos de equipaje se resuelven con la lista de la aerolínea', () => {
    const lista = new Set(['wizz-bt', 'wizz-by', 'wizz-daa']);
    expect(bloqueDelCampo('wizz-bt', lista)).toBe('equipaje');
    expect(bloqueDelCampo('wizz-daa', lista)).toBe('equipaje');
  });

  it('lo que no se reconoce no se inventa: va a otros', () => {
    expect(bloqueDelCampo('algo-nuevo-de-mañana')).toBe('otros');
  });

  it('la lista de la aerolínea manda sobre el patrón', () => {
    // Si algún día una aerolínea tuviera un código que parece compartimento,
    // la lista real decide.
    expect(bloqueDelCampo('rara-comp1', new Set(['rara-comp1']))).toBe('equipaje');
  });
});

describe('la marca de agua', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('sin marca previa vale cero y entra todo', () => {
    expect(marcaDeLaEscala(ESCALA)).toBe(0);
    const valores = [campo('a', '1', 1000), campo('b', '2', 2000)];
    expect(camposPorAnotar(valores, 0)).toHaveLength(2);
  });

  it('sólo entra lo tocado después de la marca', () => {
    const valores = [campo('a', '1', 1000), campo('b', '2', 5000)];
    const pendientes = camposPorAnotar(valores, 1000);
    expect(pendientes.map((v) => v.fieldDefinitionId)).toEqual(['b']);
  });

  it('la marca sube a la hora más alta de lo anotado', () => {
    const valores = [campo('a', '1', 1000), campo('b', '2', 5000)];
    expect(marcaMasAlta(valores)).toBe(5000);
  });

  it('la marca nunca baja', () => {
    expect(marcaMasAlta([campo('a', '1', 1000)], 9000)).toBe(9000);
  });

  it('una hora en texto se entiende igual', () => {
    const fv = { fieldDefinitionId: 'a', value: '1', updatedAt: '2026-12-20T08:09:48.659Z' } as unknown as FieldValue;
    expect(camposPorAnotar([fv], 0)).toHaveLength(1);
  });

  it('una basura por hora no rompe ni se cuela', () => {
    const fv = { fieldDefinitionId: 'a', value: '1', updatedAt: 'manzanas' } as unknown as FieldValue;
    expect(camposPorAnotar([fv], 0)).toHaveLength(0);
  });

  it('lo guardado se vuelve a leer', () => {
    guardarMarca(ESCALA, 1766221234567);
    expect(marcaDeLaEscala(ESCALA)).toBe(1766221234567);
  });
});

describe('registrarAnotaciones', () => {
  beforeEach(() => {
    localStorage.clear();
    // La caché de «lo que el servidor ya tiene» vive en el módulo y
    // sobreviviría de una prueba a otra.
    olvidarLoYaAnotado();
    olvidarLaFila();
    insert.mockReset();
    insert.mockResolvedValue({ error: null });
    loQueHay.mockClear();
    loQueHay.mockReturnValue({ data: [], error: null });
    alcanzable.mockReturnValue(true);
  });

  const once = () =>
    Array.from({ length: 11 }, (_, i) => campo(`wizz-hold-a3211${i}`, 'NIL', 1766217000000 + i * 1000));

  it('anota los once campos de bodega y mueve la marca', async () => {
    const valores = once();
    const n = await registrarAnotaciones(ESCALA, valores, AGENTE, 'Abel');
    expect(n).toBe(11);
    expect(marcaDeLaEscala(ESCALA)).toBe(1766217000000 + 10 * 1000);

    const filas = insert.mock.calls[0][0];
    expect(filas).toHaveLength(11);
    expect(filas[0]).toMatchObject({
      escala_id: ESCALA,
      bloque: 'bodegas',
      autor_id: AGENTE,
      autor_nombre: 'Abel',
      dispositivo: 'iPhone 18.7',
    });
    expect(filas[0].anotado_en).toBe(new Date(1766217000000).toISOString());
  });

  /*
   * El duplicado de la W61701, 22/12/2026.
   *
   * Entre 33 filas salió una repetida: la bodega 2 de proa con «16BY» dos
   * veces, el mismo `anotado_en` al milisegundo. Ni la marca de agua ni la
   * pregunta al servidor podían verlo: las dos comparan con lo que YA está
   * anotado, no la tanda contra sí misma.
   */
  it('dos veces el mismo campo y el mismo instante van en una sola fila', async () => {
    const repetido = [
      campo('wizz-hold-a32132', '16BY', 1766217000000),
      campo('wizz-hold-a32132', '16BY', 1766217000000),
    ];
    const n = await registrarAnotaciones(ESCALA, repetido, AGENTE, 'Abel');
    expect(n).toBe(1);
    expect(insert.mock.calls[0][0]).toHaveLength(1);
  });

  it('el mismo campo en DOS instantes distintos sí son dos filas', async () => {
    const dos = [
      campo('wizz-hold-a32132', '16BY', 1766217000000),
      campo('wizz-hold-a32132', '17BY', 1766217060000),
    ];
    const n = await registrarAnotaciones(ESCALA, dos, AGENTE, 'Abel');
    expect(n).toBe(2);
    expect(insert.mock.calls[0][0].map((f: { valor: string }) => f.valor)).toEqual(['16BY', '17BY']);
  });

  /*
   * Los duplicados del 22/12/2026, que aparecieron en LAS TRES escalas con
   * horas y no en una. Lo que los causa no es la tanda contra sí misma —eso
   * también se tapó— sino dos guardados a la vez: 94 ms de diferencia en la
   * PC1101 y 71 ms en la W61701, medidos por el `creado_en` del servidor.
   */
  it('dos guardados a la vez no mandan lo mismo dos veces', async () => {
    const valores = once();
    // Sin esperar al primero, que es justo lo que hace el formulario.
    const [a, b] = await Promise.all([
      registrarAnotaciones(ESCALA, valores, AGENTE, 'Abel'),
      registrarAnotaciones(ESCALA, valores, AGENTE, 'Abel'),
    ]);
    expect(a + b).toBe(11);
    const filas = insert.mock.calls.flatMap((c) => c[0] as unknown[]);
    expect(filas).toHaveLength(11);
  });

  it('el segundo en la fila sí manda lo que el primero no llevaba', async () => {
    const tarde = campo('wizz-hold-a32132', '16BY', 1766217000000 + 99_000);
    const [a, b] = await Promise.all([
      registrarAnotaciones(ESCALA, once(), AGENTE, 'Abel'),
      registrarAnotaciones(ESCALA, [...once(), tarde], AGENTE, 'Abel'),
    ]);
    expect(a + b).toBe(12);
    const filas = insert.mock.calls.flatMap((c) => c[0] as unknown[]) as { campo: string }[];
    expect(filas.filter((f) => f.campo === 'wizz-hold-a32132')).toHaveLength(1);
  });

  /*
   * El tercer duplicado de la PC1101 llegó SEIS MINUTOS después, no en la
   * misma milésima: para eso la marca tenía que haber bajado. Y bajaba, porque
   * el último en terminar escribía la suya aunque fuera más baja.
   */
  it('la marca no retrocede aunque el último guardado lleve menos', async () => {
    await registrarAnotaciones(ESCALA, once(), AGENTE, 'Abel');
    const alta = marcaDeLaEscala(ESCALA);
    guardarMarca(ESCALA, alta - 60_000);
    expect(marcaDeLaEscala(ESCALA)).toBe(alta);
  });

  it('y por eso no se reanota lo de antes en el guardado siguiente', async () => {
    const valores = once();
    await registrarAnotaciones(ESCALA, valores, AGENTE, 'Abel');
    guardarMarca(ESCALA, 1766217000000 - 1);
    insert.mockClear();
    const n = await registrarAnotaciones(ESCALA, valores, AGENTE, 'Abel');
    expect(n).toBe(0);
    expect(insert).not.toHaveBeenCalled();
  });

  /*
   * Y esto es lo que permite crear el índice único sin romper nada: una fila
   * que ya esté no puede tumbar la tanda entera.
   */
  it('se manda tolerando choques, para que el índice único no atasque nada', async () => {
    await registrarAnotaciones(ESCALA, once(), AGENTE, 'Abel');
    expect(insert.mock.calls[0][1]).toMatchObject({
      onConflict: 'escala_id,campo,anotado_en',
      ignoreDuplicates: true,
    });
  });

  it('el segundo guardado no repite lo ya anotado', async () => {
    const valores = once();
    await registrarAnotaciones(ESCALA, valores, AGENTE, 'Abel');
    insert.mockClear();
    const n = await registrarAnotaciones(ESCALA, valores, AGENTE, 'Abel');
    expect(n).toBe(0);
    expect(insert).not.toHaveBeenCalled();
  });

  it('si Supabase devuelve error, la marca NO avanza', async () => {
    insert.mockResolvedValue({ error: { message: 'rls' } });
    const n = await registrarAnotaciones(ESCALA, once(), AGENTE, 'Abel');
    expect(n).toBe(0);
    expect(marcaDeLaEscala(ESCALA)).toBe(0);
  });

  it('si la inserción revienta, la marca NO avanza', async () => {
    insert.mockRejectedValue(new Error('sin red'));
    const n = await registrarAnotaciones(ESCALA, once(), AGENTE, 'Abel');
    expect(n).toBe(0);
    expect(marcaDeLaEscala(ESCALA)).toBe(0);
  });

  it('tras un fallo, el siguiente intento manda todo otra vez', async () => {
    insert.mockResolvedValue({ error: { message: 'rls' } });
    await registrarAnotaciones(ESCALA, once(), AGENTE, 'Abel');
    insert.mockResolvedValue({ error: null });
    const n = await registrarAnotaciones(ESCALA, once(), AGENTE, 'Abel');
    expect(n).toBe(11);
  });

  it('sin servidor no se intenta siquiera', async () => {
    alcanzable.mockReturnValue(false);
    const n = await registrarAnotaciones(ESCALA, once(), AGENTE, 'Abel');
    expect(n).toBe(0);
    expect(insert).not.toHaveBeenCalled();
    expect(marcaDeLaEscala(ESCALA)).toBe(0);
  });

  it('sin autor no se anota: la firma es el sentido de esto', async () => {
    const n = await registrarAnotaciones(ESCALA, once(), undefined, null);
    expect(n).toBe(0);
    expect(insert).not.toHaveBeenCalled();
  });

  it('sin escala no se anota', async () => {
    const n = await registrarAnotaciones('', once(), AGENTE, 'Abel');
    expect(n).toBe(0);
    expect(insert).not.toHaveBeenCalled();
  });

  it('un campo vaciado se anota como vacío, no se omite', async () => {
    const borrado = [campo('wizz-hold-a32111', '', 1766217000000)];
    const n = await registrarAnotaciones(ESCALA, borrado, AGENTE, 'Abel');
    expect(n).toBe(1);
    expect(insert.mock.calls[0][0][0].valor).toBe('');
  });
});

/*
 * Lo encontró la comprobación de la fase 2 el 21/12/2026: al abrir la escala
 * de pruebas desde un segundo aparato, se reanotaron las once bodegas enteras
 * con la firma de quien la abría. Con RLS como está hoy no podía pasar entre
 * personas, pero la fase 5 abre la lectura y entonces habría puesto el nombre
 * de quien abre la escala sobre el trabajo de quien la cargó.
 */
describe('nunca se firma el trabajo de otro', () => {
  beforeEach(() => {
    localStorage.clear();
    olvidarLoYaAnotado();
    olvidarLaFila();
    insert.mockReset();
    insert.mockResolvedValue({ error: null });
    loQueHay.mockClear();
    loQueHay.mockReturnValue({ data: [], error: null });
    alcanzable.mockReturnValue(true);
  });

  const conFirma = (id: string, quien?: string): FieldValue =>
    ({ fieldDefinitionId: id, value: 'NIL', updatedAt: new Date(1000), updatedBy: quien }) as FieldValue;

  it('un campo sin firma se puede anotar: no se le quita el nombre a nadie', () => {
    expect(puedoFirmarlo(conFirma('a'), AGENTE)).toBe(true);
  });

  it('un campo mío se puede anotar', () => {
    expect(puedoFirmarlo(conFirma('a', AGENTE), AGENTE)).toBe(true);
  });

  it('un campo de otro NO', () => {
    expect(puedoFirmarlo(conFirma('a', OTRO), AGENTE)).toBe(false);
  });

  it('no se manda al servidor lo que escribió otro', async () => {
    localStorage.clear();
    insert.mockClear();
    insert.mockResolvedValue({ error: null });
    const n = await registrarAnotaciones(
      ESCALA,
      [campo('mío', 'NIL', 2000), { ...campo('suyo', 'NIL', 3000), updatedBy: OTRO }],
      AGENTE,
      'Abel',
    );
    expect(n).toBe(1);
    const filas = insert.mock.calls[0][0];
    expect(filas).toHaveLength(1);
    expect(filas[0].campo).toBe('mío');
  });

  it('la marca pasa por encima de lo ajeno: saltárselo es una decisión, no un fallo', async () => {
    localStorage.clear();
    insert.mockResolvedValue({ error: null });
    await registrarAnotaciones(
      ESCALA,
      [campo('mío', 'NIL', 2000), { ...campo('suyo', 'NIL', 9000), updatedBy: OTRO }],
      AGENTE,
      'Abel',
    );
    expect(marcaDeLaEscala(ESCALA)).toBe(9000);
  });

  it('si TODO es de otro no se llama al servidor, pero la marca avanza igual', async () => {
    localStorage.clear();
    insert.mockClear();
    const n = await registrarAnotaciones(
      ESCALA,
      [{ ...campo('suyo', 'NIL', 5000), updatedBy: OTRO }],
      AGENTE,
      'Abel',
    );
    expect(n).toBe(0);
    expect(insert).not.toHaveBeenCalled();
    expect(marcaDeLaEscala(ESCALA)).toBe(5000);
  });

  it('si la inserción falla, la marca NO avanza ni siquiera por lo ajeno', async () => {
    localStorage.clear();
    insert.mockResolvedValue({ error: { message: 'no' } });
    const n = await registrarAnotaciones(
      ESCALA,
      [campo('mío', 'NIL', 2000), { ...campo('suyo', 'NIL', 9000), updatedBy: OTRO }],
      AGENTE,
      'Abel',
    );
    expect(n).toBe(0);
    expect(marcaDeLaEscala(ESCALA)).toBe(0);
  });
});

/*
 * El duplicado del 21/12/2026: abrir desde un segundo aparato reanotaba la
 * escala entera porque la marca vive en el almacén local y allí no existía.
 * Ahora, sin marca, se le pregunta al servidor qué tiene antes de mandar nada.
 */
describe('no mandar dos veces lo que el servidor ya tiene', () => {
  const HORA = 1766217000000;

  beforeEach(() => {
    localStorage.clear();
    olvidarLoYaAnotado();
    olvidarLaFila();
    insert.mockReset();
    insert.mockResolvedValue({ error: null });
    loQueHay.mockClear();
    loQueHay.mockReturnValue({ data: [], error: null });
    alcanzable.mockReturnValue(true);
  });

  const delServidor = (id: string, cuando: number) => ({
    campo: id,
    anotado_en: new Date(cuando).toISOString(),
  });

  it('la llave no depende de cómo escriba la hora el servidor', () => {
    expect(llaveDeAnotacion('b11', Date.parse('2026-12-21T07:45:11+00:00')))
      .toBe(llaveDeAnotacion('b11', Date.parse('2026-12-21T07:45:11.000Z')));
  });

  it('un aparato nuevo no reanota lo que ya está', async () => {
    const campos = [campo('b11', 'NIL', HORA), campo('b12', 'NIL', HORA + 1000)];
    loQueHay.mockReturnValue({
      data: [delServidor('b11', HORA), delServidor('b12', HORA + 1000)],
      error: null,
    });
    const n = await registrarAnotaciones(ESCALA, campos, AGENTE, 'Abel');
    expect(n).toBe(0);
    expect(insert).not.toHaveBeenCalled();
    // La marca se pone al día igual: no hay nada pendiente de verdad.
    expect(marcaDeLaEscala(ESCALA)).toBe(HORA + 1000);
  });

  it('manda sólo lo que falta, no la escala entera', async () => {
    const campos = [
      campo('b11', 'NIL', HORA),
      campo('b12', 'NIL', HORA + 1000),
      campo('b51', '7BG', HORA + 9000),
    ];
    loQueHay.mockReturnValue({
      data: [delServidor('b11', HORA), delServidor('b12', HORA + 1000)],
      error: null,
    });
    const n = await registrarAnotaciones(ESCALA, campos, AGENTE, 'Abel');
    expect(n).toBe(1);
    expect(insert.mock.calls[0][0]).toHaveLength(1);
    expect(insert.mock.calls[0][0][0].campo).toBe('b51');
  });

  it('una corrección del mismo campo a otra hora SÍ se manda', async () => {
    loQueHay.mockReturnValue({ data: [delServidor('b33', HORA)], error: null });
    const n = await registrarAnotaciones(
      ESCALA, [campo('b33', '3DAA 2BG DAA', HORA + 61000)], AGENTE, 'Abel',
    );
    expect(n).toBe(1);
    expect(insert.mock.calls[0][0][0].valor).toBe('3DAA 2BG DAA');
  });

  it('con marca no se le pregunta al servidor: la marca es de fiar', async () => {
    guardarMarca(ESCALA, HORA);
    await registrarAnotaciones(ESCALA, [campo('b51', '7BG', HORA + 1000)], AGENTE, 'Abel');
    expect(loQueHay).not.toHaveBeenCalled();
    expect(insert).toHaveBeenCalledTimes(1);
  });

  it('si no se puede preguntar, se manda igual antes que perder la anotación', async () => {
    loQueHay.mockReturnValue({ data: null, error: { message: 'sin red' } });
    const n = await registrarAnotaciones(ESCALA, [campo('b11', 'NIL', HORA)], AGENTE, 'Abel');
    expect(n).toBe(1);
  });

  it('un fallo al preguntar NO se guarda en caché: se reintenta', async () => {
    loQueHay.mockReturnValue({ data: null, error: { message: 'sin red' } });
    expect(await loYaAnotado(ESCALA)).toBe(null);
    loQueHay.mockReturnValue({ data: [delServidor('b11', HORA)], error: null });
    expect((await loYaAnotado(ESCALA))?.size).toBe(1);
  });

  it('sólo se pregunta una vez por escala', async () => {
    loQueHay.mockClear();
    loQueHay.mockReturnValue({ data: [], error: null });
    await loYaAnotado(ESCALA);
    await loYaAnotado(ESCALA);
    expect(loQueHay).toHaveBeenCalledTimes(1);
  });

  it('lo recién anotado pasa a estar ya anotado sin volver a preguntar', async () => {
    const uno = [campo('b11', 'NIL', HORA)];
    await registrarAnotaciones(ESCALA, uno, AGENTE, 'Abel');
    expect(insert).toHaveBeenCalledTimes(1);

    // Mismo campo, misma hora, con la marca borrada como si se limpiara el
    // almacén: ya no se vuelve a mandar.
    localStorage.clear();
    insert.mockClear();
    const n = await registrarAnotaciones(ESCALA, uno, AGENTE, 'Abel');
    expect(n).toBe(0);
    expect(insert).not.toHaveBeenCalled();
  });

  it('las once bodegas del 21/12 no se duplican desde el segundo aparato', async () => {
    const bodegas = Array.from({ length: 11 }, (_, i) =>
      campo(`wizz-hold-a3211${i}`, 'NIL', HORA + i * 1000),
    );
    loQueHay.mockReturnValue({
      data: bodegas.map((b) => delServidor(b.fieldDefinitionId, b.updatedAt.getTime())),
      error: null,
    });
    const n = await registrarAnotaciones(ESCALA, bodegas, AGENTE, 'Pruebas');
    expect(n).toBe(0);
    expect(insert).not.toHaveBeenCalled();
  });
});
