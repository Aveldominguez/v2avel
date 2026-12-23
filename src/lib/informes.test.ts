import { describe, it, expect, vi, beforeEach } from 'vitest';

/*
 * El cliente de Supabase se finge entero. Lo que se prueba aquí no es que
 * PostgREST funcione, sino lo que hace este módulo cuando la consulta
 * devuelve un error: que es justo lo que Supabase NO lanza y lo que, por no
 * mirarlo, acaba enseñando «no hay nada» cuando lo que pasa es otra cosa.
 */
const resultado = { data: null as unknown, error: null as { message: string } | null };
const llamadas: { metodo: string; args: unknown[] }[] = [];

const constructor = () => {
  const encadenable = new Proxy({} as Record<string, unknown>, {
    get(_t, prop: string) {
      if (prop === 'then') {
        return (resolver: (v: unknown) => unknown) => Promise.resolve(resultado).then(resolver);
      }
      return (...args: unknown[]) => {
        llamadas.push({ metodo: prop, args });
        return encadenable;
      };
    },
  });
  return encadenable;
};

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: (t: string) => { llamadas.push({ metodo: 'from', args: [t] }); return constructor(); } },
}));

const {
  limpiarBusqueda, listarInformes, guardarInforme, guardarInformeDeEscala,
} = await import('@/lib/informes');

const fila = (extra: Record<string, unknown> = {}) => ({
  id: 'i1', autor_id: 'u1', autor_nombre: 'Avel', fecha: '2026-12-23',
  descripcion: 'Pasó algo', escala_id: null, vuelo: null, lugar: null,
  sobre_quien: null, origen: 'suelto', casillas: null, creado_en: '2026-12-23T10:00:00Z',
  ...extra,
});

beforeEach(() => {
  llamadas.length = 0;
  resultado.data = null;
  resultado.error = null;
});

const usados = (metodo: string) => llamadas.filter((l) => l.metodo === metodo);

describe('un fallo no es una lista vacía', () => {
  it('cuando la consulta falla lo dice, y no devuelve cero informes a secas', async () => {
    resultado.error = { message: 'permission denied for table informes' };
    const { datos, error } = await listarInformes();
    expect(error).toBe('permission denied for table informes');
    expect(datos).toEqual([]);
  });

  it('y cuando de verdad no hay ninguno, no hay error', async () => {
    resultado.data = [];
    const { datos, error } = await listarInformes();
    expect(error).toBeNull();
    expect(datos).toEqual([]);
  });

  it('al guardar también se devuelve el motivo, no un silencio', async () => {
    resultado.error = { message: 'new row violates row-level security policy' };
    const { datos, error } = await guardarInforme({
      autorId: 'u1', autorNombre: 'Avel', fecha: '2026-12-23',
      descripcion: 'Pasó algo', origen: 'suelto',
    });
    expect(error).toBe('new row violates row-level security policy');
    expect(datos).toBeNull();
  });
});

describe('la búsqueda, que acaba dentro de un or() de PostgREST', () => {
  it('una coma no parte la consulta en dos condiciones', () => {
    // «llegó tarde, sin avisar» es una búsqueda de lo más normal, y la coma
    // es justo el separador de or(): sin limpiarla, la consulta se rompe.
    expect(limpiarBusqueda('llegó tarde, sin avisar')).toBe('llegó tarde_ sin avisar');
  });

  it('ni los paréntesis, las comillas o el comodín', () => {
    expect(limpiarBusqueda('(Pepe) dijo "no" al 100%')).toBe('_Pepe_ dijo _no_ al 100_');
  });

  it('se quitan los espacios de los lados', () => {
    expect(limpiarBusqueda('  muelle  ')).toBe('muelle');
  });

  it('busca en todos los campos, no sólo en la descripción', async () => {
    resultado.data = [];
    await listarInformes({ texto: 'Pepe' });
    const or = usados('or')[0]?.args[0] as string;
    for (const campo of ['descripcion', 'vuelo', 'sobre_quien', 'lugar', 'autor_nombre']) {
      expect(or).toContain(`${campo}.ilike.%Pepe%`);
    }
  });

  it('un texto en blanco no añade ninguna condición', async () => {
    resultado.data = [];
    await listarInformes({ texto: '   ' });
    expect(usados('or')).toHaveLength(0);
  });
});

describe('los filtros llegan a la consulta', () => {
  it('las fechas van como mayor-o-igual y menor-o-igual', async () => {
    resultado.data = [];
    await listarInformes({ desde: '2026-01-01', hasta: '2026-12-31' });
    expect(usados('gte')[0].args).toEqual(['fecha', '2026-01-01']);
    expect(usados('lte')[0].args).toEqual(['fecha', '2026-12-31']);
  });

  it('el autor y el origen, como igualdades', async () => {
    resultado.data = [];
    await listarInformes({ autorId: 'u1', origen: 'escala' });
    const igualdades = usados('eq').map((l) => l.args);
    expect(igualdades).toContainEqual(['autor_id', 'u1']);
    expect(igualdades).toContainEqual(['origen', 'escala']);
  });
});

describe('lo que se devuelve', () => {
  it('se traduce de la tabla a la app', async () => {
    resultado.data = [fila({ vuelo: 'W47540', sobre_quien: 'Pepe', origen: 'escala', escala_id: 'e1' })];
    const { datos } = await listarInformes();
    expect(datos[0]).toMatchObject({
      id: 'i1', autorNombre: 'Avel', fecha: '2026-12-23',
      vuelo: 'W47540', sobreQuien: 'Pepe', origen: 'escala', escalaId: 'e1',
    });
  });

  it('unas casillas a medias no se dan por buenas', async () => {
    // El PDF espera tres exactas. Con dos, reimprimiría una cabecera coja.
    resultado.data = [fila({ casillas: [{ etiqueta: 'NOMBRE', valor: 'Avel' }] })];
    const { datos } = await listarInformes();
    expect(datos[0].casillas).toBeNull();
  });

  it('las tres sí', async () => {
    const tres = [
      { etiqueta: 'NOMBRE', valor: 'Avel' },
      { etiqueta: 'VUELO/FECHA', valor: 'W47540 · 23/12/2026' },
      { etiqueta: 'PARKING', valor: '70' },
    ];
    resultado.data = [fila({ casillas: tres })];
    const { datos } = await listarInformes();
    expect(datos[0].casillas).toEqual(tres);
  });
});

describe('lo que no se escribe', () => {
  it('un informe vacío no se guarda', async () => {
    const { error } = await guardarInforme({
      autorId: 'u1', autorNombre: 'Avel', fecha: '2026-12-23',
      descripcion: '   ', origen: 'suelto',
    });
    expect(error).toBe('el informe está vacío');
    expect(usados('insert')).toHaveLength(0);
  });

  it('sin sesión tampoco', async () => {
    const { error } = await guardarInforme({
      autorId: '', autorNombre: 'Avel', fecha: '2026-12-23',
      descripcion: 'Pasó algo', origen: 'suelto',
    });
    expect(error).toBe('no hay sesión');
    expect(usados('insert')).toHaveLength(0);
  });

  it('si no se puede comprobar si la escala ya tenía informe, NO se inserta otro', async () => {
    /*
     * Insertar «por si acaso» es cómo se acaba con dos informes de la misma
     * escala y sin saber cuál vale. Mejor decir que falló.
     */
    resultado.error = { message: 'timeout' };
    const { error } = await guardarInformeDeEscala({
      escalaId: 'e1', autorId: 'u1', autorNombre: 'Avel', fecha: '2026-12-23',
      descripcion: 'Pasó algo', origen: 'escala',
    });
    expect(error).toBe('timeout');
    expect(usados('insert')).toHaveLength(0);
  });

  it('el informe de una escala se corrige, no se duplica en cada autoguardado', async () => {
    // La escala guarda en cada pulsación: si esto insertara, habría un
    // informe por tecla.
    resultado.data = { id: 'ya-existe' };
    const { datos, error } = await guardarInformeDeEscala({
      escalaId: 'e1', autorId: 'u1', autorNombre: 'Avel', fecha: '2026-12-23',
      descripcion: 'Pasó algo', origen: 'escala',
    });
    expect(error).toBeNull();
    expect(datos).toBe('ya-existe');
    expect(usados('update')).toHaveLength(1);
    expect(usados('insert')).toHaveLength(0);
  });
});
