/**
 * Quién firma lo que se escribe.
 *
 * Fase 0 del paso a bloques (ver PLAN_POR_BLOQUES.md). `FieldValue.updatedBy`
 * existe desde siempre, se arrastra por el formulario, por la cola sin
 * conexión y por el guardado, y nunca lo escribía nadie: en la escala W46729
 * del 20/12/2026 los once campos de bodega salen sin autor.
 *
 * Los dos sitios donde se construye un `FieldValue` son componentes que están
 * hondos en el árbol y que no reciben el usuario por props. Pasarlo por medio
 * formulario para esto sería mucho ruido, y un contexto obligaría a envolver a
 * todo el que los pruebe. Así que el proveedor de sesión deja aquí quién es, y
 * quien necesite firmar lo pregunta.
 *
 * Esto es declarativo: lo pone el móvil, no el servidor. En la fase 1 el autor
 * pasa a ser `autor_id uuid default auth.uid()` en la tabla `anotaciones`, que
 * ya no se puede falsear. Mientras tanto, firmar de más es mejor que no firmar
 * nada: sin firma no hay forma de saber quién escribió qué.
 */

let firmante: string | null = null;

/** Lo llama el proveedor de sesión cada vez que cambia el usuario. */
export function fijarFirmante(id: string | null | undefined): void {
  firmante = id ?? null;
}

/**
 * Quién firma ahora mismo, o `undefined` si no hay sesión.
 *
 * Devuelve `undefined` y no `null` a propósito: es lo que espera
 * `FieldValue.updatedBy`, y así el campo no aparece en el JSON cuando no hay
 * nadie, en vez de aparecer con un nulo dentro.
 */
export function quienFirma(): string | undefined {
  return firmante ?? undefined;
}

/** Sólo para las pruebas: deja el firmante como estaba al arrancar. */
export function olvidarFirmante(): void {
  firmante = null;
}
