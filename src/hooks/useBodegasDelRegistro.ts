/**
 * Lee del registro las bodegas de una escala y se queda escuchando.
 *
 * Fase 2 de PLAN_POR_BLOQUES.md. Sólo trabaja con el interruptor
 * `bodegas-del-registro` encendido: apagado no pide nada al servidor ni abre
 * canal, para que la fase apagada cueste exactamente cero.
 *
 * Trae las anotaciones del bloque `bodegas` de esta escala y se suscribe a las
 * que lleguen después. El canal lleva su propio nombre
 * (`bodegas-de-<escala>`), distinto del de `useAnotacionesEnVivo`: dos
 * suscripciones con el mismo nombre se pisan.
 *
 * Si la consulta falla NO se guarda nada: Supabase devuelve el error en vez de
 * lanzarlo, y dar por vacío lo que en realidad fue un fallo haría desaparecer
 * de la pantalla una bodega que sí está escrita. Vacío por fallo y vacío de
 * verdad se distinguen con `cargado`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { isBackendReachable } from '@/lib/backendReachability';
import { anotar } from '@/lib/diario';
import { useInterruptor } from '@/lib/interruptores';
import { vigentesDeBodega, type AnotacionDeBodega } from '@/lib/bodegasDelRegistro';

/** Techo de filas. Una escala cargada entera ronda las decenas, no los miles. */
export const TOPE_DE_FILAS = 2000;

export interface RegistroDeBodegas {
  /** Valor vigente de cada campo de bodegas, con su autor. */
  vigentes: Map<string, AnotacionDeBodega>;
  /** Cuántas anotaciones hay en total (una corrección son dos). */
  anotaciones: number;
  /** ¿Se llegó a leer del servidor? Falso mientras no haya una lectura buena. */
  cargado: boolean;
}

const VACÍO: RegistroDeBodegas = {
  vigentes: new Map(),
  anotaciones: 0,
  cargado: false,
};

interface FilaLeida {
  campo: string;
  valor: string;
  anotado_en: string;
  autor_id: string | null;
  autor_nombre: string | null;
  bloque?: string;
}

export function useBodegasDelRegistro(escalaId: string | undefined): RegistroDeBodegas {
  const encendido = useInterruptor('bodegas-del-registro');
  const [filas, setFilas] = useState<AnotacionDeBodega[]>([]);
  const [cargado, setCargado] = useState(false);
  // Para no llamar a setState sobre un componente ya desmontado cuando la
  // consulta vuelve tarde, que en rampa con mala cobertura es lo normal.
  const vivo = useRef(true);

  const apuntar = useCallback((nuevas: AnotacionDeBodega[]) => {
    if (!vivo.current) return;
    setFilas(nuevas);
    setCargado(true);
  }, []);

  useEffect(() => {
    vivo.current = true;
    if (!encendido || !escalaId) {
      setFilas([]);
      setCargado(false);
      return () => { vivo.current = false; };
    }

    const leer = async () => {
      if (!isBackendReachable()) return;
      try {
        const { data, error } = await supabase
          .from('anotaciones')
          .select('campo, valor, anotado_en, autor_id, autor_nombre')
          .eq('escala_id', escalaId)
          .eq('bloque', 'bodegas')
          .order('anotado_en', { ascending: true })
          .limit(TOPE_DE_FILAS);
        // Ojo: el error viene devuelto, no lanzado. Si se ignorara, un fallo de
        // red pasaría por «esta escala no tiene bodegas anotadas».
        if (error) {
          anotar('aviso', `no se pudo leer el registro de bodegas: ${error.message}`);
          return;
        }
        apuntar((data ?? []) as AnotacionDeBodega[]);
      } catch (e) {
        anotar('aviso', `no se pudo leer el registro de bodegas: ${String(e)}`);
      }
    };

    void leer();

    const canal = supabase
      .channel(`bodegas-de-${escalaId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'anotaciones',
          filter: `escala_id=eq.${escalaId}`,
        },
        (payload) => {
          const fila = (payload.new ?? {}) as FilaLeida;
          if (fila.bloque !== 'bodegas' || !fila.campo) return;
          if (!vivo.current) return;
          setFilas((antes) => [...antes, fila as AnotacionDeBodega]);
          setCargado(true);
        },
      )
      .subscribe();

    return () => {
      vivo.current = false;
      void supabase.removeChannel(canal);
    };
  }, [encendido, escalaId, apuntar]);

  return useMemo(() => {
    if (!encendido) return VACÍO;
    return { vigentes: vigentesDeBodega(filas), anotaciones: filas.length, cargado };
  }, [encendido, filas, cargado]);
}
