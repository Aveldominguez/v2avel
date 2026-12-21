-- Fase 1 de PLAN_POR_BLOQUES.md: el registro de anotaciones.
--
-- Hoy una escala es UNA fila con un JSON dentro (la W46729 del 20/12/2026
-- pesaba 52.937 bytes) y cada campo que se toca reescribe el JSON entero, sin
-- control de concurrencia. Dos móviles guardando a la vez: el segundo pisa al
-- primero entero y en silencio.
--
-- Esta tabla es lo contrario: una fila por anotación, SÓLO SE INSERTA. Una
-- corrección no modifica nada, inserta una fila nueva que anula a la anterior.
-- Dos personas en campos distintos no comparten fila y no pueden chocar; en el
-- mismo campo salen dos filas, vale la última, y se ven las dos con su autor.
--
-- En esta fase se escribe EN PARALELO con el JSON de siempre: para los agentes
-- no cambia nada. El JSON sigue siendo la verdad hasta la fase 4.

CREATE TABLE IF NOT EXISTS public.anotaciones (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escala_id    uuid NOT NULL REFERENCES public.turnarounds(id) ON DELETE CASCADE,
  bloque       text NOT NULL,
  campo        text NOT NULL,
  valor        text NOT NULL DEFAULT '',
  -- El autor lo pone la base de datos, no el móvil: con `default auth.uid()` y
  -- la política de abajo, nadie puede firmar en nombre de otro. Esto es lo que
  -- la fase 0 no podía dar, porque allí el id lo escribía el cliente.
  autor_id     uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  autor_nombre text,
  creado_en    timestamptz NOT NULL DEFAULT now(),
  -- Cuándo lo escribió el agente en su móvil, que no es cuándo llegó aquí:
  -- con la cola sin conexión pueden ir horas de diferencia, y para saber qué
  -- valor vale manda la hora del móvil, no la de llegada.
  anotado_en   timestamptz NOT NULL DEFAULT now(),
  anula_a      uuid REFERENCES public.anotaciones(id),
  dispositivo  text
);

COMMENT ON TABLE public.anotaciones IS
  'Registro por bloques de una escala. Sólo se inserta: una corrección es una fila nueva con anula_a. Ver PLAN_POR_BLOQUES.md.';
COMMENT ON COLUMN public.anotaciones.anotado_en IS
  'Hora del móvil al escribirlo. Es la que decide qué valor vale, no creado_en.';
COMMENT ON COLUMN public.anotaciones.autor_id IS
  'Lo pone la base de datos con auth.uid(); el móvil no puede falsearlo.';

CREATE INDEX IF NOT EXISTS anotaciones_por_escala
  ON public.anotaciones (escala_id, anotado_en DESC);
CREATE INDEX IF NOT EXISTS anotaciones_por_campo
  ON public.anotaciones (escala_id, campo, anotado_en DESC);

ALTER TABLE public.anotaciones ENABLE ROW LEVEL SECURITY;

-- Insertar: sólo en nombre propio, y sólo en una escala que ya exista.
DROP POLICY IF EXISTS "firmar lo propio" ON public.anotaciones;
CREATE POLICY "firmar lo propio"
  ON public.anotaciones
  FOR INSERT
  TO authenticated
  WITH CHECK (autor_id = auth.uid());

-- Leer: de momento igual de estrecho que hoy — el dueño de la escala. Abrirlo
-- a varias personas es la fase 5, y se abre a propósito y por separado, no de
-- rebote al crear la tabla.
DROP POLICY IF EXISTS "leer las de mis escalas" ON public.anotaciones;
CREATE POLICY "leer las de mis escalas"
  ON public.anotaciones
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.turnarounds t
       WHERE t.id = anotaciones.escala_id
         AND t.user_id = auth.uid()
    )
  );

-- Los administradores ven todas, igual que ya ven todas las escalas.
DROP POLICY IF EXISTS "los administradores ven todas las anotaciones" ON public.anotaciones;
CREATE POLICY "los administradores ven todas las anotaciones"
  ON public.anotaciones
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- Nadie modifica ni borra una anotación: no se crea ninguna política de UPDATE
-- ni de DELETE, así que con RLS activo quedan prohibidas para todo el mundo.
-- El registro es sólo de inserción, y eso es lo que hace que el historial no se
-- pueda perder ni reescribir.

-- Tiempo real, como ya se hace con equipment_state.
ALTER PUBLICATION supabase_realtime ADD TABLE public.anotaciones;
