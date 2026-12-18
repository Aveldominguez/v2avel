import { describe, it, expect } from 'vitest';
import {
  leerFechaArion, aFormatoArion, esDelDia, juntarFilas,
  escalasDelDia, ordenarParaElegir, filtrarEscalas,
  MARGEN_ATRAS_MS, DESVIO_VISIBLE_MIN, type FilaArion, type EscalaDelDia,
} from './escalasDelDia';

const fila = (p: Partial<FilaArion>): FilaArion => ({ flight_number: 'TP1014', ...p });

describe('leer las horas de ARION', () => {
  it('lee "DD/MM/YYYY HH:MM"', () => {
    const d = leerFechaArion('17/12/2026 14:25');
    expect(d?.getFullYear()).toBe(2026);
    expect(d?.getMonth()).toBe(11);
    expect(d?.getDate()).toBe(17);
    expect(d?.getHours()).toBe(14);
    expect(d?.getMinutes()).toBe(25);
  });

  it('no se inventa nada con lo que no sabe leer', () => {
    expect(leerFechaArion(null)).toBeNull();
    expect(leerFechaArion('')).toBeNull();
    expect(leerFechaArion('mañana')).toBeNull();
    expect(leerFechaArion('2026-12-17 14:25')).toBeNull();
  });

  it('pasa de yyyy-mm-dd al formato de ARION', () => {
    expect(aFormatoArion('2026-12-17')).toBe('17/12/2026');
    expect(aFormatoArion('porras')).toBe('');
  });
});

describe('qué filas son del día', () => {
  it('manda la hora programada, no la fecha de la fila', () => {
    /*
     * `flight_date` es a veces el día en que se sincronizó la fila, no el día
     * en que vuela el avión. Si se fuera por ella, el selector enseñaría
     * vuelos de otro día y se dejaría fuera los de éste.
     */
    expect(esDelDia(fila({ sdt: '17/12/2026 14:25', flight_date: '2026-12-16' }), '2026-12-17')).toBe(true);
    expect(esDelDia(fila({ sdt: '16/12/2026 14:25', flight_date: '2026-12-17' }), '2026-12-17')).toBe(false);
  });

  it('sin hora programada, se fía de la fecha de la fila', () => {
    expect(esDelDia(fila({ sdt: null, flight_date: '2026-12-17' }), '2026-12-17')).toBe(true);
    expect(esDelDia(fila({ sdt: '  ', flight_date: '2026-12-16' }), '2026-12-17')).toBe(false);
  });
});

describe('juntar las filas repetidas del mismo vuelo', () => {
  it('EL CASO REAL: el parking lo trae sólo la fila nueva', () => {
    /*
     * ARION asigna el puesto una hora antes. La fila de la mañana lo tiene
     * vacío y la de hace diez minutos lo tiene puesto. Quedarse con una sola
     * enseña la escala a medias.
     */
    const junta = juntarFilas([
      fila({ synced_at: '2026-12-17T06:00:00Z', parking_code: null, aircraft_type: 'A320' }),
      fila({ synced_at: '2026-12-17T14:10:00Z', parking_code: 'T14', aircraft_type: null }),
    ]);
    expect(junta?.parking_code).toBe('T14');
    // Y sin perder lo que sólo traía la vieja.
    expect(junta?.aircraft_type).toBe('A320');
  });

  it('un valor en blanco no tapa a uno bueno', () => {
    const junta = juntarFilas([
      fila({ synced_at: '2026-12-17T14:10:00Z', registration: '   ' }),
      fila({ synced_at: '2026-12-17T06:00:00Z', registration: 'CSTTP' }),
    ]);
    expect(junta?.registration).toBe('CSTTP');
  });

  it('un vuelo cancelado lo sigue estando aunque una fila vieja dijera que no', () => {
    const junta = juntarFilas([
      fila({ synced_at: '2026-12-17T06:00:00Z', cancelled: true }),
      fila({ synced_at: '2026-12-17T14:10:00Z', cancelled: false }),
    ]);
    expect(junta?.cancelled).toBe(true);
  });

  it('sin filas no hay escala', () => {
    expect(juntarFilas([])).toBeNull();
  });
});

describe('la lista del día', () => {
  const dia = '2026-12-17';

  it('no repite un vuelo que ARION guardó cinco veces', () => {
    const filas = [1, 2, 3, 4, 5].map((n) =>
      fila({ sdt: '17/12/2026 14:25', synced_at: `2026-12-17T0${n}:00:00Z` }),
    );
    expect(escalasDelDia(filas, dia)).toHaveLength(1);
  });

  it('pero sí separa un vuelo que llega dos veces el mismo día', () => {
    // Mismo número, dos rotaciones: son dos escalas distintas.
    const filas = [
      fila({ sdt: '17/12/2026 08:10' }),
      fila({ sdt: '17/12/2026 19:40' }),
    ];
    expect(escalasDelDia(filas, dia)).toHaveLength(2);
  });

  it('la hora que enseña es la estimada, que es a la que llega de verdad', () => {
    const [e] = escalasDelDia([fila({ sdt: '17/12/2026 14:25', edt: '17/12/2026 15:05' })], dia);
    expect(e.horaTexto).toBe('15:05');
    // Cuarenta minutos tarde: ahí sí interesa ver también la de pizarra.
    expect(e.horaProgramada).toBe('14:25');
    expect(e.desvioMin).toBe(40);
  });

  it('NO enseña la hora de pizarra por una diferencia pequeña', () => {
    /*
     * De los 113 vuelos del 18/12/2026, 97 tenían la estimada distinta de la
     * programada: avisar de todas no dice nada. Y casi la mitad de esas
     * diferencias eran de menos de un cuarto de hora, que en rampa no cambia
     * nada de lo que uno hace.
     */
    const [e] = escalasDelDia([fila({ sdt: '17/12/2026 14:25', edt: '17/12/2026 14:34' })], dia);
    expect(e.horaTexto).toBe('14:34');
    expect(e.horaProgramada).toBeNull();
    expect(e.desvioMin).toBe(9);
  });

  it('justo en el límite sí la enseña', () => {
    const [e] = escalasDelDia([fila({ sdt: '17/12/2026 14:00', edt: `17/12/2026 14:${DESVIO_VISIBLE_MIN}` })], dia);
    expect(e.horaProgramada).toBe('14:00');
  });

  it('también cuando el avión se ADELANTA, que es lo más frecuente en MAD', () => {
    // El 18/12 la mayoría de los desvíos eran negativos: llegan antes de hora.
    const [e] = escalasDelDia([fila({ sdt: '17/12/2026 14:25', edt: '17/12/2026 13:50' })], dia);
    expect(e.horaTexto).toBe('13:50');
    expect(e.horaProgramada).toBe('14:25');
    expect(e.desvioMin).toBe(-35);
  });

  it('coincidiendo las dos horas, sólo una', () => {
    const [e] = escalasDelDia([fila({ sdt: '17/12/2026 14:25', edt: '17/12/2026 14:25' })], dia);
    expect(e.horaProgramada).toBeNull();
    expect(e.desvioMin).toBe(0);
  });

  it('sin estimada tira de la de pizarra', () => {
    const [e] = escalasDelDia([fila({ sdt: '17/12/2026 14:25', edt: null })], dia);
    expect(e.horaTexto).toBe('14:25');
    expect(e.horaProgramada).toBeNull();
    expect(e.desvioMin).toBeNull();
  });

  it('sin ninguna hora lo dice, no pone una inventada', () => {
    const [e] = escalasDelDia([fila({ sdt: null, edt: null, flight_date: dia })], dia);
    expect(e.horaTexto).toBe('--:--');
    expect(e.llegada).toBeNull();
  });

  it('marca el que ya aterrizó y el cancelado', () => {
    const l = escalasDelDia([
      fila({ flight_number: 'TP1014', sdt: '17/12/2026 08:10', adt: '17/12/2026 08:04' }),
      fila({ flight_number: 'W47546', sdt: '17/12/2026 09:10', cancelled: true }),
    ], dia);
    expect(l.find((e) => e.vuelo === 'TP1014')!.aterrizado).toBe(true);
    expect(l.find((e) => e.vuelo === 'W47546')!.cancelado).toBe(true);
  });

  it('marca los vuelos de los que el operario ya tiene escala', () => {
    // Viene justo de las escalas duplicadas: que se vea antes de crear otra.
    const l = escalasDelDia(
      [fila({ flight_number: 'TP 1014', sdt: '17/12/2026 08:10' })],
      dia,
      ['TP01014'],   // escrito distinto, mismo vuelo
    );
    expect(l[0].yaTieneEscala).toBe(true);
  });

  it('normaliza el número para enseñarlo igual que la app', () => {
    const [e] = escalasDelDia([fila({ flight_number: 'TP 01014', departure_fn: 'TP 01015', sdt: '17/12/2026 08:10' })], dia);
    expect(e.vuelo).toBe('TP1014');
    expect(e.vueloSalida).toBe('TP1015');
  });

  it('deja fuera las filas de otros días y las que no traen vuelo', () => {
    const l = escalasDelDia([
      fila({ sdt: '16/12/2026 14:25' }),
      fila({ flight_number: '', sdt: '17/12/2026 14:25' }),
    ], dia);
    expect(l).toEqual([]);
  });
});

describe('el orden al abrir el selector', () => {
  const esc = (vuelo: string, h: number, m = 0): EscalaDelDia => ({
    vuelo, vueloSalida: null, aerolinea: null, avion: null, matricula: null,
    parking: null, origen: null, llegada: new Date(2026, 11, 17, h, m),
    horaTexto: '', horaProgramada: null, desvioMin: null,
    cancelado: false, aterrizado: false, yaTieneEscala: false,
  });

  const ahora = new Date(2026, 11, 17, 14, 0);

  it('arriba del todo, el avión que viene ahora', () => {
    const l = ordenarParaElegir([esc('A', 8), esc('B', 20), esc('C', 14, 20)], ahora);
    expect(l.map((e) => e.vuelo)).toEqual(['C', 'B', 'A']);
  });

  it('lo que está por llegar va en orden de hora', () => {
    const l = ordenarParaElegir([esc('tarde', 19), esc('pronto', 14, 30), esc('medio', 16)], ahora);
    expect(l.map((e) => e.vuelo)).toEqual(['pronto', 'medio', 'tarde']);
  });

  it('lo ya pasado va debajo, de lo más reciente a lo más viejo', () => {
    const l = ordenarParaElegir([esc('madrugada', 6), esc('mediodia', 12), esc('manana', 9)], ahora);
    expect(l.map((e) => e.vuelo)).toEqual(['mediodia', 'manana', 'madrugada']);
  });

  it('el que acaba de aterrizar sigue arriba: la escala se empieza con el avión en puerta', () => {
    /*
     * Sin margen hacia atrás, un vuelo que llegó hace veinte minutos caería a
     * la mitad de abajo — y es justo el que el operario va a abrir. Es el caso
     * normal, no la excepción.
     */
    const l = ordenarParaElegir([esc('futuro', 18), esc('recien', 13, 40)], ahora);
    expect(l[0].vuelo).toBe('recien');
  });

  it('pasado el margen sí baja', () => {
    const fuera = new Date(ahora.getTime() - MARGEN_ATRAS_MS - 60_000);
    const l = ordenarParaElegir([
      esc('futuro', 18),
      { ...esc('viejo', 0), llegada: fuera },
    ], ahora);
    expect(l.map((e) => e.vuelo)).toEqual(['futuro', 'viejo']);
  });

  it('las que ARION deja sin hora van al final, no arriba estorbando', () => {
    const l = ordenarParaElegir([
      { ...esc('sinhora', 0), llegada: null },
      esc('futuro', 18),
      esc('pasado', 6),
    ], ahora);
    expect(l.map((e) => e.vuelo)).toEqual(['futuro', 'pasado', 'sinhora']);
  });

  it('con la lista vacía no se rompe', () => {
    expect(ordenarParaElegir([], ahora)).toEqual([]);
  });
});

describe('buscar dentro de la lista', () => {
  const l = escalasDelDia([
    { flight_number: 'TP1014', sdt: '17/12/2026 08:10', registration: 'CSTTP', parking_code: 'T14', source_station: 'LIS' },
    { flight_number: 'W47546', sdt: '17/12/2026 09:10', registration: '9HWMN', parking_code: 'R21', source_station: 'AGP' },
  ], '2026-12-17');

  it('sin texto, la lista entera', () => {
    expect(filtrarEscalas(l, '  ')).toHaveLength(2);
  });

  it('por número de vuelo, aunque se escriba con ceros o espacios', () => {
    expect(filtrarEscalas(l, 'tp 01014').map((e) => e.vuelo)).toEqual(['TP1014']);
    expect(filtrarEscalas(l, '47546').map((e) => e.vuelo)).toEqual(['W47546']);
  });

  it('por matrícula, parking y origen, que es lo que el operario tiene a mano', () => {
    expect(filtrarEscalas(l, '9hwmn').map((e) => e.vuelo)).toEqual(['W47546']);
    expect(filtrarEscalas(l, 't14').map((e) => e.vuelo)).toEqual(['TP1014']);
    expect(filtrarEscalas(l, 'agp').map((e) => e.vuelo)).toEqual(['W47546']);
  });

  it('lo que no está, no sale', () => {
    expect(filtrarEscalas(l, 'ZZZZ')).toEqual([]);
  });
});
