import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { vigilarPantallaApagada, quienLoSostiene, soloEnvoltorioVacio } from './desbloquear';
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

  it('detecta y quita el INERTE de la raíz, que impide hasta escribir', () => {
    /*
     * La tercera forma de apagar la página, y la que se le escapaba al
     * desbloqueador: para que un diálogo sea modal, la librería marca el
     * resto de la app como inerte. Con eso puesto no se puede pulsar NI
     * ESCRIBIR — justo lo que describía el agente— y no se toca el cuerpo,
     * así que mirando sólo ahí no se veía nada.
     */
    const raiz = document.createElement('div');
    raiz.id = 'root';
    raiz.setAttribute('inert', '');
    document.body.appendChild(raiz);
    pasar(5000);
    expect(raiz.hasAttribute('inert')).toBe(false);
    raiz.remove();
  });

  it('quita también el aria-hidden que se quedó puesto', () => {
    const raiz = document.createElement('div');
    raiz.id = 'root';
    raiz.setAttribute('aria-hidden', 'true');
    document.body.appendChild(raiz);
    pasar(5000);
    expect(raiz.getAttribute('aria-hidden')).toBeNull();
    raiz.remove();
  });

  it('NO quita el inerte si hay un diálogo abierto de verdad', () => {
    const raiz = document.createElement('div');
    raiz.id = 'root';
    raiz.setAttribute('inert', '');
    document.body.appendChild(raiz);
    document.body.insertAdjacentHTML('beforeend', '<div role="dialog" data-state="open">¿Eliminar?</div>');
    pasar(10000);
    expect(raiz.hasAttribute('inert')).toBe(true);
    raiz.remove();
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

/**
 * 18/12/2026. En 319 anotaciones del diario este vigilante no saltó ni una
 * vez, y por medio hubo cuatro pantallas muertas. Su silencio no distinguía
 * entre «no había nada apagado» y «estaba desarmado». Ahora sí.
 */
describe('el desbloqueador apunta también cuando decide no actuar', () => {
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
  const bloqueos = () => leerDiario().filter(a => a.tipo === 'bloqueo');
  const avisos = () => leerDiario().filter(a => a.tipo === 'aviso');

  it('delata el envoltorio vacío que lo tenía desarmado', () => {
    /*
     * Un solo envoltorio flotante olvidado en la página basta para que el
     * vigilante se calle en toda la jornada. Es la explicación más probable
     * de que nunca haya saltado, y hasta hoy no dejaba ni rastro.
     */
    document.body.style.pointerEvents = 'none';
    document.body.innerHTML = '<div data-radix-popper-content-wrapper></div>';
    pasar(10000);

    expect(document.body.style.pointerEvents).toBe('none');
    expect(bloqueos()).toHaveLength(1);
    expect(bloqueos()[0].texto).toContain('SIN NADA ABIERTO DENTRO');
    expect(bloqueos()[0].texto).toContain('desarmado');
  });

  it('dice cómo estaba apagada, no sólo que lo estaba', () => {
    const raiz = document.createElement('div');
    raiz.id = 'root';
    raiz.setAttribute('inert', '');
    document.body.appendChild(raiz);
    document.body.insertAdjacentHTML('beforeend', '<div data-radix-popper-content-wrapper></div>');
    pasar(10000);

    expect(bloqueos()[0].texto).toContain('INERTE');
    raiz.remove();
  });

  it('no delata el envoltorio si de verdad lleva algo abierto dentro', () => {
    // Un flotante abierto de verdad sostiene el apagado con todo el derecho.
    document.body.style.pointerEvents = 'none';
    document.body.innerHTML =
      '<div data-radix-popper-content-wrapper><div role="menu" data-state="open">Opciones</div></div>';
    pasar(10000);

    expect(bloqueos()).toHaveLength(0);
  });

  it('con un diálogo abierto de verdad calla medio minuto antes de decir nada', () => {
    /*
     * Mirar un «¿eliminar?» treinta segundos es raro pero posible. No quiero
     * inventar fallos que no existen, así que esto no cuenta como congelación:
     * va como aviso.
     */
    document.body.style.pointerEvents = 'none';
    document.body.innerHTML = '<div role="dialog" data-state="open">¿Eliminar?</div>';

    pasar(20000);
    expect(avisos()).toHaveLength(0);

    pasar(12000);
    expect(avisos()).toHaveLength(1);
    expect(avisos()[0].texto).toContain('un diálogo');
    expect(bloqueos()).toHaveLength(0);
  });

  it('lo apunta UNA vez por episodio, no cada dos segundos', () => {
    // El diario es lo que viaja en el reporte de fallo. Si esto se repitiera
    // cada tick, enterraría todo lo demás.
    document.body.style.pointerEvents = 'none';
    document.body.innerHTML = '<div data-radix-popper-content-wrapper></div>';
    pasar(120000);

    expect(bloqueos()).toHaveLength(1);
  });

  it('vuelve a contar desde cero cuando la página se enciende', () => {
    document.body.style.pointerEvents = 'none';
    document.body.innerHTML = '<div data-radix-popper-content-wrapper></div>';
    pasar(10000);
    expect(bloqueos()).toHaveLength(1);

    document.body.style.removeProperty('pointer-events');
    pasar(4000);

    document.body.style.pointerEvents = 'none';
    pasar(10000);
    expect(bloqueos()).toHaveLength(2);
  });

  it('con la página encendida no apunta nada aunque haya envoltorios sueltos', () => {
    // Importa: un envoltorio olvidado con la página bien no molesta a nadie.
    document.body.innerHTML = '<div data-radix-popper-content-wrapper></div>';
    pasar(120000);

    expect(leerDiario()).toHaveLength(0);
  });

  it('cuenta cuántos hay, que un envoltorio y seis no son lo mismo', () => {
    document.body.style.pointerEvents = 'none';
    document.body.innerHTML = '<div data-radix-popper-content-wrapper></div>'.repeat(3);
    pasar(10000);

    expect(bloqueos()[0].texto).toContain('3 ×');
  });
});

describe('quienLoSostiene / soloEnvoltorioVacio', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('con la página limpia no hay nadie sosteniendo nada', () => {
    expect(quienLoSostiene()).toEqual([]);
    expect(soloEnvoltorioVacio()).toBe(false);
  });

  it('un envoltorio vacío es el caso que desarma al vigilante', () => {
    document.body.innerHTML = '<div data-radix-popper-content-wrapper></div>';
    expect(soloEnvoltorioVacio()).toBe(true);
  });

  it('un diálogo abierto no es un envoltorio vacío, aunque haya envoltorios', () => {
    document.body.innerHTML =
      '<div role="dialog" data-state="open">x</div><div data-radix-popper-content-wrapper></div>';
    expect(soloEnvoltorioVacio()).toBe(false);
    expect(quienLoSostiene().join()).toContain('un diálogo');
  });
});
