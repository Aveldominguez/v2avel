-- Lo que producción tiene y el repositorio no.
--
-- El 24/12/2026 se levantó la base de datos entera desde estas migraciones y se
-- comparó, pieza a pieza, con la de producción. Faltaba esto, que en su día se
-- hizo a mano en el panel. Sin ello una restauración sale con huecos.
--
-- En producción NO hace falta ejecutarla. Si se ejecuta, no cambia nada.

-- 1. La hora estimada de salida de los vuelos programados.
ALTER TABLE public.scheduled_flights ADD COLUMN IF NOT EXISTS etd text;

-- 2. Un vuelo se distingue también por el movimiento y la hora: el mismo número
--    puede llegar y salir el mismo día. La versión vieja lo impedía.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.scheduled_flights'::regclass
       AND conname = 'scheduled_flights_system_unique'
  ) THEN
    DROP INDEX IF EXISTS public.scheduled_flights_system_unique;
    ALTER TABLE public.scheduled_flights
      ADD CONSTRAINT scheduled_flights_system_unique
      UNIQUE (flight_date, flight_number, movement_type, sdt);
  END IF;
END $$;

-- 3. La misma anotación no entra dos veces aunque se reintente el envío.
CREATE UNIQUE INDEX IF NOT EXISTS anotaciones_una_por_campo_e_instante
  ON public.anotaciones (escala_id, campo, anotado_en);

-- 4. Los partes de viento cuentan como trabajo de la escala. Sin esto, la
--    protección contra el vaciado no los echaría de menos.
CREATE OR REPLACE FUNCTION public.riqueza_escala(t jsonb, fv jsonb, obs text)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT jsonb_build_object(
    'horas', (SELECT count(*) FROM jsonb_each_text(COALESCE(t, '{}'::jsonb))
               WHERE value ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
    'bodegas', (SELECT count(*) FROM jsonb_each_text(
                  CASE WHEN jsonb_typeof(t -> 'bodegasData') = 'object'
                       THEN t -> 'bodegasData' ELSE '{}'::jsonb END)
                WHERE COALESCE(TRIM(value), '') <> ''),
    'personal', COALESCE(jsonb_array_length(
                  CASE WHEN jsonb_typeof(t -> 'personal') = 'array' THEN t -> 'personal' END), 0),
    'equipos', COALESCE(jsonb_array_length(
                  CASE WHEN jsonb_typeof(t -> 'equipment') = 'array' THEN t -> 'equipment' END), 0),
    'adjuntos',
        COALESCE(jsonb_array_length(CASE WHEN jsonb_typeof(t -> 'loadingSheetUrls') = 'array' THEN t -> 'loadingSheetUrls' END), 0)
      + COALESCE(jsonb_array_length(CASE WHEN jsonb_typeof(t -> 'fileUrls') = 'array' THEN t -> 'fileUrls' END), 0)
      + COALESCE(jsonb_array_length(CASE WHEN jsonb_typeof(t -> 'observationPhotos') = 'array' THEN t -> 'observationPhotos' END), 0),
    'campos', (SELECT count(*) FROM jsonb_array_elements(
                 CASE WHEN jsonb_typeof(fv) = 'array' THEN fv ELSE '[]'::jsonb END) e
               WHERE COALESCE(TRIM(e ->> 'value'), '') <> ''),
    'observaciones', CASE WHEN COALESCE(TRIM(obs), '') = '' THEN 0 ELSE 1 END,
    -- Los partes de viento anotados durante la escala. Espejo de riqueza()
    -- en src/utils/guardadoSeguro.ts: los dos tienen que contar igual.
    'meteo', COALESCE(jsonb_array_length(
                CASE WHEN jsonb_typeof(t -> 'meteo' -> 'observaciones') = 'array'
                     THEN t -> 'meteo' -> 'observaciones' END), 0)
  );
$$;
