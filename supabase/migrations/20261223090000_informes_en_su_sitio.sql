-- Los informes, todos en el mismo sitio.
--
-- Hasta hoy había dos y ninguno servía para consultar:
--
--   * El informe de incidente de una escala vivía DENTRO del JSONB de la
--     escala (`times.incidentReport`). Hay 11 escritos por agentes. No se
--     pueden listar, ni buscar, ni filtrar: para encontrar uno hay que abrir
--     escalas de una en una.
--   * `standalone_reports`, para los que no van ligados a una escala, se creó
--     en octubre y tiene CERO filas. Nadie la ha usado.
--
-- Así que el panel enseña una tabla vacía mientras los informes de verdad son
-- invisibles.
--
-- Un informe puede ir ligado a una escala o no, y cuantos más datos de la
-- escala lleve, mejor. También los hay sobre un trabajador por un hecho
-- aislado, sin escala ninguna. Todos son la misma cosa y van juntos.
--
-- Tabla NUEVA y no un renombrado de `standalone_reports`: así da igual si
-- esto se ejecuta antes o después de publicar la versión. Un renombrado
-- dejaría la app rota en la ventana intermedia. `standalone_reports` queda
-- vacía y se borra en otra migración cuando la versión lleve días en marcha.
--
-- Todo el fichero se puede ejecutar más de una vez sin romper nada.

CREATE TABLE IF NOT EXISTS public.informes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  autor_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  -- Copiado, no por referencia al perfil: si mañana alguien se cambia el
  -- nombre, el informe que ya se entregó firmado no puede cambiar solo.
  -- Y RESTRICT arriba, no CASCADE: borrar una cuenta no puede llevarse por
  -- delante los informes que esa persona escribió.
  autor_nombre TEXT NOT NULL,

  -- Día de los hechos, que no tiene por qué ser el de hoy.
  fecha DATE NOT NULL,
  descripcion TEXT NOT NULL,

  /*
   * La escala, cuando la hay.
   *
   * SET NULL y no CASCADE: si alguien borra la escala, el informe SOBREVIVE.
   * Un informe es una constancia de algo que pasó, y perderlo porque se
   * limpió una escala sería justo lo contrario de para lo que existe. Por eso
   * se guarda al lado una copia del vuelo y de la fecha: el informe se sigue
   * entendiendo solo cuando la escala ya no está.
   */
  escala_id UUID REFERENCES public.turnarounds(id) ON DELETE SET NULL,
  vuelo TEXT,

  -- Dónde ocurrió. Texto libre: vale un parking, una puerta o un almacén.
  lugar TEXT,

  /*
   * De quién trata, cuando trata de alguien.
   *
   * Texto libre a propósito, DE MOMENTO. La plantilla de trabajadores todavía
   * no existe en esta base de datos: llegará con el módulo de Formación, que
   * saca el personal de ARION y sólo da de alta a quien tiene curso asignado.
   * Cuando exista, esto pasa a ser una referencia y se migra lo que haya.
   * Mientras tanto, es mejor poder escribir el nombre que no poder registrar
   * el hecho.
   */
  sobre_quien TEXT,

  /*
   * De dónde salió: 'escala' o 'suelto'.
   *
   * Se guarda en vez de deducirse de `escala_id`, porque si mañana se borra la
   * escala el informe pasaría a parecer suelto y dejaría de ser cierto cómo
   * se escribió.
   */
  origen TEXT NOT NULL DEFAULT 'suelto'
    CHECK (origen IN ('escala', 'suelto')),

  /*
   * Las tres casillas de la cabecera, TAL CUAL se imprimieron.
   *
   * No se reconstruyen al reexportar, y es a propósito. El informe de escala
   * imprime NOMBRE / VUELO·FECHA / PARKING y el suelto NOMBRE / FECHA /
   * UBICACIÓN. Si el panel las volviera a montar, bastaría con que mañana
   * cambie una etiqueta para que el PDF que saca el administrador deje de
   * coincidir con el que se entregó firmado. Un informe es una constancia:
   * se reimprime igual que salió, no parecido.
   *
   * Forma: [{"etiqueta":"NOMBRE","valor":"..."}, ...], tres siempre.
   */
  casillas JSONB,

  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- El panel los lista por fecha y filtra por autor, por escala y por persona.
CREATE INDEX IF NOT EXISTS informes_por_fecha ON public.informes (fecha DESC, creado_en DESC);
CREATE INDEX IF NOT EXISTS informes_por_autor ON public.informes (autor_id, fecha DESC);
CREATE INDEX IF NOT EXISTS informes_por_escala ON public.informes (escala_id) WHERE escala_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS informes_por_persona ON public.informes (sobre_quien) WHERE sobre_quien IS NOT NULL;

/*
 * Disparador propio y NO `update_updated_at_column()`, que es el que usan las
 * demás tablas.
 *
 * Esa función escribe `NEW.updated_at`, y aquí la columna se llama
 * `actualizado_en`, como en `anotaciones`, que es el estilo de las tablas
 * nuevas. Engancharla habría hecho fallar TODAS las correcciones de informes
 * con «record "new" has no field "updated_at"», y además sólo al corregir
 * uno: la primera escritura va bien, así que no se habría visto hasta que
 * alguien editara un informe ya guardado.
 */
CREATE OR REPLACE FUNCTION public.informes_marcar_actualizado()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.actualizado_en = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS informes_actualizado_en ON public.informes;
CREATE TRIGGER informes_actualizado_en
  BEFORE UPDATE ON public.informes
  FOR EACH ROW
  EXECUTE FUNCTION public.informes_marcar_actualizado();

ALTER TABLE public.informes ENABLE ROW LEVEL SECURITY;

-- Cada uno ve los suyos; los administradores, todos. Revisar informes es
-- justo para lo que existe el panel.
DROP POLICY IF EXISTS "ver los informes propios y, de admin, todos" ON public.informes;
CREATE POLICY "ver los informes propios y, de admin, todos"
  ON public.informes FOR SELECT TO authenticated
  USING (autor_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- Se firma con el propio id, y hace falta estar aprobado: una cuenta
-- bloqueada no escribe informes.
DROP POLICY IF EXISTS "escribir los informes propios" ON public.informes;
CREATE POLICY "escribir los informes propios"
  ON public.informes FOR INSERT TO authenticated
  WITH CHECK (autor_id = auth.uid() AND public.is_approved(auth.uid()));

DROP POLICY IF EXISTS "corregir los informes propios" ON public.informes;
CREATE POLICY "corregir los informes propios"
  ON public.informes FOR UPDATE TO authenticated
  USING (autor_id = auth.uid() AND public.is_approved(auth.uid()))
  WITH CHECK (autor_id = auth.uid() AND public.is_approved(auth.uid()));

/*
 * Borrar: SÓLO administradores.
 *
 * Es deliberado y es distinto de como funcionaba `standalone_reports`, donde
 * el autor podía borrar el suyo. Un informe sobre un hecho aislado o sobre
 * una actuación inapropiada es una constancia, y quien lo escribe no debería
 * poder hacerla desaparecer después. Corregir sí; borrar, no.
 *
 * Si se decide lo contrario, se cambia aquí y se publica sólo esta política.
 */
DROP POLICY IF EXISTS "borrar informes, sólo administradores" ON public.informes;
CREATE POLICY "borrar informes, sólo administradores"
  ON public.informes FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

COMMENT ON TABLE public.informes IS
  'Informes de incidente, con escala o sin ella. Sustituye a standalone_reports y a times.incidentReport.';

/*
 * Los 11 informes que están dentro de las escalas se traen aquí.
 *
 * Se copian, no se mueven: `times.incidentReport` se queda donde está porque
 * el PDF de la escala y el recuperador lo leen de ahí. Sacarlo del JSONB es
 * trabajo de la fase 4, cuando la escala entera salga del blob.
 *
 * `ON CONFLICT DO NOTHING` sobre la clave natural para que repetir la
 * migración no duplique nada.
 */
CREATE UNIQUE INDEX IF NOT EXISTS informes_uno_por_escala
  ON public.informes (escala_id) WHERE escala_id IS NOT NULL AND origen = 'escala';

INSERT INTO public.informes (autor_id, autor_nombre, fecha, descripcion, escala_id, vuelo, origen, casillas, creado_en)
SELECT
  t.user_id,
  COALESCE(NULLIF(TRIM(t.times->'incidentReport'->>'nombre'), ''), 'Sin nombre'),
  t.date,
  t.times->'incidentReport'->>'descripcion',
  t.id,
  t.flight_number,
  'escala',
  /*
   * Se rearman para los 11 que ya existen, que es lo único que se puede
   * hacer: no se guardó cómo se imprimieron. El parking sale de la escala
   * cuando está (vive en `tango`), y si no, en blanco. De aquí en adelante
   * se guardan al escribirlos y esto no vuelve a hacer falta.
   */
  jsonb_build_array(
    jsonb_build_object('etiqueta', 'NOMBRE',
      'valor', COALESCE(NULLIF(TRIM(t.times->'incidentReport'->>'nombre'), ''), '')),
    jsonb_build_object('etiqueta', 'VUELO/FECHA',
      'valor', CONCAT_WS(' · ', t.flight_number, TO_CHAR(t.date, 'DD/MM/YYYY'))),
    jsonb_build_object('etiqueta', 'PARKING',
      'valor', COALESCE(NULLIF(TRIM(COALESCE(t.times->>'tango', '')), ''), ''))
  ),
  t.created_at
FROM public.turnarounds t
WHERE NULLIF(TRIM(COALESCE(t.times->'incidentReport'->>'descripcion', '')), '') IS NOT NULL
ON CONFLICT DO NOTHING;
