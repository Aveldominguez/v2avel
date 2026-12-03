import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { vigilarPantallaApagada } from './desbloquear';
import { borrarDiario, leerDiario } from './diario';

/**
 * El fallo que obligaba a cerrar la app del todo: la escala se ve pero no
 * responde ningún botón. Mientras un diálogo está abierto la librería apaga
 * toda la página; si el diálogo se esfuma sin cerrarse, nadie la vuelve a
 * encender y el agente se queda mirando una pantalla muerta con el avión en
 * puerta.
 */
describe('desbloquear la pantalla', () => {
  let parar: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    borrarDiario();
    document.body.innerHTML = '';
    document.body.style.removeProperty('pointer-events');
    document.body.removeAttribute('data-scroll-locked');
    parar = vigilarPantallaApagada();
  });
  afterEach(() => { parar(); vi.useRealTimers(); });

  const pasar = (ms: number) => vi.advanceTimersByTime(ms);

  it('vuelve a encender la página si no hay ningún diálogo abierto', () => {
    document.body.style.pointerEvents = 'none';
    pasar(5000);
    expect(document.body.style.pointerEvents).not.toBe('none');
  });

  it('NO la toca mientras hay un diálogo abierto de verdad', () => {
    // Si lo hiciera, se podría tocar lo de debajo del diálogo: justo lo que
    // ese apagado evita.
    document.body.style.pointerEvents = 'none';
    document.body.innerHTML = '<div role="dialog" data-state="open">¿Eliminar?</div>';
    pasar(10000);
    expect(document.body.style.pointerEvents).toBe('none');
  });

  it('aguanta un parpadeo: no actúa a la primera comprobación', () => {
    /*
     * Entre que un diálogo empieza a cerrarse y acaba su animación hay un
     * instante apagado y sin marcar como abierto. Actuar ahí sería pelearse
     * con la librería en cada cierre.
     */
    document.body.style.pointerEvents = 'none';
    pasar(2000);
    expect(document.body.style.pointerEvents).toBe('none');
    pasar(2000);
    expect(document.body.style.pointerEvents).not.toBe('none');
  });

  it('también quita el bloqueo del desplazamiento', () => {
    document.body.setAttribute('data-scroll-locked', '');
    pasar(5000);
    expect(document.body.hasAttribute('data-scroll-locked')).toBe(false);
  });

  it('lo deja apuntado en el diario, para saber cuántas veces pasa', () => {
    document.body.style.pointerEvents = 'none';
    pasar(5000);
    const bloqueos = leerDiario().filter(a => a.tipo === 'bloqueo');
    expect(bloqueos).toHaveLength(1);
    expect(bloqueos[0].texto).toContain('se ha vuelto a encender');
  });

  it('con la página normal no hace nada ni apunta nada', () => {
    pasar(10000);
    expect(leerDiario().filter(a => a.tipo === 'bloqueo')).toHaveLength(0);
  });
});
