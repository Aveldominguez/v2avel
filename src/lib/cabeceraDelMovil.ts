import { APP_VERSION } from '@/config/version';

/**
 * Las cuatro líneas que había que tener el 16/12 y no se tenían.
 *
 * Ese día hubo una congelación de verdad: el agente no podía tocar nada y
 * tuvo que cerrar la app entera. El detector no escribió una sola línea, y
 * quedaron dos explicaciones incompatibles —el hilo seguía vivo, o el móvil
 * llevaba un paquete viejo sin detector— que no se pudieron separar porque
 * el reporte no decía qué versión ni qué móvil lo había escrito.
 *
 * Nada de esto identifica a nadie: ni cuenta, ni nombre, ni posición. Sólo
 * qué software estaba corriendo.
 */
/**
 * Qué aparato es, en una línea corta: «iPhone 18.7», «Android 15»,
 * «escritorio». No identifica a nadie: sólo dice qué software corre.
 *
 * Lo usan la cabecera del reporte y cada anotación del registro por bloques,
 * para poder cruzar una anotación rara con el diario del móvil que la escribió.
 */
export function nombreDelAparato(): string {
  try {
    const ua = navigator.userAgent;
    const movil = /iPhone|iPad|Android/.exec(ua)?.[0] ?? 'escritorio';
    const so = /(?:Android|CPU(?: iPhone)? OS)[ _](\d+[._]?\d*)/.exec(ua)?.[1]?.replace('_', '.');
    return `${movil}${so ? ` ${so}` : ''}`;
  } catch {
    return 'desconocido';
  }
}

export function cabeceraDelMovil(): string {
  const l: string[] = [];
  l.push(`versión de la app: v${APP_VERSION}`);

  try {
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;
    l.push(`instalada en la pantalla de inicio: ${standalone ? 'sí' : 'no (abierta en el navegador)'}`);
  } catch { /* da igual */ }

  try {
    const sw = navigator.serviceWorker?.controller;
    /*
     * Si no hay `controller`, la pestaña NO la está sirviendo el service
     * worker: la app corre contra la red directamente y puede estar en una
     * versión distinta de la instalada. Saberlo cambia el diagnóstico.
     */
    l.push(`servida por el service worker: ${sw ? 'sí' : 'NO — la pestaña va por su cuenta'}`);
  } catch { /* da igual */ }

  try {
    l.push(`móvil: ${nombreDelAparato()}`);
  } catch { /* da igual */ }

  try {
    const m = (performance as unknown as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
    if (m) l.push(`memoria: ${Math.round(m.usedJSHeapSize / 1048576)} MB de ${Math.round(m.jsHeapSizeLimit / 1048576)} MB`);
  } catch { /* da igual */ }

  return l.join('\n');
}
