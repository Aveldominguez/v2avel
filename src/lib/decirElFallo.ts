/**
 * Pone en palabras un fallo que viene de cualquier sitio.
 *
 * Los errores de Supabase NO son `Error`: son objetos planos con `message`,
 * `code` y `details`. Al pasarlos por `String(e)` salía «[object Object]» y
 * el diario quedaba lleno de líneas que no decían nada —exactamente lo que
 * pasó el 06/12/2026, nueve veces en el mismo segundo.
 */
export function decirElFallo(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === 'string') return e;
  if (e && typeof e === 'object') {
    const o = e as Record<string, unknown>;
    const partes = [o.message, o.code && `código ${o.code}`, o.details, o.hint]
      .filter((x): x is string => typeof x === 'string' && x.length > 0);
    if (partes.length) return partes.join(' · ');
    try {
      return JSON.stringify(e).slice(0, 300);
    } catch {
      return 'fallo sin descripción';
    }
  }
  return String(e);
}
