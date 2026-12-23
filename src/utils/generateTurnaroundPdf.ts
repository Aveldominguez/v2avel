import { TurnaroundTimes, AirlineCode, AIRLINES, getEscalaTimeFields, getPushBackField, FieldValue, TimeFieldConfig } from '@/types/turnaround';
// getFieldsByAirline removed: códigos de carga ya no se exportan en PDF
import { getCompartmentsByAirline, isPairedHold, activeSubHolds } from '@/data/compartmentDefinitions';
import { getEquipmentCategories, EquipmentSelection } from '@/data/equipmentDefinitions';
import { formatBaggageBelt } from '@/utils/baggageBelt';
import { format } from 'date-fns';
import { getSignedUrl, getSignedUrls } from '@/utils/storageUrl';
import { es } from 'date-fns/locale';
import { supabase } from '@/integrations/supabase/client';
import { PDF_LIBS, PDF_TOOLBAR_Y_SCRIPT, entregarPdfHtml } from './pdfShell';
import { camposQueCuelgan } from '@/lib/camposQueCuelgan';

const escapeHtml = (s: string) =>
  String(s ?? '').replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c] as string));

export async function buildAirCanadaScannerHtml(
  flightNumber: string,
  flightDate: string,
  titulos: { arrival: string; departure: string } = {
    arrival: 'Escáner Descarga (Arrival)',
    departure: 'Escáner Carga (Departure)',
  },
): Promise<string> {
  if (!flightNumber || !flightDate) return '';
  const [{ data: positions }, { data: bulkRows }] = await Promise.all([
    supabase
      .from('ac_load_sheet_data')
      .select('*')
      .eq('flight_number', flightNumber)
      .eq('flight_date', flightDate),
    supabase
      .from('ac_bulk_data')
      .select('*')
      .eq('flight_number', flightNumber)
      .eq('flight_date', flightDate),
  ]);

  const pos = positions ?? [];
  const bulks = bulkRows ?? [];
  if (pos.length === 0 && bulks.length === 0) return '';

  const bulkLabels: Array<[string, string]> = [
    ['bf', 'BF'], ['by_val', 'BY'], ['dom', 'DOM'], ['usa', 'USA'],
    ['int_val', 'INT'], ['bg', 'BG'], ['rush', 'RUSH'],
  ];

  const renderSection = (scanType: 'arrival' | 'departure', title: string) => {
    const rows = pos.filter((r: any) => r.scan_type === scanType);
    const bulk = bulks.find((b: any) => b.scan_type === scanType);
    if (rows.length === 0 && !bulk) return '';

    const renderTable = (section: 'FWD' | 'AFT') => {
      const sec = rows
        .filter((r: any) => r.fwd_section === section)
        .sort((a: any, b: any) => String(a.position).localeCompare(String(b.position)));
      if (sec.length === 0) return '';
      const body = sec.map((r: any) => {
        const isNil = !r.container_id && !r.weight_kg && !r.pieces;
        if (isNil) {
          return `
        <tr style="background:#f5f5f5;color:#666;">
          <td style="text-align:center;font-family:monospace;">${escapeHtml(r.position)}${r.is_door_position ? ' 🚪' : ''}</td>
          <td style="font-family:monospace;font-weight:bold;text-align:center;" colspan="6">NIL</td>
        </tr>
      `;
        }
        return `
        <tr>
          <td style="text-align:center;font-family:monospace;">${escapeHtml(r.position)}${r.is_door_position ? ' 🚪' : ''}</td>
          <td style="font-family:monospace;">${escapeHtml(r.container_id ?? '')}</td>
          <td style="text-align:right;">${r.weight_kg ?? ''}</td>
          <td style="text-align:right;">${r.pieces ?? ''}</td>
          <td style="text-align:right;">${r.percentage ?? ''}</td>
          <td>${escapeHtml(r.notes ?? '')}</td>
          <td style="text-align:center;">${escapeHtml(r.manual_order ?? '')}</td>
        </tr>
      `;
      }).join('');
      return `
        <h3>${section}</h3>
        <table class="data-table">
          <tr style="background:#e5e5e5;font-weight:bold;">
            <td style="text-align:center;">Pos</td>
            <td>Contenedor</td>
            <td style="text-align:right;">Peso (kg)</td>
            <td style="text-align:right;">Piezas</td>
            <td style="text-align:right;">%</td>
            <td>Notas</td>
            <td style="text-align:center;">Orden</td>
          </tr>
          ${body}
        </table>
      `;
    };

    let bulkHtml = '';
    if (bulk) {
      const active = bulkLabels.filter(([k]) => Number((bulk as any)[k] ?? 0) > 0);
      if (active.length > 0) {
        bulkHtml = `
          <h3>BULK</h3>
          <table class="data-table">
            <tr style="background:#e5e5e5;font-weight:bold;">
              ${active.map(([, l]) => `<td style="text-align:center;">${l}</td>`).join('')}
            </tr>
            <tr>
              ${active.map(([k]) => `<td style="text-align:center;font-family:monospace;">${(bulk as any)[k]}</td>`).join('')}
            </tr>
          </table>
        `;
      }
    }

    return `
      <h2>${title}</h2>
      ${renderTable('FWD')}
      ${renderTable('AFT')}
      ${bulkHtml}
    `;
  };

  return renderSection('arrival', titulos.arrival) +
         renderSection('departure', titulos.departure);
}

interface PdfData {
  flightNumber: string;
  date: Date;
  airline: AirlineCode;
  aircraftModel: string;
  isRemote: boolean;
  remoteLocation: string;
  tango: string;
  times: TurnaroundTimes;
  fieldValues: FieldValue[];
  observations: string;
}

/**
 * Qué imágenes se llevan al PDF. Todo desactivado por defecto: imprimir un
 * informe costaba tres hojas o más, y las fotos eran la mayor parte. Se eligen
 * en el diálogo previo, así que nunca se imprime de más por descuido.
 */
export interface PdfImageOptions {
  loadingSheets?: boolean;
  files?: boolean;
  observationPhotos?: boolean;
}

/**
 * Las filas de la tabla de horas del PDF.
 *
 * Vive fuera de `generateTurnaroundPdf` para poder probarla: la generación del
 * PDF entero necesita un navegador, y esto es lo único que decide qué datos de
 * la escala acaban en el papel. Hasta el 23/12/2026 no tenía ni una prueba, y
 * se le habían caído dos familias enteras de campos sin que nadie se enterara.
 */
export function construirFilasDeHoras(
  campos: readonly TimeFieldConfig[],
  times: TurnaroundTimes,
  airline: AirlineCode,
): string {
  return campos.map(f => {
    let fila: string;
    if (f.type === 'boolean') {
      const val = times[f.key] as boolean;
      fila = `<tr><td>${f.label}</td><td>${val ? 'SÍ' : 'NO'}</td></tr>`;
    } else if (f.type === 'boolean-text' || f.type === 'acu') {
      /*
       * El ACU es un sí/no con los datos del equipo al lado, igual que
       * `boolean-text`. Tenía su propio tipo y por eso caía en la rama
       * genérica, que espera texto: en el papel salía «true». Lo llevan las
       * 28 aerolíneas, así que el fallo estaba en todos los PDF.
       */
      const boolVal = times[f.key] as boolean;
      const textKey = `${String(f.key)}Data` as keyof TurnaroundTimes;
      const textVal = (times[textKey] as string) || '';
      fila = `<tr><td>${f.label}</td><td>${boolVal ? `SÍ — ${textVal || '—'}` : 'NO'}</td></tr>`;
    } else if (f.type === 'number-toggle') {
      /*
       * Sí/no con un recuento que vive en `countKey`. También caía en la rama
       * genérica e imprimía «true» cuando había tránsitos y «—» cuando no.
       * El cuántos lo pone `camposQueCuelgan`, en la fila de debajo.
       */
      const boolVal = times[f.key] as boolean;
      fila = `<tr><td>${f.label}</td><td>${boolVal ? 'SÍ' : 'NO'}</td></tr>`;
    } else {
      const val = times[f.key] as string | null;
      fila = `<tr><td>${f.label}</td><td>${val || '—'}</td></tr>`;
    }

    /*
     * Lo que cuelga del campo, justo detrás de él: los muelles 2º a 4º, las
     * jardineras 2ª a 6ª, las ristras de Amazon, las reediciones de la LIR y
     * el recuento que acompaña a un sí/no.
     *
     * Antes esto eran tres bloques escritos a mano, y faltaban dos familias.
     * Medido el 23/12/2026 sobre las 1.595 escalas de producción: 264 tenían
     * una hora de 2º Muelle que no salía en este PDF, y el recuento de
     * tránsitos no salía nunca, porque `number-toggle` cae en la rama
     * genérica y ésa sólo imprime el sí/no.
     *
     * Ahora la lista la da `camposQueCuelgan`, la misma que usan el registro
     * por bloques y la hoja de Control de Rampa. Va FUERA del if/else para
     * que un recuento colgado de un sí/no también salga.
     */
    for (const extra of camposQueCuelgan(f, airline)) {
      const bruto = times[extra.key as keyof TurnaroundTimes];
      const texto = typeof bruto === 'number'
        ? String(bruto)
        : (typeof bruto === 'string' ? bruto.trim() : '');
      if (texto) fila += `<tr><td>${extra.label}</td><td>${escapeHtml(texto)}</td></tr>`;
    }

    return fila;
  }).join('');
}

export const generateTurnaroundPdf = async (data: PdfData, images: PdfImageOptions = {}) => {
  const airlineInfo = AIRLINES.find(a => a.code === data.airline);
  // Los mismos campos que muestra la escala: el PDF no decide por su cuenta.
  const baseTimeFields = getEscalaTimeFields(data.airline, data.isRemote, data.times.soloLlegada, data.times.soloSalida);
  // Append Push Back field if applicable (parking T always, or remote with toggle on)
  const showPushBack = !data.isRemote || data.times.pushBack;
  const timeFields = showPushBack ? [...baseTimeFields, getPushBackField()] : baseTimeFields;
  // const fields = getFieldsByAirline(data.airline); // eliminado del PDF
  const compartments = getCompartmentsByAirline(data.airline, data.aircraftModel);

  const getValue = (fieldId: string): string =>
    data.fieldValues.find(v => v.fieldDefinitionId === fieldId)?.value || '—';

  /**
   * Reparte filas de etiqueta+valor en varias columnas.
   *
   * La tabla original gastaba una fila entera por dato: etiqueta al 30% y el
   * resto de la hoja vacío. Un informe se iba a tres hojas. Con tres pares por
   * fila esa sección ocupa un tercio.
   *
   * Se transforma el HTML ya montado en vez de rehacer la construcción: así se
   * conservan intactos los casos especiales (ristras de Amazon, jardineras
   * añadidas, ACU…) que generan filas de más.
   */
  const toCompactRows = (rowsHtml: string, perRow = 3): string => {
    const filas = rowsHtml.match(/<tr>[\s\S]*?<\/tr>/g) ?? [];
    const pares: string[] = [];
    for (const fila of filas) {
      const celdas = fila.match(/<td[^>]*>[\s\S]*?<\/td>/g);
      if (!celdas || celdas.length < 2) continue;
      pares.push(
        celdas[0].replace(/^<td[^>]*>/, '<td class="k">') +
        celdas[1].replace(/^<td[^>]*>/, '<td class="v">'),
      );
    }
    const salida: string[] = [];
    for (let i = 0; i < pares.length; i += perRow) {
      const grupo = pares.slice(i, i + perRow);
      // Se rellena el hueco final para que la rejilla no quede descuadrada.
      while (grupo.length < perRow) grupo.push('<td class="k vacia"></td><td class="v vacia"></td>');
      salida.push(`<tr>${grupo.join('')}</tr>`);
    }
    return salida.join('');
  };

  // Build times rows
  const timesRows = construirFilasDeHoras(timeFields, data.times, data.airline);

  // Build compartments
  let compartmentsHtml = '';
  if (compartments.length > 0) {
    compartmentsHtml = compartments.map(comp => {
      const isItaStyle = comp.holdStyle === 'ita';
      let holdsHtml = '';

      if (isItaStyle) {
        // ITA-style: type + número + contenido per hold
        const leerCampo = (id: string): string =>
          data.fieldValues.find(v => v.fieldDefinitionId === id)?.value || '';
        // Una posición divisible se imprime como esté puesta ese día: una fila
        // si va en palé, dos si está partida en L y R.
        holdsHtml = comp.holds.flatMap(hold => {
          if (isPairedHold(hold)) return [];
          return activeSubHolds(hold, leerCampo);
        }).map(hold => {
          const typeVal = leerCampo(`${hold.id}-type`) || '—';
          // El número del contenedor es la numeración más su terminación:
          // «31063» + «AD» es el AKE31063AD que viene en la LIR.
          const sufVal = leerCampo(`${hold.id}-suf`);
          const numeración = leerCampo(`${hold.id}-num`);
          const numVal = numeración
            ? `${numeración}${sufVal && sufVal !== 'NIL' ? sufVal : ''}`
            : '—';
          const contentVal = leerCampo(`${hold.id}-content`) || '—';
          const isNil = typeVal === 'NIL';
          return `
            <tr>
              <td rowspan="2" style="vertical-align:middle;text-align:center;font-size:13px;">${hold.label}</td>
              <td style="width:18%;text-align:center;">${isNil ? 'NIL' : typeVal}</td>
              <td style="width:18%;text-align:center;font-family:monospace;">${isNil ? 'NIL' : numVal}</td>
            </tr>
            <tr>
              <td colspan="2" style="background:#fafafa;">${isNil ? 'NIL' : contentVal}</td>
            </tr>
          `;
        }).join('');

        return `
          <h3>${comp.compartmentName}</h3>
          <table class="data-table ita-table">
            <tr style="background:#e5e5e5;font-weight:bold;">
              <td style="width:14%;text-align:center;">Bodega</td>
              <td style="text-align:center;">Tipo</td>
              <td style="text-align:center;">Nº Contenedor</td>
            </tr>
            ${holdsHtml}
          </table>
        `;
      }

      holdsHtml = comp.holds.map(hold => {
        if (isPairedHold(hold)) {
          return `<tr><td>${hold.left.label}</td><td>${getValue(hold.left.id)}</td><td>${hold.right.label}</td><td>${getValue(hold.right.id)}</td></tr>`;
        }
        return `<tr><td>${hold.label}</td><td colspan="3">${getValue(hold.id)}</td></tr>`;
      }).join('');

      // Expandable extra fields
      let extrasHtml = '';
      if (comp.expandable) {
        let i = 0;
        while (true) {
          const fieldId = `${comp.id}-extra-${i}`;
          const val = data.fieldValues.find(v => v.fieldDefinitionId === fieldId)?.value;
          if (val === undefined && i >= (comp.expandableDefault ?? 5)) break;
          if (val) {
            extrasHtml += `<tr><td>${i + 1}</td><td colspan="3">${val}</td></tr>`;
          }
          i++;
          if (i > 50) break; // safety
        }
      }

      return `
        <h3>${comp.compartmentName}</h3>
        <table class="data-table">
          ${holdsHtml}
          ${extrasHtml}
        </table>
      `;
    }).join('');
  }

  // Build equipment section
  let equipmentHtml = '';
  const equipmentSelections = (data.times.equipment || []) as EquipmentSelection[];
  const filledEquipment = equipmentSelections.filter(e => e.equipmentId);
  if (filledEquipment.length > 0) {
    const allCategories = getEquipmentCategories(data.aircraftModel);
    const grouped = new Map<string, { label: string; items: { label: string; percentage: string }[] }>();
    
    for (const sel of filledEquipment) {
      const cat = allCategories.find(c => c.id === sel.categoryId);
      if (!cat) continue;
      const item = cat.items.find(i => i.id === sel.equipmentId);
      if (!item) continue;
      
      if (!grouped.has(sel.categoryId)) {
        grouped.set(sel.categoryId, { label: cat.label, items: [] });
      }
      grouped.get(sel.categoryId)!.items.push({
        label: item.label,
        percentage: sel.percentage || '—',
      });
    }
    
    const rows = Array.from(grouped.values()).map(g =>
      g.items.map(item =>
        `<tr><td>${g.label}</td><td>${item.label}</td><td style="text-align:center;">${item.percentage}${item.percentage !== '—' ? '%' : ''}</td></tr>`
      ).join('')
    ).join('');
    
    equipmentHtml = `
      <h2>Equipos Utilizados</h2>
      <table class="data-table">
        <tr style="background:#e5e5e5;font-weight:bold;"><td>Categoría</td><td>Equipo</td><td style="text-align:center;">%</td></tr>
        ${rows}
      </table>`;
  }

  // Meteorología del intervalo: la prueba para explicar decisiones.
  let meteoHtml = '';
  const meteo = data.times.meteo;
  if (meteo && meteo.observaciones.length > 0) {
    const filas = meteo.observaciones
      .map((o) => {
        const h = new Date(o.hora).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
        return `<tr><td>${escapeHtml(h)}</td><td style="text-align:center;">${o.kt ?? '—'}</td>`
          + `<td style="text-align:center;">${o.racha ?? '—'}</td>`
          + `<td style="text-align:center;">${escapeHtml(o.alerta ? o.alerta.toUpperCase() : '—')}</td>`
          + `<td style="font-family:monospace;font-size:9px;">${escapeHtml(o.raw)}</td></tr>`;
      })
      .join('');
    const peor = meteo.maximo;
    const aviso = peor?.alerta
      ? `<p style="font-weight:bold;">Hubo alerta de viento durante la escala: ${escapeHtml(peor.alerta.toUpperCase())}`
        + `${peor.racha ? ` · rachas de ${peor.racha} kt` : ` · ${peor.kt} kt`}</p>`
      : '';
    meteoHtml = `
      <h2>Meteorología de la escala</h2>
      ${aviso}
      <table class="data-table">
        <tr style="background:#e5e5e5;font-weight:bold;"><td>Hora</td><td style="text-align:center;">Viento (kt)</td><td style="text-align:center;">Racha</td><td style="text-align:center;">Alerta</td><td>Parte oficial (METAR)</td></tr>
        ${filas}
      </table>
      ${meteo.taf ? `<p style="font-family:monospace;font-size:9px;">Previsión vigente (TAF): ${escapeHtml(meteo.taf)}</p>` : ''}`;
  }

  // Personal que trabajó en la escala
  let personalHtml = '';
  const personal = (data.times.personal ?? []).filter((p) => (p?.nombre ?? '').trim());
  if (personal.length > 0) {
    const filas = personal
      .map((p) => `<tr><td>${escapeHtml(p.nombre)}</td><td>${escapeHtml(p.funcion || "—")}</td><td style="text-align:center;">${escapeHtml(p.employeeId || "—")}</td></tr>`)
      .join('');
    personalHtml = `
      <h2>Personal</h2>
      <table class="data-table">
        <tr style="background:#e5e5e5;font-weight:bold;"><td>Nombre</td><td>Función</td><td style="text-align:center;">Nº empleado</td></tr>
        ${filas}
      </table>`;
  }

  // Códigos de carga eliminados de la exportación PDF a petición del usuario

  // Resolve signed URLs for images and inline as data URLs so they always render
  // in the exported/printed PDF (avoids CORS, expiry and load-timing issues).
  const toDataUrl = async (url: string | null): Promise<string | null> => {
    if (!url) return null;
    try {
      const res = await fetch(url);
      if (!res.ok) return url;
      const blob = await res.blob();
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
    } catch (e) {
      console.warn('Failed to inline image, falling back to signed URL:', e);
      return url;
    }
  };
  const resolveImages = async (values: string[]): Promise<string[]> => {
    if (!values.length) return [];
    const signed = await getSignedUrls(values);
    const data = await Promise.all(signed.map(toDataUrl));
    return data.filter((v): v is string => Boolean(v));
  };

  // Las imágenes no elegidas ni siquiera se descargan: en rampa eso es tiempo
  // y datos móviles, no sólo papel.
  const loadingSheetUrlsList = data.times.loadingSheetUrls?.length ? data.times.loadingSheetUrls : (data.times.loadingSheetUrl ? [data.times.loadingSheetUrl] : []);
  const loadingSheetSignedUrls = images.loadingSheets ? await resolveImages(loadingSheetUrlsList) : [];
  const fileUrls = data.times.fileUrls?.length ? data.times.fileUrls : (data.times.fileUrl ? [data.times.fileUrl] : []);
  const fileSignedUrls = images.files ? await resolveImages(fileUrls) : [];
  const obsPhotoSignedUrls = images.observationPhotos ? await resolveImages(data.times.observationPhotos ?? []) : [];


  /** Un apartado de imágenes, agrupadas de dos en dos por hoja. */
  const bloqueFotos = (titulo: string, urls: string[]): string => {
    const validas = urls.filter(Boolean);
    if (validas.length === 0) return '';
    const parejas: string[] = [];
    for (let i = 0; i < validas.length; i += 2) {
      const par = validas.slice(i, i + 2)
        .map((url, j) => `<img class="pdf-photo" src="${url}" alt="${titulo} ${i + j + 1}" />`)
        .join('');
      parejas.push(`<section class="pdf-section" data-pdf-section><div class="foto-par">${par}</div></section>`);
    }
    return `<section class="pdf-section" data-pdf-section><h2>${titulo}</h2></section>${parejas.join('')}`;
  };

  const acScannerHtml = (data.airline === 'AIR_CANADA' || data.airline === 'AIR_CANADA_CARGO')
    ? await buildAirCanadaScannerHtml(data.flightNumber, format(data.date, 'yyyy-MM-dd'))
    : '';


  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<title>Escala ${data.flightNumber} — ${format(data.date, 'dd/MM/yyyy', { locale: es })}</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { background: #fff; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #111; }
  #pdf-root { width: 760px; margin: 0 auto; padding: 16px; background: #fff; }
  h1 { font-size: 18px; margin-bottom: 4px; }
  h2 { font-size: 14px; margin: 0 0 6px; border-bottom: 2px solid #333; padding-bottom: 3px; }
  h3 { font-size: 12px; margin: 8px 0 4px; color: #444; }
  section.pdf-section { margin-bottom: 12px; }
  /* Título centrado con el logo a la derecha, en una rejilla de tres columnas
     con los laterales del mismo ancho: así el título queda centrado respecto a
     la HOJA y no respecto al hueco que deja el logo.
     El logo va EN EL FLUJO. Estuvo en posición absoluta y se salía por encima
     de los datos del vuelo: un logo ancho (Wizz Air) tapaba el modelo de
     avión, porque el texto pasaba por debajo sin saber que estaba ahí. */
  .header { margin-bottom: 10px; border-bottom: 3px solid #000; padding-bottom: 8px; }
  .header-top { display: grid; grid-template-columns: 120px 1fr 120px; align-items: center; column-gap: 8px; }
  .header h1 { text-align: center; }
  .header-right { justify-self: end; }
  /* Cualquier logo, sea cual sea su proporción, entra en 120x60 sin deformarse. */
  .header-right img { display: block; max-width: 120px; max-height: 60px; width: auto; height: auto; }
  /* Los datos van seguidos, uno al lado de otro, y saltan de línea al llenar
     el ancho. Antes iban en tres renglones fijos que dejaban huecos. */
  .meta { display: flex; flex-wrap: wrap; column-gap: 20px; row-gap: 3px;
          font-size: 11px; color: #555; margin-top: 6px; }
  .meta > span { white-space: nowrap; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 6px; }
  .data-table td { border: 1px solid #ccc; padding: 4px 8px; vertical-align: top; word-break: break-word; }
  .data-table td:first-child { font-weight: bold; width: 30%; background: #f5f5f5; }
  .ita-table td { background: #fff !important; font-weight: normal; width: auto !important; }
  .ita-table tr:first-child td { background: #e5e5e5 !important; font-weight: bold; }
  .data-table td.code { width: 50px; text-align: center; font-family: monospace; }
  /* Rejilla compacta: tres pares etiqueta+valor por fila en vez de uno, para
     no dejar dos tercios de la hoja en blanco. */
  .grid-table td { padding: 3px 6px; font-size: 10px; }
  .grid-table td.k { width: 21%; font-weight: bold; background: #f5f5f5; }
  .grid-table td.v { width: 12%; font-family: monospace; font-size: 11px; }
  .grid-table td.vacia { background: #fff; border-color: #eee; }
  .obs { white-space: pre-wrap; border: 1px solid #ccc; padding: 8px; min-height: 40px; background: #fafafa; }
  /* Dos por hoja: con 9 fotos se pasa de 9 hojas a 5 y siguen siendo
     perfectamente legibles para un daño o una incidencia. */
  .pdf-photo { display: block; width: 100%; max-height: 330px; object-fit: contain; border: 1px solid #ccc; border-radius: 4px; margin-bottom: 6px; }
  .foto-par { display: flex; flex-direction: column; gap: 6px; }
  .pdf-toolbar { position: sticky; top: 0; z-index: 9999; display: flex; gap: 8px; justify-content: flex-end; padding: 10px 12px; background: #1a1a2e; border-bottom: 2px solid #000; }
  .pdf-toolbar button { font-family: inherit; font-size: 14px; font-weight: 600; border: none; border-radius: 6px; padding: 10px 16px; cursor: pointer; color: #fff; display: inline-flex; align-items: center; gap: 6px; -webkit-tap-highlight-color: transparent; }
  .pdf-toolbar .btn-download { background: #2563eb; }
  .pdf-toolbar .btn-share { background: #16a34a; }
  @media print {
    body { padding: 0; }
    @page { margin: 12mm; }
    .pdf-toolbar { display: none !important; }
  }
</style>
${PDF_LIBS}
</head>
<body>
${PDF_TOOLBAR_Y_SCRIPT}
<div id="pdf-root">
  <section class="pdf-section" data-pdf-section>
  <div class="header">
    <div class="header-top">
      <div></div>
      <h1>Informe de escala</h1>
      ${data.times.airlineLogo ? `<div class="header-right"><img src="${data.times.airlineLogo}" alt="Logo aerolínea" onerror="this.style.display='none'" /></div>` : '<div></div>'}
    </div>
    <div class="meta">
      <span><b>🛬 Vuelo de llegada:</b> ${data.flightNumber || '—'}${data.times.originStation && data.times.homeStation ? ` (${data.times.originStation} → ${data.times.homeStation})` : ''}</span>
      <span><b>🛫 Vuelo de salida:</b> ${data.times.departureFlightNumber || '—'}${data.times.homeStation && data.times.destStation ? ` (${data.times.homeStation} → ${data.times.destStation})` : ''}</span>
      <span><b>Aerolínea:</b> ${airlineInfo?.name || data.airline}</span>
      <span><b>Modelo:</b> ${data.aircraftModel || '—'}</span>
      <span><b>Matrícula:</b> ${data.times.matricula || '—'}</span>
      <span><b>Fecha:</b> ${format(data.date, "dd 'de' MMMM yyyy", { locale: es })}</span>
      ${(data.tango || data.remoteLocation) ? `<span><b>Parking:</b> ${data.tango || data.remoteLocation}</span>` : ''}
      ${data.isRemote ? `<span><b>🟠 Remoto</b></span>` : ''}
      ${formatBaggageBelt(data.times.baggageBelt) ? `<span><b>🧳 Equipaje:</b> ${formatBaggageBelt(data.times.baggageBelt)}</span>` : ''}
    </div>
  </div>
  </section>

  ${(data.times.scheduledArrival || data.times.scheduledEta || data.times.scheduledStd || data.times.scheduledEtd) ? `
  <section class="pdf-section" data-pdf-section>
  <h2>Horarios Programados</h2>
  <table class="data-table grid-table">
    ${toCompactRows([
      data.times.scheduledArrival ? `<tr><td>STA Llegada</td><td>${data.times.scheduledArrival}</td></tr>` : '',
      data.times.scheduledEta ? `<tr><td>ETA Llegada</td><td>${data.times.scheduledEta}</td></tr>` : '',
      data.times.scheduledStd ? `<tr><td>STD Salida</td><td>${data.times.scheduledStd}</td></tr>` : '',
      data.times.scheduledEtd ? `<tr><td>ETD Salida</td><td>${data.times.scheduledEtd}</td></tr>` : '',
    ].join(''))}
  </table>
  </section>` : ''}

  ${data.times.ldmRaw ? `
  <section class="pdf-section" data-pdf-section>
  <h2>LDM</h2>
  <pre class="obs" style="font-family:monospace;font-size:10px;">${data.times.ldmRaw.replace(/[<>&]/g, c => ({ '<':'&lt;','>':'&gt;','&':'&amp;' }[c] as string))}</pre>
  </section>` : ''}

  ${(data.times.cpmRawLines && data.times.cpmRawLines.length > 0) ? `
  <section class="pdf-section" data-pdf-section>
  <h2>CPM</h2>
  <pre class="obs" style="font-family:monospace;font-size:10px;">${data.times.cpmRawLines.join('\n').replace(/[<>&]/g, c => ({ '<':'&lt;','>':'&gt;','&':'&amp;' }[c] as string))}</pre>
  </section>` : ''}

  <section class="pdf-section" data-pdf-section>
  <h2>Control de Horas</h2>
  <table class="data-table grid-table">
    ${toCompactRows(timesRows)}
  </table>
  </section>

  ${compartmentsHtml && data.airline !== 'AIR_CANADA' && data.airline !== 'AIR_CANADA_CARGO' ? `
  <section class="pdf-section" data-pdf-section>
    <h2>Carga de Salida — Compartimentos</h2>
  </section>
  ${compartmentsHtml.replace(/<h3>/g, '<section class="pdf-section" data-pdf-section><h3>').replace(/<\/table>/g, '</table></section>')}` : ''}

  ${acScannerHtml ? (() => {
    const wrapped = acScannerHtml
      .replace(/<h2>/g, '</section><section class="pdf-section" data-pdf-section><h2>')
      .replace(/<h3>/g, '</section><section class="pdf-section" data-pdf-section><h3>');
    return wrapped.replace(/^\s*<\/section>/, '') + '</section>';
  })() : ''}

  ${equipmentHtml ? `<section class="pdf-section" data-pdf-section>${equipmentHtml}</section>` : ''}
  ${personalHtml ? `<section class="pdf-section" data-pdf-section>${personalHtml}</section>` : ''}
  ${meteoHtml ? `<section class="pdf-section" data-pdf-section>${meteoHtml}</section>` : ''}

  ${data.observations ? `
  <section class="pdf-section" data-pdf-section>
  <h2>Observaciones</h2>
  <div class="obs">${data.observations}</div>
  </section>` : ''}

  ${bloqueFotos('Hoja de Carga', loadingSheetSignedUrls)}
  ${bloqueFotos('Adjuntar File', fileSignedUrls)}
  ${bloqueFotos('Fotos de Observaciones', obsPhotoSignedUrls)}
</div>
</body>
</html>`;


  entregarPdfHtml(
    html,
    `escala-${data.flightNumber}-${format(data.date, 'yyyyMMdd')}`,
    `Escala ${data.flightNumber}`,
  );
};
