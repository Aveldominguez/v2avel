-- La tabla de los CPM, que se creó a mano en el panel y no estaba en ninguna
-- migración: quien levantase la base de datos desde el repositorio se quedaba
-- sin la tabla con más filas de la app, y la copia de seguridad no tenía dónde
-- volcarse. Se descubrió el 24/12/2026 ensayando una restauración.
--
-- La definición sale de producción. Va con esta fecha porque la migración
-- siguiente (20260620162114) ya la da por creada. En producción NO hace falta
-- ejecutarla, y si se ejecuta no cambia nada.
CREATE TABLE IF NOT EXISTS public.flight_cpm_data (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  flight_sn    text NOT NULL,
  flight_date  date NOT NULL,
  arrival_fn   text,
  container_id text,
  position     text,
  weight_kg    numeric,
  pieces       integer,
  content_code text,
  raw_line     text,
  created_at   timestamptz DEFAULT now(),
  line_number  integer,
  CONSTRAINT uq_cpm_sn_date_line UNIQUE (flight_sn, flight_date, raw_line)
);

CREATE INDEX IF NOT EXISTS idx_cpm_flight_sn ON public.flight_cpm_data (flight_sn, flight_date);
CREATE INDEX IF NOT EXISTS idx_cpm_sn_date   ON public.flight_cpm_data (flight_sn, flight_date);
