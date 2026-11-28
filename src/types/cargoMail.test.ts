import { describe, it, expect } from 'vitest';
import { getCargoMailDestination } from './turnaround';

/**
 * Dónde se deja la mercancía y el correo de cada compañía.
 *
 * Esto no es un detalle de pantalla: si pone WFS4 y en realidad es IAS, el
 * agente cruza la plataforma con la carga y la deja en el almacén equivocado.
 * Copiado del cuadro de la oficina el 28/11/2026.
 */
describe('mercancía y correo por compañía', () => {
  it('TAP es IAS en todo, ya no Swissport', () => {
    // Cambió de handler. Estuvo mal en la app hasta el 28/11/2026.
    expect(getCargoMailDestination('TAP', 'cargoArrival')).toBe('IAS');
    expect(getCargoMailDestination('TAP', 'cargoDeparture')).toBe('IAS');
    expect(getCargoMailDestination('TAP', 'mailArrival')).toBe('IAS');
    expect(getCargoMailDestination('TAP', 'mailDeparture')).toBe('IAS');
  });

  it('Croatia tiene el correo DISTINTO en llegada y en salida', () => {
    /*
     * El único caso del cuadro donde no coinciden, y va corregido a boli:
     * llega por Correos y sale por IAS. Si alguien "simplifica" poniendo el
     * mismo valor en los dos, el correo de salida acaba donde no es.
     */
    expect(getCargoMailDestination('CROATIA', 'mailArrival')).toBe('Correos');
    expect(getCargoMailDestination('CROATIA', 'mailDeparture')).toBe('IAS');
    expect(getCargoMailDestination('CROATIA', 'cargoArrival')).toBe('IAS');
    expect(getCargoMailDestination('CROATIA', 'cargoDeparture')).toBe('IAS');
  });

  it('Sky Up: sale por WFS3 y llega a WFS2-B', () => {
    expect(getCargoMailDestination('SKYUP', 'cargoDeparture')).toBe('WFS3');
    expect(getCargoMailDestination('SKYUP', 'cargoArrival')).toBe('WFS2-B');
  });

  it('AJet llega a WFS2', () => {
    expect(getCargoMailDestination('A_JET', 'cargoArrival')).toBe('WFS2');
  });

  it('las que sólo tienen llegada no inventan un sitio para la salida', () => {
    // Sin dato no se enseña aviso. Es mejor no decir nada que decir algo mal.
    expect(getCargoMailDestination('SKYEXPRESS', 'cargoDeparture')).toBeNull();
    expect(getCargoMailDestination('WESTJET', 'cargoDeparture')).toBeNull();
    expect(getCargoMailDestination('A_JET', 'cargoDeparture')).toBeNull();
  });

  it('las que no llevan correo no sacan aviso de correo', () => {
    expect(getCargoMailDestination('AMAZON', 'mailArrival')).toBeNull();
    expect(getCargoMailDestination('AZUL', 'mailDeparture')).toBeNull();
    expect(getCargoMailDestination('SKYUP', 'mailArrival')).toBeNull();
  });

  it('Air Canadá y Air Canadá Cargo comparten almacén pero no el correo', () => {
    expect(getCargoMailDestination('AIR_CANADA', 'cargoDeparture')).toBe('WFS4');
    expect(getCargoMailDestination('AIR_CANADA_CARGO', 'cargoDeparture')).toBe('WFS4');
    expect(getCargoMailDestination('AIR_CANADA', 'mailArrival')).toBe('Correos');
    expect(getCargoMailDestination('AIR_CANADA_CARGO', 'mailArrival')).toBeNull();
  });

  it('las cargueras nuevas saben dónde va su mercancía', () => {
    // Estaban en el cuadro de la oficina y no en la app: no se les podía
    // abrir escala y nadie veía dónde dejar la carga.
    expect(getCargoMailDestination('BBN', 'cargoArrival')).toBe('IAS');
    expect(getCargoMailDestination('CMA_CGM', 'cargoDeparture')).toBe('IAS');
    expect(getCargoMailDestination('AIR_EST', 'cargoArrival')).toBe('Alaire');
  });

  it('Atlas y Atlas flores descargan en almacenes DISTINTOS', () => {
    /*
     * Es el mismo Atlas Air y por eso se confunden, pero las flores van a
     * WFS1 y el resto a WFS2. Mandar una a la otra es cruzar la plataforma
     * con la carga para nada. La salida sí la comparten.
     */
    expect(getCargoMailDestination('ATLAS', 'cargoArrival')).toBe('WFS2');
    expect(getCargoMailDestination('ATLAS_FLORES', 'cargoArrival')).toBe('WFS1');
    expect(getCargoMailDestination('ATLAS', 'cargoDeparture')).toContain('WFS4');
    expect(getCargoMailDestination('ATLAS_FLORES', 'cargoDeparture')).toBe('WFS4');
  });

  it('ninguna carguera lleva correo', () => {
    for (const c of ['BBN', 'CMA_CGM', 'ATLAS', 'ATLAS_FLORES', 'AIR_EST']) {
      expect(getCargoMailDestination(c, 'mailArrival')).toBeNull();
      expect(getCargoMailDestination(c, 'mailDeparture')).toBeNull();
    }
  });

  it('una compañía que no está en el cuadro no saca aviso', () => {
    expect(getCargoMailDestination('WIZZ', 'cargoArrival')).toBeNull();
    expect(getCargoMailDestination('SIN_MARCA', 'cargoArrival')).toBeNull();
  });
});
