import React, { useState } from 'react';
import { Stethoscope, Loader2, Check } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { toast } from '@/hooks/use-toast';
import { diarioComoTexto, resumirDiario, marcarDiarioEnviado } from '@/lib/diario';
import { cabeceraDelMovil } from '@/lib/cabeceraDelMovil';
import { cn } from '@/lib/utils';

/**
 * Enviar el diario al administrador de un solo toque.
 *
 * Nace de una conversación del 30/11/2026. Se le pidió al agente que generara
 * un informe justo cuando la app se le congelaba, y contestó lo evidente: con
 * el avión en puerta y el reloj corriendo, si para reportar un fallo tiene que
 * parar de trabajar, acabará apuntando las horas en papel.
 *
 * Así que esto no pide nada. Ni descripción, ni capturas, ni diálogo. Un
 * toque, y lo que la app lleva apuntado —errores, cortes de red, los
 * segundos exactos que estuvo congelada— se va al panel.
 *
 * Y NO hay que pulsarlo en el momento malo: el diario guarda una jornada
 * entera. Se manda al terminar el turno, con calma.
 */
export const EnviarDiario: React.FC<{ className?: string; onDone?: () => void }> = ({
  className,
  onDone,
}) => {
  const { user } = useAuth();
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);

  const enviar = async () => {
    if (!user || enviando) return;
    setEnviando(true);
    try {
      const r = resumirDiario();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase as any).from('issue_reports').insert({
        user_id: user.id,
        user_email: user.email ?? null,
        // Un resumen en la descripción para no tener que abrir el diario sólo
        // para saber si trae algo.
        /*
         * El resumen cuenta LO NUEVO, no el diario entero.
         *
         * El diario no se poda, así que contar el total hacía que la
         * congelación del 09/12 saliera en todos los envíos. El 16/12 dos
         * reportes distintos decían «1 congelación» y era la misma de una
         * semana antes: se perdió una tarde mirando un fallo que ya estaba
         * mirado. Lo viejo se sigue diciendo, pero aparte y con su nombre.
         */
        description: `Diario enviado desde la app · ${r.nuevas} anotaciones nuevas (${r.total} en total)`
          + (r.bloqueos ? ` · ${r.bloqueos} congelación(es) NUEVA(S)` : '')
          + (r.errores ? ` · ${r.errores} error(es) nuevo(s)` : '')
          + (r.bloqueosViejos ? ` · (${r.bloqueosViejos} congelación(es) ya enviada(s) antes)` : ''),
        diagnostico: `${cabeceraDelMovil()}\n\n${diarioComoTexto()}`,
        screenshot_urls: [],
      });
      if (error) throw error;

      marcarDiarioEnviado();
      setEnviado(true);
      toast({
        title: 'Diario enviado',
        description: 'Gracias. Con esto se puede ver qué pasó sin que tengas que contarlo.',
      });
      onDone?.();
    } catch (e) {
      console.error('No se pudo enviar el diario:', e);
      toast({
        title: 'No se pudo enviar',
        description: 'Sin cobertura no se puede. Inténtalo cuando tengas señal; no se pierde nada.',
        variant: 'destructive',
      });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <button
      type="button"
      onClick={enviar}
      disabled={enviando || !user}
      className={cn('flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left', className)}
      title="Manda al administrador lo que la app lleva apuntado: errores, cortes de red y congelaciones. No hace falta escribir nada."
    >
      {enviando
        ? <Loader2 className="h-5 w-5 shrink-0 animate-spin text-sidebar-primary" />
        : enviado
          ? <Check className="h-5 w-5 shrink-0 text-success" />
          : <Stethoscope className="h-5 w-5 shrink-0 text-sidebar-primary" />}
      <span className="min-w-0 flex-1">
        {enviado ? 'Diario enviado' : 'Enviar diario de fallos'}
        <span className="block text-xs opacity-70">
          Sin escribir nada. Puedes mandarlo al acabar el turno.
        </span>
      </span>
    </button>
  );
};
