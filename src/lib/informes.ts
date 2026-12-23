/**
 * Los informes, todos en el mismo sitio.
 *
 * Un informe puede ir ligado a una escala o no. Los hay sobre un hecho
 * aislado o sobre la actuación de alguien, sin escala ninguna. Antes vivían
 * en dos sitios y ninguno servía para consultar: el de la escala, dentro de
 * su JSONB, donde no se puede ni listar ni buscar; y `standalone_reports`,
 * que se creó en octubre y nunca llegó a usarse.
 *
 * Todo el trato con la tabla pasa por aquí. Los `as any` que hacen falta
 * mientras los tipos generados de Supabase no conozcan `informes` viven en
 * este fichero y en ninguno más: esparcirlos por los componentes es cómo se
 * pierde el tipado de una tabla entera sin enterarse.
 */
import { supabase } from '@/integrations/supabase/client';

export type OrigenInforme = 'escala' | 'suelto';

/** Una casilla de la cabecera del informe, tal cual se imprimió. */
export interface CasillaInforme { etiqueta: string; valor: string }
export type CasillasInforme = [CasillaInforme, CasillaInforme, CasillaInforme];

export interface Informe {
  id: string;
  autorId: string;
  /** Copiado al escribirlo: el informe entregado no cambia si cambia el perfil. */
  autorNombre: string;
  /** Día de los hechos, no el de hoy. `YYYY-MM-DD`. */
  fecha: string;
  descripcion: string;
  escalaId: string | null;
  vuelo: string | null;
  lugar: string | null;
  /** De quién trata, cuando trata de alguien. */
  sobreQuien: string | null;
  origen: OrigenInforme;
  /**
   * Las tres casillas tal cual se imprimieron. Se guardan y no se
   * reconstruyen: el informe se reimprime igual que se entregó, no parecido.
   * `null` en los 11 que venían de dentro de la escala y se rearmaron.
   */
  casillas: CasillasInforme | null;
  creadoEn: string;
}

export interface InformeNuevo {
  autorId: string;
  autorNombre: string;
  fecha: string;
  descripcion: string;
  escalaId?: string | null;
  vuelo?: string | null;
  lugar?: string | null;
  sobreQuien?: string | null;
  origen: OrigenInforme;
  casillas?: CasillasInforme | null;
}

export interface FiltrosDeInformes {
  /** Busca en la descripción, el vuelo, la persona, el lugar y el autor. */
  texto?: string;
  desde?: string;
  hasta?: string;
  autorId?: string;
  origen?: OrigenInforme;
  escalaId?: string;
}

/**
 * Qué pasó al pedir los informes.
 *
 * `error` y una lista vacía NO son lo mismo, y por eso van separados: si la
 * consulta falla, Supabase devuelve `{ data: null, error }` sin lanzar nada,
 * y una pantalla que sólo mire `data` enseña «no hay informes» cuando lo que
 * pasa es que no se han podido leer. Es el fallo que ya nos costó un disgusto
 * en otro sitio.
 */
export interface Resultado<T> {
  datos: T;
  error: string | null;
}

const TABLA = 'informes';

/* eslint-disable @typescript-eslint/no-explicit-any */
const tabla = () => (supabase as any).from(TABLA);

interface FilaInforme {
  id: string;
  autor_id: string;
  autor_nombre: string;
  fecha: string;
  descripcion: string;
  escala_id: string | null;
  vuelo: string | null;
  lugar: string | null;
  sobre_quien: string | null;
  origen: OrigenInforme;
  casillas: CasillasInforme | null;
  creado_en: string;
}

const deFila = (f: FilaInforme): Informe => ({
  id: f.id,
  autorId: f.autor_id,
  autorNombre: f.autor_nombre,
  fecha: f.fecha,
  descripcion: f.descripcion,
  escalaId: f.escala_id,
  vuelo: f.vuelo,
  lugar: f.lugar,
  sobreQuien: f.sobre_quien,
  origen: f.origen,
  casillas: Array.isArray(f.casillas) && f.casillas.length === 3 ? f.casillas : null,
  creadoEn: f.creado_en,
});

/**
 * Deja el texto en algo que `or(...)` de PostgREST sepa leer.
 *
 * La búsqueda se monta como `campo.ilike.%texto%,otro.ilike.%texto%`, y ahí
 * la coma separa condiciones. Un texto con una coma, un paréntesis o unas
 * comillas parte la consulta en trozos y devuelve un error raro o, peor,
 * resultados que no son. Buscar «llegó tarde, sin avisar» es de lo más
 * normal, así que esos caracteres se cambian por un comodín.
 */
export const limpiarBusqueda = (texto: string): string =>
  texto.trim().replace(/[,()"'\\%]/g, '_');

export async function listarInformes(
  filtros: FiltrosDeInformes = {},
): Promise<Resultado<Informe[]>> {
  try {
    let q = tabla().select('*').order('fecha', { ascending: false }).order('creado_en', { ascending: false });

    if (filtros.desde) q = q.gte('fecha', filtros.desde);
    if (filtros.hasta) q = q.lte('fecha', filtros.hasta);
    if (filtros.autorId) q = q.eq('autor_id', filtros.autorId);
    if (filtros.origen) q = q.eq('origen', filtros.origen);
    if (filtros.escalaId) q = q.eq('escala_id', filtros.escalaId);

    const texto = limpiarBusqueda(filtros.texto ?? '');
    if (texto) {
      const patron = `%${texto}%`;
      q = q.or(
        [
          `descripcion.ilike.${patron}`,
          `vuelo.ilike.${patron}`,
          `sobre_quien.ilike.${patron}`,
          `lugar.ilike.${patron}`,
          `autor_nombre.ilike.${patron}`,
        ].join(','),
      );
    }

    const { data, error } = await q;
    if (error) return { datos: [], error: error.message ?? 'no se pudieron leer los informes' };
    return { datos: (data ?? []).map(deFila), error: null };
  } catch (e) {
    return { datos: [], error: e instanceof Error ? e.message : 'fallo al leer los informes' };
  }
}

export async function guardarInforme(nuevo: InformeNuevo): Promise<Resultado<string | null>> {
  if (!nuevo.autorId) return { datos: null, error: 'no hay sesión' };
  if (!nuevo.descripcion.trim()) return { datos: null, error: 'el informe está vacío' };
  try {
    const { data, error } = await tabla()
      .insert({
        autor_id: nuevo.autorId,
        autor_nombre: nuevo.autorNombre.trim(),
        fecha: nuevo.fecha,
        descripcion: nuevo.descripcion,
        escala_id: nuevo.escalaId ?? null,
        vuelo: nuevo.vuelo ?? null,
        lugar: nuevo.lugar ?? null,
        sobre_quien: nuevo.sobreQuien?.trim() || null,
        origen: nuevo.origen,
        casillas: nuevo.casillas ?? null,
      })
      .select('id')
      .maybeSingle();
    if (error) return { datos: null, error: error.message ?? 'no se pudo guardar el informe' };
    return { datos: data?.id ?? null, error: null };
  } catch (e) {
    return { datos: null, error: e instanceof Error ? e.message : 'fallo al guardar el informe' };
  }
}

/**
 * El informe de una escala se guarda una vez y luego se corrige.
 *
 * La escala guarda su informe en cada autoguardado, así que esto no puede
 * insertar una fila cada vez: habría un informe por pulsación. Se busca el de
 * esa escala y se actualiza; si no lo hay, se crea.
 */
export async function guardarInformeDeEscala(
  nuevo: InformeNuevo & { escalaId: string },
): Promise<Resultado<string | null>> {
  if (!nuevo.escalaId) return { datos: null, error: 'sin escala' };
  if (!nuevo.descripcion.trim()) return { datos: null, error: 'el informe está vacío' };
  try {
    const { data: existente, error: fallo } = await tabla()
      .select('id')
      .eq('escala_id', nuevo.escalaId)
      .eq('origen', 'escala')
      .maybeSingle();
    /*
     * Si la lectura falla no se inserta: insertar «por si acaso» es cómo se
     * acaba con dos informes de la misma escala y sin saber cuál vale.
     */
    if (fallo) return { datos: null, error: fallo.message ?? 'no se pudo comprobar si ya había informe' };

    if (existente?.id) {
      const { error } = await tabla()
        .update({
          autor_nombre: nuevo.autorNombre.trim(),
          fecha: nuevo.fecha,
          descripcion: nuevo.descripcion,
          vuelo: nuevo.vuelo ?? null,
          sobre_quien: nuevo.sobreQuien?.trim() || null,
          casillas: nuevo.casillas ?? null,
        })
        .eq('id', existente.id);
      if (error) return { datos: null, error: error.message ?? 'no se pudo corregir el informe' };
      return { datos: existente.id, error: null };
    }
    return guardarInforme({ ...nuevo, origen: 'escala' });
  } catch (e) {
    return { datos: null, error: e instanceof Error ? e.message : 'fallo al guardar el informe' };
  }
}

/** Corregir uno propio. Lo que no se pasa se queda como está. */
export async function actualizarInforme(
  id: string,
  cambios: Partial<Pick<InformeNuevo, 'autorNombre' | 'fecha' | 'descripcion' | 'lugar' | 'sobreQuien' | 'casillas'>>,
): Promise<Resultado<boolean>> {
  try {
    const fila: Record<string, unknown> = {};
    if (cambios.autorNombre !== undefined) fila.autor_nombre = cambios.autorNombre.trim();
    if (cambios.fecha !== undefined) fila.fecha = cambios.fecha;
    if (cambios.descripcion !== undefined) fila.descripcion = cambios.descripcion;
    if (cambios.lugar !== undefined) fila.lugar = cambios.lugar?.trim() || null;
    if (cambios.sobreQuien !== undefined) fila.sobre_quien = cambios.sobreQuien?.trim() || null;
    if (cambios.casillas !== undefined) fila.casillas = cambios.casillas;
    if (Object.keys(fila).length === 0) return { datos: true, error: null };

    const { error } = await tabla().update(fila).eq('id', id);
    if (error) return { datos: false, error: error.message ?? 'no se pudo guardar el cambio' };
    return { datos: true, error: null };
  } catch (e) {
    return { datos: false, error: e instanceof Error ? e.message : 'fallo al guardar el cambio' };
  }
}

/** Borrar sólo lo pueden los administradores; lo impone la base de datos. */
export async function borrarInforme(id: string): Promise<Resultado<boolean>> {
  try {
    const { error } = await tabla().delete().eq('id', id);
    if (error) return { datos: false, error: error.message ?? 'no se pudo borrar' };
    return { datos: true, error: null };
  } catch (e) {
    return { datos: false, error: e instanceof Error ? e.message : 'fallo al borrar' };
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */
