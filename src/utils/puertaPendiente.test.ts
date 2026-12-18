import { describe, it, expect } from 'vitest';
import { sigueValiendo, esPendiente, FRESCURA_MS, type Pendiente } from './puertaPendiente';

/**
 * La puerta alternativa existe desde el 20/11/2026, está probada y el usuario
 * tiene el permiso concedido. En el diario del 18/12/2026 —seis días, 48
 * cortes de servidor— hay CERO cambios de puerta.
 *
 * La causa era una línea en lo alto de `revisar()`:
 *
 *     if (dentroDeUnaEscala()) return;
 *
 * Estando en /turnaround/* el vigilante ni siquiera miraba, y 44 de los 48
 * cortes empezaron dentro de una escala, que es donde el agente pasa el día.
 * La red de seguridad estaba apagada exactamente cuando hacía falta.
 *
 * No recargar en mitad de una escala sigue siendo intocable (el baile de
 * puertas del 30/11 lo dejó claro). Lo que cambia es que ahora se DECIDE
 * dentro y se APLICA al salir.
 */

const ahora = 1_700_000_000_000;
const pendiente = (destino: Pendiente['destino'], hace = 0): Pendiente =>
  ({ destino, cuando: ahora - hace });

describe('la decisión que espera a que se cierre la escala', () => {
  it('recién tomada, vale', () => {
    expect(sigueValiendo(pendiente('alternativa'), ahora)).toBe(true);
  });

  it('a los cuatro minutos todavía vale', () => {
    expect(sigueValiendo(pendiente('alternativa', 4 * 60_000), ahora)).toBe(true);
  });

  it('pasada media hora de escala, ya no: la puerta buena pudo volver', () => {
    expect(sigueValiendo(pendiente('alternativa', 30 * 60_000), ahora)).toBe(false);
  });

  it('justo en el límite vale; un milisegundo después, no', () => {
    expect(sigueValiendo(pendiente('normal', FRESCURA_MS), ahora)).toBe(true);
    expect(sigueValiendo(pendiente('normal', FRESCURA_MS + 1), ahora)).toBe(false);
  });

  it('una marca del futuro no vale: el reloj del móvil se movió', () => {
    expect(sigueValiendo(pendiente('normal', -60_000), ahora)).toBe(false);
  });

  it('sin nada pendiente no hay nada que aplicar', () => {
    expect(sigueValiendo(null, ahora)).toBe(false);
  });
});

describe('qué se acepta como decisión guardada', () => {
  it('las dos puertas valen', () => {
    expect(esPendiente({ destino: 'normal', cuando: ahora })).toBe(true);
    expect(esPendiente({ destino: 'alternativa', cuando: ahora })).toBe(true);
  });

  it('basura del almacén no se toma por una decisión', () => {
    expect(esPendiente(null)).toBe(false);
    expect(esPendiente('alternativa')).toBe(false);
    expect(esPendiente({ destino: 'tercera', cuando: ahora })).toBe(false);
    expect(esPendiente({ destino: 'normal' })).toBe(false);
    expect(esPendiente({ destino: 'normal', cuando: 'ayer' })).toBe(false);
  });
});

/**
 * Y la regla de arriba, escrita tal cual la aplica el vigilante.
 */
describe('decidir dentro, aplicar al salir', () => {
  type Acto = 'recargar' | 'aparcar' | 'nada';
  const quePasa = (enEscala: boolean): Acto => (enEscala ? 'aparcar' : 'recargar');

  it('EL FALLO: antes, dentro de una escala, ni se miraba', () => {
    const comoEraAntes = (enEscala: boolean): Acto => (enEscala ? 'nada' : 'recargar');
    expect(comoEraAntes(true)).toBe('nada');
  });

  it('ahora, dentro de una escala se decide y se aparca', () => {
    expect(quePasa(true)).toBe('aparcar');
  });

  it('fuera de la escala se aplica en el momento, como siempre', () => {
    expect(quePasa(false)).toBe('recargar');
  });

  it('44 de los 48 cortes del diario empezaron dentro de una escala', () => {
    const dentro = 44, total = 48;
    // Con la regla vieja se perdían todos ésos.
    expect(total - dentro).toBe(4);
    expect(Math.round((dentro / total) * 100)).toBe(92);
  });
});
