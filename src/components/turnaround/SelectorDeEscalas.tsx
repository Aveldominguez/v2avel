import React from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { ListChecks, Search, ChevronUp, Loader2, WifiOff, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  escalasDelDia, ordenarParaElegir, filtrarEscalas, type EscalaDelDia,
} from '@/utils/escalasDelDia';
import { cargarVuelosDelDia, copiaGuardada, limpiarCopiasViejas } from '@/lib/vuelosDelDia';
import { localTurnaroundStore } from '@/lib/turnaroundLocalStore';
import { useAuth } from '@/hooks/useAuth';

/**
 * Elegir la escala de un listado en vez de escribir el número de vuelo.
 *
 * El operario empieza la escala con el avión ya en puerta y el número de vuelo
 * lo tiene que teclear de memoria o leerlo del móvil en otra pantalla. Los
 * vuelos del día ya están en la app —es de donde sale el relleno automático—,
 * así que lo único que faltaba era enseñarlos.
 *
 * SE ABRE HACIA ABAJO, NO EN UNA VENTANA. A propósito: una ventana modal apaga
 * el resto de la página mientras está abierta (`pointer-events: none`, `inert`)
 * y si desaparece sin cerrarse del todo, la pantalla se queda visible y muerta.
 * Eso es exactamente el fallo que se está persiguiendo estos días, y esta es la
 * pantalla por la que pasa TODA escala. Un panel que crece debajo del botón no
 * apaga nada: si algo falla, lo peor que pasa es que se vea raro.
 */

interface Props {
  /** El día de la escala que se está creando. */
  date: Date;
  /**
   * Vuelos de los que el operario ya tiene escala abierta, para marcarlos. Si
   * no se pasan, se sacan de la copia local, que es donde están todas las
   * escalas del día tanto si subieron como si no.
   */
  vuelosConEscala?: string[];
  /** Qué hacer con la escala elegida. */
  onElegir: (escala: EscalaDelDia) => void;
  disabled?: boolean;
}

const isoDe = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const SelectorDeEscalas: React.FC<Props> = ({
  date, vuelosConEscala, onElegir, disabled,
}) => {
  const { user } = useAuth();
  const [abierto, setAbierto] = React.useState(false);
  const [cargando, setCargando] = React.useState(false);
  const [filas, setFilas] = React.useState<Awaited<ReturnType<typeof cargarVuelosDelDia>> | null>(null);
  const [busqueda, setBusqueda] = React.useState('');
  const dateISO = isoDe(date);

  /*
   * Las escalas que el operario ya tiene de ese día. Se miran en la copia
   * local y no en el servidor a propósito: ahí están también las que todavía
   * no han subido, que son justo las del día con mala cobertura — el día en
   * que más fácil es abrir dos veces el mismo vuelo.
   */
  const yaAbiertas = React.useMemo(() => {
    if (vuelosConEscala) return vuelosConEscala;
    if (!user) return [];
    return localTurnaroundStore.list(user.id)
      .filter((t) => t.date === dateISO)
      .map((t) => t.flightNumber)
      .filter(Boolean);
  }, [vuelosConEscala, user, dateISO]);

  const traer = React.useCallback(async () => {
    setCargando(true);
    try {
      const r = await cargarVuelosDelDia(dateISO);
      setFilas(r);
      limpiarCopiasViejas(dateISO);
    } finally {
      setCargando(false);
    }
  }, [dateISO]);

  /*
   * La lista se prepara al abrir el formulario, no al pulsar el botón.
   *
   * Antes se bajaba en el primer toque, con este argumento: si el operario se
   * sabe el número de vuelo y lo escribe, no hay por qué gastarle datos. El
   * argumento era malo. La lista del día son 113 filas y 37 KB, una vez al
   * día; y el coste de bajarla tarde se lo come entero el operario, parado
   * delante del botón mirando una ruleta, que es exactamente lo que pasó el
   * 18/12. La escala nueva es el sitio donde esta lista sirve: se trae antes
   * de que la pida.
   *
   * Y lo primero de todo se enseña la copia del móvil, si la hay. Así el
   * botón tiene su número y su listado desde el primer momento, y la bajada
   * sólo lo refresca por detrás.
   */
  React.useEffect(() => {
    const copia = copiaGuardada(dateISO);
    if (copia) setFilas(copia);
    void traer();
    // Al cambiar el día se vuelve a empezar.
    setBusqueda('');
  }, [dateISO, traer]);

  /** Cuántas escalas hay en total, para el contador del botón. */
  const cuantas = React.useMemo(
    () => (filas ? escalasDelDia(filas.filas, dateISO).length : 0),
    [filas, dateISO],
  );

  const lista = React.useMemo(() => {
    if (!filas) return [];
    const todas = ordenarParaElegir(
      escalasDelDia(filas.filas, dateISO, yaAbiertas),
      new Date(),
    );
    return filtrarEscalas(todas, busqueda);
  }, [filas, dateISO, yaAbiertas, busqueda]);

  const elegir = (e: EscalaDelDia) => {
    onElegir(e);
    setAbierto(false);
    setBusqueda('');
  };

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        onClick={() => setAbierto((v) => !v)}
        className="w-full justify-between gap-2 input-operational overflow-hidden"
      >
        <span className="flex items-center gap-2 min-w-0">
          <ListChecks className="h-4 w-4 shrink-0 text-primary" />
          <span className="truncate">Elegir del listado</span>
        </span>
        {/* El contador no puede empujar al texto fuera del botón en un móvil. */}
        {abierto
          ? <ChevronUp className="h-4 w-4 shrink-0 opacity-60" />
          : <span className="shrink-0 whitespace-nowrap text-xs text-muted-foreground">
              {filas ? `${cuantas} vuelos` : 'ver'}
            </span>}
      </Button>

      {abierto && (
        <div className="rounded-lg border border-border bg-card/60 p-2 space-y-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Vuelo, matrícula, puesto u origen"
              className="pl-8 input-operational"
            />
          </div>

          {/*
            * La ruleta sólo cuando no hay NADA que enseñar. Si está la copia
            * del móvil se enseña y se refresca por detrás: esperar a la red
            * teniendo la lista delante es el fallo que se vino a arreglar.
            */}
          {cargando && !filas && (
            <div className="flex items-center gap-2 py-6 justify-center text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Buscando los vuelos del día…
            </div>
          )}

          {cargando && filas && (
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" />
              Actualizando la lista…
            </p>
          )}

          {!cargando && filas?.deLaCopia && (
            <p className="flex items-center gap-1.5 text-[11px] text-amber-600 dark:text-amber-400">
              <WifiOff className="h-3 w-3" />
              Sin conexión: lista guardada en el móvil
              {filas.bajadaEl && ` (${new Date(filas.bajadaEl).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })})`}
            </p>
          )}

          {!cargando && filas && lista.length === 0 && (
            <div className="py-6 text-center space-y-2">
              <p className="text-sm text-muted-foreground">
                {busqueda.trim()
                  ? 'Ningún vuelo con eso'
                  : 'No hay vuelos de este día en el móvil'}
              </p>
              {!busqueda.trim() && (
                <Button type="button" variant="ghost" size="sm" onClick={() => void traer()} className="gap-1.5">
                  <RefreshCw className="h-3.5 w-3.5" />
                  Volver a intentarlo
                </Button>
              )}
            </div>
          )}

          {lista.length > 0 && (
            <ul className="max-h-[50vh] overflow-y-auto overscroll-contain divide-y divide-border/60">
              {lista.map((e, i) => (
                <li key={`${e.vuelo}-${e.horaTexto}-${i}`}>
                  <button
                    type="button"
                    onClick={() => elegir(e)}
                    className={cn(
                      'w-full text-left px-2 py-2.5 flex items-center gap-3 rounded-md',
                      'active:bg-primary/15 hover:bg-primary/10 transition-colors',
                      e.cancelado && 'opacity-50',
                    )}
                  >
                    {/*
                      * La hora grande es la que ARION estima: es a la que el
                      * avión va a estar en puerta de verdad. La de pizarra sólo
                      * aparece cuando se aparta un cuarto de hora o más — ver
                      * DESVIO_VISIBLE_MIN; marcarlas todas no decía nada.
                      */}
                    <span className="flex flex-col items-center w-14 shrink-0">
                      <span className="font-mono text-base font-semibold tabular-nums">
                        {e.horaTexto}
                      </span>
                      {e.horaProgramada && (
                        <span className="text-[9px] text-muted-foreground tabular-nums">
                          prog. {e.horaProgramada}
                        </span>
                      )}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-semibold">{e.vuelo}</span>
                        {e.origen && <span className="text-xs text-muted-foreground">desde {e.origen}</span>}
                        {e.cancelado && (
                          <span className="text-[10px] font-semibold uppercase text-destructive bg-destructive/10 px-1.5 rounded">cancelado</span>
                        )}
                        {e.yaTieneEscala && (
                          <span className="text-[10px] font-semibold uppercase text-primary bg-primary/10 px-1.5 rounded">ya la tienes</span>
                        )}
                        {e.aterrizado && !e.cancelado && (
                          <span className="text-[10px] uppercase text-muted-foreground">en tierra</span>
                        )}
                      </span>
                      {/*
                        * Sin recortar: en un móvil de 375 px esta línea se
                        * cortaba y se perdía el puesto o la matrícula, que es
                        * justo con lo que el operario comprueba que el avión
                        * de la lista es el que tiene delante.
                        */}
                      <span className="block text-xs text-muted-foreground leading-tight">
                        {[e.avion, e.matricula, e.parking && `puesto ${e.parking}`, e.vueloSalida && `sale ${e.vueloSalida}`]
                          .filter(Boolean).join(' · ') || '—'}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
