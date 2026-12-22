/**
 * Pone en palabras un fallo que viene de cualquier sitio.
 *
 * Los errores de Supabase NO son `Error`: son objetos planos con `message`,
 * `code` y `details`. Al pasarlos por `String(e)` salía «[object Object]» y
 * el diario quedaba lleno de líneas que no decían nada —exactamente lo que
 * pasó el 06/12/2026, nueve veces en el mismo segundo.
 */
/**
 * Mensajes que ocupan sitio y no dicen nada.
 *
 * «Error saving: [object Object]», 22/12/2026 a las 09:21:34, justo en el
 * instante en que nació la W61701. Un `Error` puede traer de mensaje el
 * resultado de pegar un objeto a un texto, y entonces el diario guarda una
 * línea que no sirve para nada: ni qué falló, ni dónde, ni por qué.
 */
const NO_DICE_NADA = new Set(['', '[object object]', 'undefined', 'null', 'error']);

/** Lo que un fallo lleva encima además del mensaje, si lo lleva. */
function loQueSeSepa(o: Record<string, unknown>): string[] {
  return [o.name, o.code && `código ${o.code}`, o.details, o.hint, o.cause]
    .filter((x): x is string => typeof x === 'string' && x.length > 0);
}

export function decirElFallo(e: unknown): string {
  if (e instanceof Error) {
    const m = e.message ?? '';
    if (!NO_DICE_NADA.has(m.trim().toLowerCase())) return m;
    /*
     * El mensaje no dice nada, así que se dice todo lo demás. Da igual que
     * quede feo: una línea fea que identifica el fallo vale infinitamente más
     * que una línea limpia que no lo identifica.
     */
    const partes = loQueSeSepa(e as unknown as Record<string, unknown>);
    // El mensaje NO se vuelve a pegar aquí: si está en la lista es porque no
    // informa de nada, y arrastrarlo dejaría la línea igual de inútil.
    return partes.length ? partes.join(' · ') : 'fallo sin descripción';
  }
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
