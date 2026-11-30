import { describe, it, expect } from 'vitest';
import {
  camposQueSePierden, revisarGuardado, tiposQueSeVacian, riqueza, mandaElBorrador,
} from './guardadoSeguro';

const base = {
  chocksOnArrival: '12:30',
  unloadingStart: '12:34',
  unloadingEnd: '12:49',
  loadingStart: '13:01',
  loadingEnd: '13:28',
  cargoDoorsClosed: '13:30',
  chocksOff: '13:39',
  transitBags: '12',
  // Puestos por ARION, no por el operario:
  scheduledArrival: '12:05',
  scheduledStd: '13:05',
  departureTime: '13:05',
};

describe('guardados que vacían una escala', () => {
  it('el caso de la AZ058: se van todas las horas y sólo queda lo de ARION', () => {
    const v = revisarGuardado(base, {
      scheduledArrival: '12:05', scheduledStd: '13:05', departureTime: '13:05',
    });
    expect(v.peligroso).toBe(true);
    expect(v.perdidos).toContain('chocksOnArrival');
    expect(v.perdidos).toContain('chocksOff');
    expect(v.perdidos).toHaveLength(8);
  });

  it('corregir una hora no es peligroso', () => {
    expect(revisarGuardado(base, { ...base, chocksOff: '13:45' }).peligroso).toBe(false);
  });

  it('borrar UNA hora mal apuntada no es peligroso: pasa todos los días', () => {
    expect(revisarGuardado(base, { ...base, chocksOff: null }).peligroso).toBe(false);
  });

  it('borrar dos tampoco: sigue pareciendo una corrección', () => {
    const v = revisarGuardado(base, { ...base, chocksOff: null, cargoDoorsClosed: null });
    expect(v.perdidos).toHaveLength(2);
    expect(v.peligroso).toBe(false);
  });

  it('tres de golpe ya no es una corrección', () => {
    const v = revisarGuardado(base, {
      ...base, chocksOff: null, cargoDoorsClosed: null, loadingEnd: null,
    });
    expect(v.peligroso).toBe(true);
  });

  it('añadir horas nunca es peligroso', () => {
    const v = revisarGuardado({ chocksOnArrival: '12:30' }, base);
    expect(v.perdidos).toEqual([]);
    expect(v.peligroso).toBe(false);
  });

  it('lo que pone ARION no cuenta: cambia solo y no es trabajo de nadie', () => {
    const v = camposQueSePierden(base, { ...base, scheduledStd: null, departureTime: null, baggageBelt: null });
    expect(v).toEqual([]);
  });

  it('una escala nueva, sin nada guardado antes, no dispara nada', () => {
    expect(revisarGuardado(null, base).peligroso).toBe(false);
    expect(revisarGuardado(undefined, {}).perdidos).toEqual([]);
  });
});

/**
 * Lo que vació la PC1099 el 14/11, dos veces seguidas.
 *
 * Se restauraron los datos y, 8 segundos después, el formulario que seguía
 * abierto con la pantalla vacía los volvió a subir encima. Las horas no
 * cambiaban (18 → 18), así que la comprobación de entonces lo dejaba pasar.
 */
describe('guardados que vacían lo que no son horas', () => {
  const servidor = {
    times: {
      chocksOnArrival: '12:17', chocksOff: '13:34',
      personal: [{ nombre: 'Ana' }, { nombre: 'Luis' }, { nombre: 'Eva' }, { nombre: 'Jon' }],
      equipment: [{ equipmentId: 'a' }, { equipmentId: 'b' }],
      loadingSheetUrls: ['h.jpg'], observationPhotos: ['f.jpg'],
      bodegasData: { f1: '12' },
    },
    fieldValues: [
      { fieldDefinitionId: 'h11', value: '9BY' }, { fieldDefinitionId: 'h12', value: '67PC' },
      { fieldDefinitionId: 'h31', value: '56BT' }, { fieldDefinitionId: 'h41', value: 'NIL' },
      { fieldDefinitionId: 'h51', value: 'NIL' },
    ],
    observations: 'Cinta 8313 con 98%',
  };

  it('el caso exacto: mismas horas, pero todo lo demás a cero', () => {
    const pantallaVacia = {
      times: { chocksOnArrival: '12:17', chocksOff: '13:34' },
      fieldValues: [], observations: '',
    };
    expect(tiposQueSeVacian(servidor, pantallaVacia).sort()).toEqual(
      ['archivos', 'bodegas', 'equipos', 'observaciones', 'personas', 'recuentos'].sort(),
    );
  });

  it('un guardado normal, sin perder nada, no salta', () => {
    expect(tiposQueSeVacian(servidor, servidor)).toEqual([]);
  });

  it('añadir cosas tampoco salta', () => {
    const mas = { ...servidor, observations: 'Otra cosa', times: { ...servidor.times, firstBag: '12:31' } };
    expect(tiposQueSeVacian(servidor, mas)).toEqual([]);
  });

  it('quitar UNA persona de cuatro no es vaciar: eso lo hace el operario', () => {
    const menos = { ...servidor, times: { ...servidor.times, personal: [{ nombre: 'Ana' }] } };
    expect(tiposQueSeVacian(servidor, menos)).toEqual([]);
  });

  it('pero quitarlas TODAS sí', () => {
    const sinNadie = { ...servidor, times: { ...servidor.times, personal: [] } };
    expect(tiposQueSeVacian(servidor, sinNadie)).toEqual(['personas']);
  });

  it('una escala nueva, sin nada en el servidor, no dispara nada', () => {
    expect(tiposQueSeVacian(null, servidor)).toEqual([]);
    expect(tiposQueSeVacian(undefined, { times: {}, fieldValues: [], observations: '' })).toEqual([]);
  });

  it('cuenta bien cada tipo', () => {
    expect(riqueza(servidor)).toEqual({
      horas: 2, bodegas: 1, personal: 4, equipos: 2, adjuntos: 2, campos: 5, observaciones: 1, meteo: 0,
    });
  });
});

/**
 * Por qué los datos recuperados tardaban en salir en el otro móvil.
 *
 * Se restaura desde el ordenador. El móvil sigue con su borrador de antes,
 * que es MÁS RECIENTE que la escala del servidor, así que lo enseñaba: salían
 * las horas (que nunca se perdieron) pero no el personal ni los recuentos
 * recién recuperados. Había que esperar a que el borrador caducara.
 */
describe('borrador del móvil contra copia del servidor', () => {
  const lleno = {
    times: { chocksOff: '13:34', personal: [{ n: 1 }, { n: 2 }], equipment: [{ e: 1 }] },
    fieldValues: [{ fieldDefinitionId: 'h11', value: '9BY' }],
    observations: 'Algo',
  };
  const vacio = { times: { chocksOff: '13:34' }, fieldValues: [], observations: '' };

  it('EL CASO: borrador más nuevo pero vacío -> manda el servidor', () => {
    expect(mandaElBorrador(
      { ...vacio, savedAt: 2000 },
      { ...lleno, updatedAt: 1000 },
    )).toBe(false);
  });

  it('borrador más nuevo y con lo mismo -> manda el borrador', () => {
    expect(mandaElBorrador(
      { ...lleno, savedAt: 2000 },
      { ...lleno, updatedAt: 1000 },
    )).toBe(true);
  });

  it('borrador con MÁS cosas -> manda el borrador, que es trabajo nuevo', () => {
    const mas = { ...lleno, observations: 'Más texto', times: { ...lleno.times, firstBag: '12:31' } };
    expect(mandaElBorrador({ ...mas, savedAt: 2000 }, { ...lleno, updatedAt: 1000 })).toBe(true);
  });

  it('borrador más viejo -> manda el servidor', () => {
    expect(mandaElBorrador({ ...lleno, savedAt: 500 }, { ...lleno, updatedAt: 1000 })).toBe(false);
  });

  it('sin servidor (sin cobertura) manda el borrador: es lo único que hay', () => {
    expect(mandaElBorrador({ ...vacio, savedAt: 2000 }, null)).toBe(true);
  });

  it('sin borrador no hay nada que decidir', () => {
    expect(mandaElBorrador(null, { ...lleno, updatedAt: 1000 })).toBe(false);
  });

  it('perder UN solo tipo no descarta el borrador: puede ser deliberado', () => {
    const sinPersonal = { ...lleno, times: { ...lleno.times, personal: [] } };
    expect(mandaElBorrador({ ...sinPersonal, savedAt: 2000 }, { ...lleno, updatedAt: 1000 })).toBe(true);
  });
});

describe('los partes de viento también están protegidos', () => {
  const conMeteo = (cuantos: number) => ({
    times: {
      chocksOnArrival: '08:30',
      meteo: {
        ventana: { desde: 'a', hasta: 'b' },
        observaciones: Array.from({ length: cuantos }, (_, i) => ({ hora: `h${i}` })),
      },
    },
    fieldValues: [{ fieldDefinitionId: 'x', value: '12' }],
    observations: 'sin novedad',
  });

  it('se cuentan como información de la escala', () => {
    expect(riqueza(conMeteo(3)).meteo).toBe(3);
    expect(riqueza({ times: {} }).meteo).toBe(0);
  });

  it('un guardado que los borra se detecta', () => {
    const vacía = { times: { chocksOnArrival: '08:30' }, fieldValues: [], observations: '' };
    expect(tiposQueSeVacian(conMeteo(3), vacía)).toContain('partes de viento');
  });

  it('con los partes y algo más vaciado, el borrador deja de mandar', () => {
    const sinMeteo = {
      times: { chocksOnArrival: '08:30' },
      fieldValues: [{ fieldDefinitionId: 'x', value: '12' }],
      observations: '',
    };
    // Se pierden los partes y las observaciones: dos tipos, no es una corrección.
    expect(tiposQueSeVacian(conMeteo(3), sinMeteo)).toHaveLength(2);
    expect(mandaElBorrador(
      { ...sinMeteo, savedAt: 2 },
      { ...conMeteo(3), updatedAt: 1 },
    )).toBe(false);
  });

  it('perder sólo los partes sigue siendo una corrección, no un borrado en masa', () => {
    const sinMeteo = { ...conMeteo(3), times: { chocksOnArrival: '08:30' } };
    expect(tiposQueSeVacian(conMeteo(3), sinMeteo)).toEqual(['partes de viento']);
    expect(mandaElBorrador(
      { ...sinMeteo, savedAt: 2 },
      { ...conMeteo(3), updatedAt: 1 },
    )).toBe(true);
  });
});

describe('el borrador no puede esconder los adjuntos del servidor', () => {
  /*
   * La W46729 del 30/11/2026. El servidor tenía dos hojas de carga; el
   * borrador del móvil era posterior pero se había guardado ANTES de
   * subirlas. Como sólo faltaba un tipo de dato, el borrador ganaba y la
   * escala salía con «Hoja de carga 0». El agente se pasó la mañana con el
   * aviso rojo de «guardado automático detenido», que hacía bien su trabajo
   * pero dejaba el autoguardado apagado.
   */
  const servidorConHojas = {
    times: { loadingSheetUrls: ['r2:u1/a.jpg', 'r2:u1/b.jpg'], calzosLlegada: '08:23' },
    fieldValues: [],
    observations: '',
    updatedAt: 1000,
  } as never;

  it('un borrador MÁS NUEVO pero sin las hojas de carga NO manda', () => {
    const borradorSinHojas = {
      times: { calzosLlegada: '08:23', inicioDescarga: '08:29' },
      fieldValues: [],
      observations: '',
      savedAt: 9999,       // posterior al servidor
    } as never;
    expect(mandaElBorrador(borradorSinHojas, servidorConHojas)).toBe(false);
  });

  it('si el borrador SÍ trae las hojas, manda él por ser más nuevo', () => {
    const borradorCompleto = {
      times: { loadingSheetUrls: ['r2:u1/a.jpg', 'r2:u1/b.jpg'], calzosLlegada: '08:23', finDescarga: '08:30' },
      fieldValues: [],
      observations: '',
      savedAt: 9999,
    } as never;
    expect(mandaElBorrador(borradorCompleto, servidorConHojas)).toBe(true);
  });

  it('sin adjuntos de por medio, sigue mandando el más reciente', () => {
    const servidor = { times: { calzosLlegada: '08:23' }, fieldValues: [], observations: '', updatedAt: 1000 } as never;
    const borrador = { times: { calzosLlegada: '08:23', finDescarga: '08:30' }, fieldValues: [], observations: '', savedAt: 9999 } as never;
    expect(mandaElBorrador(borrador, servidor)).toBe(true);
  });
});
