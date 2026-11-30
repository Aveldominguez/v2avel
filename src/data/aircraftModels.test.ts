import { describe, it, expect } from 'vitest';
import { getModelsForAirline } from './aircraftModels';
import { AIRLINES } from '@/types/turnaround';

/**
 * El modelo de avión es obligatorio para abrir una escala.
 *
 * El 29/11/2026 se añadieron cuatro cargueras al catálogo de compañías y se
 * olvidó darles modelos. Quien tenía un vuelo de Atlas se encontró el
 * desplegable vacío y un «Debes elegir un modelo de aeronave para continuar»
 * del que no se podía salir: no pudo ni empezar la escala, con el avión en
 * puerta. Lo reportaron dos agentes el mismo día.
 */
describe('modelos de avión por compañía', () => {
  it('NINGUNA compañía del catálogo se queda sin modelos', () => {
    // Esta es la prueba que habría evitado el fallo. Da igual quién añada una
    // compañía nueva y se olvide del resto: aquí salta.
    const sinModelos = AIRLINES
      .map(a => a.code)
      .filter(code => getModelsForAirline(code).length === 0);
    expect(sinModelos).toEqual([]);
  });

  it('las cargueras nuevas tienen con qué abrir la escala', () => {
    for (const code of ['ATLAS', 'ATLAS_FLORES', 'BBN', 'CMA_CGM']) {
      expect(getModelsForAirline(code).length).toBeGreaterThan(0);
    }
  });

  it('Atlas trae los aviones que de verdad le llegan a Madrid', () => {
    // Sacados de su histórico real en ARION: 74Y y 76F.
    const etiquetas = getModelsForAirline('ATLAS').map(m => m.label);
    expect(etiquetas).toContain('B747-400F');
    expect(etiquetas).toContain('B767F');
  });

  it('una compañía que no existe en el catálogo tampoco bloquea', () => {
    // Red de seguridad: una laguna del catálogo no puede impedir trabajar.
    const m = getModelsForAirline('COMPAÑIA_QUE_NO_EXISTE');
    expect(m).toHaveLength(1);
    expect(m[0].label).toBe('Genérico');
  });
});
