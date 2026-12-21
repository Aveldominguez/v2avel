/**
 * El tiempo real del registro por bloques, encendido pero sin pintar nada.
 *
 * Fase 1 de PLAN_POR_BLOQUES.md. Suscribirse es la mitad difícil —que el canal
 * aguante la jornada, los cortes de red, el móvil en segundo plano— y pintar es
 * la mitad fácil. Así que primero se enciende el canal y lo único que hace con
 * lo que llega es dejarlo en el diario: si el canal no aguanta, se verá en el
 * próximo informe en vez de descubrirlo con media pantalla ya montada encima.
 *
 * Sólo se cuentan las anotaciones de OTRA persona. Las propias ya están en
 * pantalla y llenarían el diario de ruido.
 *
 * En la fase 5 se abre la lectura a varias personas; hasta entonces, por RLS,
 * lo normal es que no llegue nada. Eso también es un dato: significa que el
 * canal está montado y callado, no roto.
 */
import { useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { anotar } from '@/lib/diario';
import { quienFirma } from '@/lib/autoria';

interface FilaAnotacion {
  autor_id?: string;
  autor_nombre?: string | null;
  campo?: string;
  bloque?: string;
}

/** Cómo contar en el diario una anotación que llega de otro móvil. */
export function comoContarla(fila: FilaAnotacion): string {
  const quien = fila.autor_nombre?.trim() || 'otra persona';
  const donde = fila.bloque ? ` en ${fila.bloque}` : '';
  return `llegó en vivo una anotación de ${quien}${donde}: ${fila.campo ?? 'sin campo'}`;
}

/** ¿Es de otro? Las propias no se cuentan. */
export const esDeOtro = (fila: FilaAnotacion, yo: string | undefined): boolean =>
  !!fila.autor_id && fila.autor_id !== yo;

export function useAnotacionesEnVivo(escalaId: string | undefined): void {
  useEffect(() => {
    if (!escalaId) return;

    const canal = supabase
      .channel(`anotaciones-${escalaId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'anotaciones',
          filter: `escala_id=eq.${escalaId}`,
        },
        (payload) => {
          const fila = (payload.new ?? {}) as FilaAnotacion;
          if (!esDeOtro(fila, quienFirma())) return;
          anotar('aviso', comoContarla(fila));
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(canal);
    };
  }, [escalaId]);
}
