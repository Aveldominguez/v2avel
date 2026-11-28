-- El reporte de fallo lleva ahora el diario técnico del móvil.
--
-- El 27/11/2026 se perdió una jornada entera y reconstruir la causa costó una
-- mañana de leer código y mirar capturas, con partes que se quedaron en
-- hipótesis. La descripción del agente dice QUÉ pasó; esto dice por qué.
--
-- Son las últimas anotaciones de su móvil: errores que nadie recogió, cambios
-- de conexión con su hora, guardados a medias. Se graban sólo en su teléfono
-- y viajan únicamente cuando él pulsa enviar. No es telemetría.

ALTER TABLE public.issue_reports
  ADD COLUMN IF NOT EXISTS diagnostico text;

COMMENT ON COLUMN public.issue_reports.diagnostico IS
  'Diario técnico del móvil en el momento del fallo (ver src/lib/diario.ts). Lo adjunta la app al enviar el reporte.';
