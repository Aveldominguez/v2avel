import { useEffect, useRef, useState } from 'react'
import { useAirportWeather, degToCompass } from '@/hooks/useAirportWeather'
import { WindForecastFlag } from '@/components/WindForecastFlag'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  RefreshCw, Thermometer, Wind, Eye, Gauge, Cloud,
  AlertTriangle, Ban, AlertOctagon, ChevronDown, ChevronUp, Loader2,
} from 'lucide-react'
import { cn } from '@/lib/utils'

const ALERT_CONFIG = {
  PRECAUCION: {
    label: 'PRECAUCIÓN — Vientos fuertes (25–39 kt)',
    short: 'PRECAUCIÓN',
    detail: 'Reducir operaciones no esenciales. Asegurar todo el GSE. Incrementar vigilancia en plataforma. Evitar movimientos innecesarios alrededor del avión.',
    bar: 'bg-yellow-500',
    border: 'border-yellow-500',
    bg: 'bg-yellow-500/10',
    text: 'text-yellow-700 dark:text-yellow-400',
    // Colapsado: fondo sólido del nivel + texto de contraste
    solid: 'bg-yellow-500 text-black',
    solidIcon: 'text-black',
    icon: AlertTriangle,
  },
  RESTRICCION: {
    label: 'RESTRICCIÓN OPERATIVA — Vientos muy fuertes (40–59 kt)',
    short: 'RESTRICCIÓN',
    detail: 'Suspender actividades en rampa no seguras. Mantener despejada el área del avión. Reforzar anclajes GSE. Priorizar protección del personal.',
    bar: 'bg-orange-500',
    border: 'border-orange-500',
    bg: 'bg-orange-500/10',
    text: 'text-orange-700 dark:text-orange-400',
    solid: 'bg-orange-500 text-black',
    solidIcon: 'text-black',
    icon: Ban,
  },
  SUSPENSION: {
    label: 'SUSPENSIÓN TOTAL — Detener toda actividad (≥ 60 kt)',
    short: 'SUSPENSIÓN',
    detail: 'Detener INMEDIATAMENTE toda actividad en plataforma. Personal a refugio seguro. Sin movimiento de aeronave ni GSE hasta mejora de condiciones.',
    bar: 'bg-red-600',
    border: 'border-red-600',
    bg: 'bg-red-600/10',
    text: 'text-red-700 dark:text-red-400',
    solid: 'bg-red-600 text-white',
    solidIcon: 'text-white',
    icon: AlertOctagon,
  },
} as const

interface WeatherWidgetProps {
  compact?: boolean
}

export function WeatherWidget({ compact = false }: WeatherWidgetProps) {
  const { weather, loading, error, refresh, windAlert } = useAirportWeather()
  const [showRaw, setShowRaw] = useState(false)
  // Colapsado por defecto: la lista de escalas es lo prioritario en pantalla.
  // Con alerta activa, la línea colapsada toma el color del nivel de alerta,
  // así se identifica de un vistazo sin desplegar.
  const [expanded, setExpanded] = useState(false)
  const isOpen = expanded

  // El bloque de meteorología va fijo al fondo y su altura cambia (aparece la
  // franja TAF, se despliega el METAR…). Se publica su alto real en una
  // variable CSS para que el contenido reserve exactamente ese hueco y no le
  // tape nada — antes era un padding fijo y la franja TAF pisaba el botón
  // "Ver más escalas".
  const dockRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!compact) return
    const el = dockRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const publish = () => {
      const h = Math.ceil(el.getBoundingClientRect().height)
      if (h > 0) {
        document.documentElement.style.setProperty('--aero-weather-dock-h', `${h}px`)
      } else {
        // En los temas que ocultan este bloque (display:none) mide 0: se quita
        // la variable para que valga el hueco por defecto y no se quede el
        // contenido pegado al borde inferior.
        document.documentElement.style.removeProperty('--aero-weather-dock-h')
      }
    }
    publish()
    const ro = new ResizeObserver(publish)
    ro.observe(el)
    return () => {
      ro.disconnect()
      document.documentElement.style.removeProperty('--aero-weather-dock-h')
    }
  }, [compact])

  /*
   * El teclado del móvil no puede lanzar el dock a mitad de pantalla.
   *
   * Va anclado abajo con `fixed bottom-0`. Al abrirse el teclado, Android
   * encoge la parte VISIBLE de la pantalla pero no la página, así que «abajo»
   * sigue estando donde estaba: debajo del teclado o, peor, flotando en mitad
   * de lo que el agente está rellenando. Y como sus tarjetas sí reciben el
   * dedo, se comían los toques de esa franja. Pasó en jornada real.
   *
   * Mientras el teclado está abierto el dock se esconde. No se pierde nada:
   * quien está escribiendo una hora no está mirando el METAR, y en cuanto
   * cierra el teclado vuelve a su sitio.
   */
  const [tecladoAbierto, setTecladoAbierto] = useState(false)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const mirar = () => {
      // Más de 150 px de diferencia entre lo visible y la ventana sólo lo
      // produce el teclado; las barras del navegador no llegan a tanto.
      // Cero o menos no es un teclado: es iOS con la medida estropeada al
      // desbloquear, y el dock se quedaría escondido (ver ventanaRota.ts).
      setTecladoAbierto(vv.height > 0 && window.innerHeight - vv.height > 150)
    }
    mirar()
    vv.addEventListener('resize', mirar)
    vv.addEventListener('scroll', mirar)
    return () => {
      vv.removeEventListener('resize', mirar)
      vv.removeEventListener('scroll', mirar)
    }
  }, [])

  useEffect(() => { refresh() }, [refresh])

  const alert = windAlert ? ALERT_CONFIG[windAlert] : null
  const AlertIcon = alert?.icon
  const maxWind = weather ? Math.max(weather.windSpeed, weather.windGusts ?? 0) : 0
  const barPct = Math.min(100, (maxWind / 70) * 100)

  if (compact) {
    const direction = weather?.windVariable
      ? 'VRB'
      : weather?.windDir !== null && weather?.windDir !== undefined
        ? `${String(weather.windDir).padStart(3, '0')}°`
        : '—'
    const effectiveWind = weather ? Math.max(weather.windSpeed, weather.windGusts ?? 0) : 0
    const compactTone = windAlert === 'SUSPENSION'
      ? 'aero-weather-suspension'
      : windAlert === 'RESTRICCION'
        ? 'aero-weather-restriccion'
        : windAlert === 'PRECAUCION'
          ? 'aero-weather-precaucion'
          : 'aero-weather-normal'
    const compactAlertLabel = windAlert === 'SUSPENSION'
      ? 'SUSPENSIÓN'
      : windAlert === 'RESTRICCION'
        ? 'RESTRICCIÓN'
        : windAlert === 'PRECAUCION'
          ? 'PRECAUCIÓN'
          : 'NORMAL'
    const windText = weather
      ? `${weather.windSpeed}${weather.windGusts ? `G${weather.windGusts}` : ''} kt`
      : `${effectiveWind} kt`
    const detailParts = weather
      ? [
          `${direction} · ${windText}`,
          weather.temp !== null ? `${weather.temp}°C` : null,
          weather.qnh !== null ? `Q${weather.qnh}` : null,
        ].filter(Boolean).join(' · ')
      : `${direction} · ${effectiveWind} kt`

    return (
      <div
        ref={dockRef}
        className={`aero-weather-dock fixed inset-x-0 bottom-0 z-40 px-2 pb-[max(0.35rem,env(safe-area-inset-bottom))]${tecladoAbierto ? ' hidden' : ''}`}
      >
        {showRaw && weather && (
          <div className="aero-weather-details mx-auto mb-2 max-w-2xl rounded-xl border border-border bg-popover p-3 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-bold">{alert?.label ?? 'Condiciones normales'}</p>
                <p className="mt-1 text-xs text-popover-foreground/80">
                  {alert?.detail ?? 'Sin restricciones operativas por viento.'}
                </p>
              </div>
              <button className="text-xs text-muted-foreground" onClick={() => setShowRaw(false)}>Cerrar</button>
            </div>
            <pre className="mt-2 border-t border-border pt-2 text-[10px] font-mono whitespace-pre-wrap">
              {weather.rawMetar}
            </pre>
          </div>
        )}
        {/* TAF y METAR van pegados como un único bloque de meteorología: son
            dos avisos del mismo sitio y por separado parecían cosas distintas. */}
        <div className="aero-weather-stack mx-auto w-full max-w-2xl overflow-hidden rounded-xl shadow-sm">
          <WindForecastFlag variant="banner" />
        </div>
        <div
          className={cn(
            'aero-weather-compact mx-auto flex min-h-12 w-full max-w-2xl items-center gap-2 rounded-xl border px-3 py-2 text-left transition active:scale-[0.99]',
            compactTone
          )}
        >
          <button
            type="button"
            onClick={() => setShowRaw(v => !v)}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
            aria-expanded={showRaw}
          >
            {AlertIcon ? <AlertIcon className="h-4 w-4 shrink-0" /> : <Wind className="h-4 w-4 shrink-0" />}
            <span className="min-w-0 flex-1">
              <span className="block text-[10px] font-bold tracking-wide">
                METAR · LEMD · {compactAlertLabel}
              </span>
              <span className="block truncate font-mono text-xs">
                {loading ? 'Actualizando…' : error ? 'METAR no disponible' : detailParts}
              </span>
            </span>
            {showRaw ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronUp className="h-4 w-4 shrink-0" />}
          </button>
          <button
            type="button"
            className="aero-weather-refresh flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
            onClick={refresh}
            aria-label="Actualizar METAR"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {/* La previsión del día va arriba del todo y a todo el ancho: es lo
          primero que conviene ver al abrir la app. */}
      <WindForecastFlag variant="banner" />

      {alert && weather && AlertIcon && isOpen && (
        <div className={cn('rounded-lg border-2 p-3', alert.border, alert.bg)}>
          <div className="flex items-start gap-2">
            <AlertIcon className={cn('h-5 w-5 shrink-0 mt-0.5', alert.text)} />
            <div className="flex-1 min-w-0">
              <p className={cn('font-bold text-sm', alert.text)}>{alert.label}</p>
              <p className="text-xs text-foreground/80 mt-1">{alert.detail}</p>
            </div>
          </div>
          <div className="mt-3">
            <div className="flex justify-between text-[10px] text-muted-foreground font-mono mb-1">
              <span>0 kt</span><span>25</span><span>40</span><span>60 kt</span>
            </div>
            <div className="relative h-2 rounded-full bg-muted overflow-hidden">
              <div className={cn('h-full transition-all', alert.bar)} style={{ width: `${barPct}%` }} />
            </div>
          </div>
        </div>
      )}

      <Card className={cn(
        'border-0 shadow-none rounded-none transition-colors',
        !isOpen && alert ? alert.solid : 'bg-card'
      )}>
        <CardContent className="p-4">
          <div className="flex items-center justify-between">
            <button
              className="flex items-center gap-2 flex-1 min-w-0 text-left"
              onClick={() => setExpanded(v => !v)}
              aria-expanded={isOpen}
            >
              {!isOpen && alert && AlertIcon && (
                <AlertIcon className={cn('h-4 w-4 shrink-0', alert.solidIcon)} />
              )}
              <span className="font-bold text-sm shrink-0">METAR · LEMD</span>
              {weather && !isOpen && (
                <span className={cn(
                  'text-xs font-mono truncate',
                  alert ? 'font-bold' : 'text-muted-foreground'
                )}>
                  {alert ? `${alert.short} · ` : ''}
                  {weather.windDir !== null ? `${String(weather.windDir).padStart(3, '0')}°` : 'VRB'} {Math.max(weather.windSpeed, weather.windGusts ?? 0)} kt
                  {!alert && weather.temp !== null ? ` · ${weather.temp}°C` : ''}
                  {!alert && weather.qnh !== null ? ` · ${weather.qnh} hPa` : ''}
                </span>
              )}
              {isOpen
                ? <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" />
                : <ChevronDown className={cn('h-4 w-4 shrink-0', alert ? alert.solidIcon : 'text-muted-foreground')} />}
            </button>
            <Button
              variant="ghost"
              size="icon"
              className={cn('h-8 w-8 shrink-0', !isOpen && alert && cn(alert.solidIcon, 'hover:bg-black/10'))}
              onClick={refresh}
              disabled={loading}
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            </Button>
          </div>

          {error && <p className="text-sm text-destructive mt-2">{error}</p>}

          {!weather && !error && !loading && (
            <p className="text-sm text-muted-foreground mt-2">Pulsa ↻ para cargar el METAR</p>
          )}

          {weather && isOpen && (
            <>
              {weather.obsTime && (
                <p className="text-xs text-muted-foreground font-mono mt-1 mb-3">
                  ULTIMA ACTUALIZACION {weather.obsTime.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} UTC
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex items-start gap-2 col-span-full sm:col-span-2 p-2 rounded-md bg-secondary/40">
                  <Wind className="h-5 w-5 shrink-0 mt-0.5 text-primary" />
                  <div className="flex-1">
                    <span className="font-bold">
                      {weather.windVariable
                        ? `VRB ${weather.windSpeed} kt = (${Math.round(weather.windSpeed * 1.852)} km/h)`
                        : weather.windDir !== null
                          ? `${String(weather.windDir).padStart(3,'0')}° (${degToCompass(weather.windDir)}) ${weather.windSpeed} kt = (${Math.round(weather.windSpeed * 1.852)} km/h)`
                          : `${weather.windSpeed} kt = (${Math.round(weather.windSpeed * 1.852)} km/h)`
                      }
                    </span>
                    {weather.windGusts && (
                      <span className="text-xs ml-2 font-semibold text-destructive">
                        ráfagas {weather.windGusts} kt ({Math.round(weather.windGusts * 1.852)} km/h)
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Thermometer className="h-4 w-4 text-muted-foreground" />
                  <span className="font-mono text-sm">
                    {weather.temp !== null ? `${weather.temp}°C` : '—'}
                    {weather.dewp !== null && (
                      <span className="text-muted-foreground"> / {weather.dewp}°C rocío</span>
                    )}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <Gauge className="h-4 w-4 text-muted-foreground" />
                  <span className="font-mono text-sm">{weather.qnh !== null ? `${weather.qnh} hPa` : '—'}</span>
                </div>

                {weather.visib && (
                  <div className="flex items-center gap-2">
                    <Eye className="h-4 w-4 text-muted-foreground" />
                    <span className="font-mono text-sm">
                      {weather.visib === '10+' ? '+10 km' : `${weather.visib} km`}
                    </span>
                  </div>
                )}

                {weather.wxString && (
                  <div className="flex items-center gap-2">
                    <Cloud className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm">{weather.wxString}</span>
                  </div>
                )}

                {weather.clouds.length > 0 && (
                  <div className="col-span-full flex flex-wrap gap-2">
                    {weather.clouds.map((c, i) => (
                      <span key={i} className="text-xs px-2 py-1 rounded bg-secondary/60 font-mono">
                        {c.cover}{c.base !== null ? ` ${c.base} ft` : ''}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-3 pt-3 border-t border-border">
                <button
                  onClick={() => setShowRaw(v => !v)}
                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  {showRaw ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                  METAR completo
                </button>
                {showRaw && (
                  <pre className="mt-2 p-2 rounded bg-muted text-xs font-mono whitespace-pre-wrap break-all">
                    {weather.rawMetar}
                  </pre>
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
