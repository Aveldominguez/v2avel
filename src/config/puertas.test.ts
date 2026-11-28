import { describe, it, expect, beforeEach } from 'vitest';
import {
  CLAVE_DE_SESION, PUERTA_ALTERNATIVA, hayPermiso, puertaEnUso, recordarPermiso,
  urlDeFotos, usandoAlternativa, usarPuerta,
} from './puertas';

/**
 * La puerta alternativa decide a qué servidor habla la app entera. Un fallo
 * aquí no se ve: la app arranca igual y, sencillamente, no encuentra nada.
 */
describe('puertas', () => {
  beforeEach(() => { localStorage.clear(); });

  it('sin nada guardado, se entra por la puerta normal', () => {
    expect(puertaEnUso()).toBe('normal');
    expect(usandoAlternativa()).toBe(false);
  });

  it('TENER PERMISO NO ES USARLA: el camino bueno sigue siendo el normal', () => {
    /*
     * Esto es lo que se hizo mal la primera vez. A quien tenía el permiso se
     * le mandaba siempre por el servidor propio: una sola máquina en Alemania
     * en lugar de la red global de Cloudflare, ocho veces más lenta incluso
     * con todo sano, las 24 horas, para un problema que sólo ocurre durante
     * los partidos. El permiso abre la puerta; no obliga a cruzarla.
     */
    recordarPermiso(true);
    expect(hayPermiso()).toBe(true);
    expect(usandoAlternativa()).toBe(false);
  });

  it('no se puede usar la alternativa sin permiso', () => {
    expect(usarPuerta('alternativa')).toBe(false);
    expect(usandoAlternativa()).toBe(false);
  });

  it('con permiso se puede cambiar, y volver', () => {
    recordarPermiso(true);
    expect(usarPuerta('alternativa')).toBe(true);
    expect(usandoAlternativa()).toBe(true);
    expect(usarPuerta('alternativa')).toBe(false); // ya estaba: no hay que recargar
    expect(usarPuerta('normal')).toBe(true);
    expect(usandoAlternativa()).toBe(false);
  });

  it('retirar el permiso devuelve al camino normal al instante', () => {
    recordarPermiso(true);
    usarPuerta('alternativa');
    expect(recordarPermiso(false)).toBe(true); // hay que recargar
    expect(usandoAlternativa()).toBe(false);
  });

  it('al actualizar, quien ya estaba en la alternativa conserva el permiso pero vuelve a la normal', () => {
    // Arrastre de la versión anterior, donde una sola marca significaba las
    // dos cosas a la vez.
    localStorage.clear();
    localStorage.setItem('v2avel.puerta', 'alternativa');
    expect(hayPermiso()).toBe(true);
    expect(usandoAlternativa()).toBe(false);
  });

  it('un valor raro guardado no enciende la alternativa', () => {
    // Una versión futura, un dedazo o un sincronizador ajeno pueden dejar
    // cualquier cosa ahí. Ante la duda, el camino de siempre.
    localStorage.setItem('v2avel.puerta', 'ALTERNATIVA');
    expect(usandoAlternativa()).toBe(false);
  });

  it('las fotos van por la puerta en uso', () => {
    expect(urlDeFotos('https://fotos.devavel.com')).toBe('https://fotos.devavel.com');
    recordarPermiso(true);
    usarPuerta('alternativa');
    expect(urlDeFotos('https://fotos.devavel.com')).toBe(PUERTA_ALTERNATIVA.fotos);
  });

  it('la clave de sesión es la que ya usaban los móviles', () => {
    /*
     * La librería la calculaba como `sb-<primera parte del dominio>-auth-token`.
     * Si este valor cambiara, todos los agentes aparecerían deslogueados al
     * actualizar, con las escalas a medias y sin saber por qué.
     */
    expect(CLAVE_DE_SESION).toBe('sb-imkvoywmakzwcjvrlrfx-auth-token');
  });

  it('la puerta alternativa lleva puerto propio y no pasa por Cloudflare', () => {
    // Si alguien la apuntara a un dominio proxiado por Cloudflare, la puerta
    // dejaría de servir para lo único que existe.
    expect(PUERTA_ALTERNATIVA.supabase).toContain(':8443');
    expect(PUERTA_ALTERNATIVA.fotos).toContain(':8443');
  });
});
