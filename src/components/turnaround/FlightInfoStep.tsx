import React from 'react';
import { AirlineCode, AIRLINES, getAirlinePrefix, isRemoteParking } from '@/types/turnaround';
import { useAllAirlines } from '@/hooks/useCatalog';
import { getModelsForAirline } from '@/data/aircraftModels';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Plane, Calendar as CalendarIcon, ArrowRight, X, Loader2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Switch } from '@/components/ui/switch';
import { TimeInput } from './TimeInput';
import { format, addDays, subDays } from 'date-fns';
import { es } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { useFlightLookup } from '@/hooks/useFlightLookup';
import { toast } from 'sonner';
import { ParkingRefreshButton } from './ParkingRefreshButton';
import { flightNumberVariants, normalizeFlightNumber } from '@/utils/arionParking';
import { matchAirlineByArionName, matchAirlineByFlightNumber, esAviacionPrivada } from '@/utils/airlineMatch';
import { resolveAircraftModel } from '@/utils/aircraftTypeMatch';
import { puedeContinuar, tieneNumeroReal } from '@/utils/escalaStart';
import { supabase } from '@/integrations/supabase/client';
import { SelectorDeEscalas } from './SelectorDeEscalas';
import type { EscalaDelDia } from '@/utils/escalasDelDia';



interface FlightInfoStepProps {
  flightNumber: string;
  setFlightNumber: (v: string) => void;
  departureFlightNumber: string;
  setDepartureFlightNumber: (v: string) => void;
  tango: string;
  setTango: (v: string) => void;
  isRemote: boolean;
  setIsRemote: (v: boolean) => void;
  remoteLocation: string;
  setRemoteLocation: (v: string) => void;
  pushBack: boolean;
  setPushBack: (v: boolean) => void;
  date: Date;
  setDate: (v: Date) => void;
  airline: AirlineCode | '';
  setAirline: (v: AirlineCode) => void;
  aircraftModel: string;
  setAircraftModel: (v: string) => void;
  matricula: string;
  setMatricula: (v: string) => void;
  soloLlegada: boolean;
  setSoloLlegada: (v: boolean) => void;
  soloSalida: boolean;
  setSoloSalida: (v: boolean) => void;
  departureTime: string | null;
  setDepartureTime: (v: string | null) => void;
  scheduledArrival: string | null;
  setScheduledArrival: (v: string | null) => void;
  scheduledEta: string | null;
  setScheduledEta: (v: string | null) => void;
  scheduledStd: string | null;
  setScheduledStd: (v: string | null) => void;
  scheduledEtd: string | null;
  setScheduledEtd: (v: string | null) => void;





  /** Vuelos de los que ya hay escala abierta, para avisar antes de repetirla. */
  vuelosConEscala?: string[];
  isEditing?: boolean;
  onContinue: () => void;
  onCancel: () => void;
}

export const FlightInfoStep: React.FC<FlightInfoStepProps> = ({
  flightNumber,
  setFlightNumber,
  departureFlightNumber,
  setDepartureFlightNumber,
  tango,
  setTango,
  isRemote,
  setIsRemote,
  remoteLocation,
  setRemoteLocation,
  pushBack,
  setPushBack,
  date,
  setDate,
  airline,
  setAirline,
  aircraftModel,
  setAircraftModel,
  matricula,
  setMatricula,
  soloLlegada,
  setSoloLlegada,
  soloSalida,
  setSoloSalida,
  departureTime,
  setDepartureTime,
  scheduledArrival,
  setScheduledArrival,
  scheduledEta,
  setScheduledEta,
  scheduledStd,
  setScheduledStd,
  scheduledEtd,
  setScheduledEtd,
  vuelosConEscala,
  isEditing = false,

  onContinue,
  onCancel,
}) => {
  const [isCalendarOpen, setIsCalendarOpen] = React.useState(false);
  const [showLdm, setShowLdm] = React.useState(false);
  const [autofilledFields, setAutofilledFields] = React.useState<Set<string>>(new Set());
  const allAirlines = useAllAirlines();
  // Con su código IATA, para poder cruzar los vuelos en los que ARION manda
  // el código ("PC") en vez del nombre de la compañía.
  const airlinesConCodigo = React.useMemo(
    () => allAirlines.map((a) => ({ ...a, prefix: getAirlinePrefix(a.code as AirlineCode) })),
    [allAirlines],
  );
  const models = airline ? getModelsForAirline(airline) : [];

  const activePrefix = getAirlinePrefix(airline);
  // Whether the field is in "prefixed numeric" mode
  const isPrefixedMode = airline !== '';

  // Check if both flights have real content (not just prefix) and are equal
  const hasRealArrivalContent = tieneNumeroReal(flightNumber, activePrefix, isPrefixedMode);
  const hasRealDepartureContent = tieneNumeroReal(departureFlightNumber, activePrefix, isPrefixedMode);
  const hasFlightConflict = hasRealArrivalContent && hasRealDepartureContent && flightNumber === departureFlightNumber;

  // Flight lookup hooks — independent for arrival and departure
  const arrivalLookup = useFlightLookup(flightNumber, date);
  const departureLookup = useFlightLookup(departureFlightNumber, date);
  const lookupLoading = arrivalLookup.isLoading;
  const lookupError = arrivalLookup.error;
  const departureLookupLoading = departureLookup.isLoading;
  const arrivalNotFound = arrivalLookup.notFound;
  const departureNotFound = departureLookup.notFound;

  // Success-flash state (green check next to field for ~2s)
  const [successFlash, setSuccessFlash] = React.useState<Set<string>>(new Set());
  const [parkingFlash, setParkingFlash] = React.useState(false);
  const [remoteFlash, setRemoteFlash] = React.useState(false);
  const flashParking = React.useCallback(() => {
    setParkingFlash(true);
    setTimeout(() => setParkingFlash(false), 2000);
  }, []);
  const flashRemote = React.useCallback(() => {
    setRemoteFlash(true);
    setTimeout(() => setRemoteFlash(false), 2000);
  }, []);

  // "En Remoto" se deduce del código de parking (sin "T" = remoto, salvo 70-74).
  // Se aplica sólo cuando el parking cambia — al autocompletar desde ARION, al
  // refrescarlo o al escribirlo — nunca al abrir una escala guardada, para no
  // pisar una decisión que el usuario ya tomó y guardó.
  const [remoteAuto, setRemoteAuto] = React.useState(false);
  const applyParkingRule = React.useCallback((code: string) => {
    const remote = isRemoteParking(code);
    if (remote === null) return;
    setIsRemote(remote);
    setRemoteAuto(true);
  }, [setIsRemote]);

  // IATA aircraft type codes to our internal model names

  const applyLookupResult = React.useCallback((lookupResult: typeof arrivalLookup.result) => {
    if (!lookupResult) return;

    const filled = new Set<string>();

    // Airline → only fill if currently empty
    if (lookupResult.airlineCode && !airline) {
      setAirline(lookupResult.airlineCode);
      filled.add('airline');
    }

    // Resolve aircraft model → only fill if currently empty
    const targetAirline = lookupResult.airlineCode || (airline as AirlineCode);
    const currentModels = targetAirline ? getModelsForAirline(targetAirline) : [];

    if (lookupResult.aircraftModel && !aircraftModel) {
      const match = resolveAircraftModel(lookupResult.aircraftModel, currentModels);
      if (match) {
        setAircraftModel(match.model);
        filled.add('aircraftModel');
      }
    }

    // Matrícula → only fill if currently empty
    if (lookupResult.registration && !matricula) {
      setMatricula(lookupResult.registration.toUpperCase());
      filled.add('matricula');
    }

    // ARION extras: parking → tango (only if empty), departure flight number
    if (lookupResult.parkingCode && !tango && !isRemote) {
      setTango(lookupResult.parkingCode.toUpperCase().slice(0, 6));
      filled.add('tango');
    }

    // Departure flight number from ARION (cfn → departure_fn)
    if (lookupResult.departureFlight && !departureFlightNumber.trim()) {
      setDepartureFlightNumber(lookupResult.departureFlight);
      filled.add('departureFlight');
    }
    // Auto-fill departure countdown field from ETD (fallback to STD)
    if (!departureTime && lookupResult.edtHHmm) {
      setDepartureTime(lookupResult.edtHHmm);
      filled.add('departureTime');
    }

    if (filled.size > 0) {
      setAutofilledFields((prev) => new Set([...prev, ...filled]));
      setSuccessFlash(filled);
      toast('Datos del vuelo completados automáticamente', { duration: 2000 });
      setTimeout(() => setSuccessFlash(new Set()), 2000);
    }
  }, [airline, aircraftModel, matricula, tango, isRemote, departureTime, departureFlightNumber, setAirline, setAircraftModel, setMatricula, setTango, setDepartureTime, setDepartureFlightNumber]);


  // Track last applied key to avoid re-applying on every render
  const lastArionKeyRef = React.useRef<string | null>(null);


  const extractTime = (val: string | null | undefined): string | null => {
    if (!val) return null;
    const m = String(val).match(/(\d{2}:\d{2})/);
    return m ? m[1] : null;
  };

  React.useEffect(() => {
    const clean = flightNumber.trim().replace(/\s/g, '').toUpperCase();
    const cleanDep = departureFlightNumber.trim().replace(/\s/g, '').toUpperCase();
    // Basta con uno de los dos números: hay escalas en las que sólo se hace la
    // salida y el operario no tiene el vuelo de llegada.
    if (clean.length < 3 && cleanDep.length < 3) return;

    const formDateISO = format(date, 'yyyy-MM-dd');
    const arionKey = `${clean}__${cleanDep}__${formDateISO}`;
    if (lastArionKeyRef.current === arionKey) return;

    const prevDayISO = format(subDays(date, 1), 'yyyy-MM-dd');
    const nextDayISO = format(addDays(date, 1), 'yyyy-MM-dd');

    (async () => {
      // Se consultan variantes del número (ceros a la izquierda, espacios) y el
      // cruce fino se hace en cliente: ARION no siempre escribe el vuelo igual
      // que la app.
      const buscarFilas = async (numero: string, movimiento: 'A' | 'D') => {
        if (numero.length < 3) return [];
        const { data: allRows } = await supabase
          .from('scheduled_flights')
          .select('flight_number, parking_code, departure_fn, edt, sdt, connection_sdt, aircraft_type, etd, airline_code, flight_date, registration, synced_at, coordinator')
          .in('flight_number', flightNumberVariants(numero))
          .eq('movement_type', movimiento)
          .in('flight_date', [formDateISO, nextDayISO, prevDayISO])
          .order('flight_date', { ascending: true })
          .limit(40);
        const target = normalizeFlightNumber(numero);
        return (allRows ?? []).filter(
          (r) => normalizeFlightNumber(String(r.flight_number ?? '')) === target
        );
      };

      // Manda la llegada, que es la fila con más información de la escala. Si
      // no hay (o no se ha escrito), se tira del vuelo de salida.
      let rows = await buscarFilas(clean, 'A');
      let desdeSalida = false;
      if (rows.length === 0) {
        rows = await buscarFilas(cleanDep, 'D');
        desdeSalida = rows.length > 0;
      }

      if (rows.length === 0) return;

      // Parsear "DD/MM/YYYY HH:MM" → Date
      const parseArionDate = (val: string | null): Date | null => {
        if (!val) return null;
        const m = val.match(/(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/);
        if (!m) return null;
        return new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]);
      };

      const now = new Date();
      const withTime = rows.map((r) => ({
        ...r,
        _arrivalDate: parseArionDate(r.edt) ?? parseArionDate(r.sdt),
      }));

      const upcoming = withTime
        .filter((r) => r._arrivalDate && r._arrivalDate > now)
        .sort((a, b) => {
          const timeDiff = a._arrivalDate!.getTime() - b._arrivalDate!.getTime();
          if (timeDiff !== 0) return timeDiff;
          // En caso de empate de hora, preferir el registro con flight_date más reciente
          return b.flight_date.localeCompare(a.flight_date);
        });

      const past = withTime
        .filter((r) => r._arrivalDate && r._arrivalDate <= now)
        .sort((a, b) => {
          const timeDiff = b._arrivalDate!.getTime() - a._arrivalDate!.getTime();
          if (timeDiff !== 0) return timeDiff;
          return b.flight_date.localeCompare(a.flight_date);
        });

      const data = upcoming[0] ?? past[0] ?? rows[0] ?? null;
      if (!data) return;

      // El parking se toma de la fila MÁS RECIENTE de esta misma rotación (mismo
      // vuelo y misma hora programada). ARION asigna el puesto ~1 h antes, así
      // que una sincronización anterior pudo guardar la fila con el parking
      // todavía vacío; esa fila no debe tapar el dato ya asignado.
      const freshestParking = rows
        .filter((r) => r.sdt === data.sdt)
        .filter((r) => String(r.parking_code ?? '').trim() !== '')
        .sort((a, b) => String(b.synced_at ?? '').localeCompare(String(a.synced_at ?? '')))[0]
        ?.parking_code ?? data.parking_code;


      const filled = new Set<string>();

      /*
       * 1. Aerolínea — cruce con el catálogo (ver utils/airlineMatch).
       *
       * Primero por el nombre que manda ARION y, si ese no sirve, POR EL
       * NÚMERO DE VUELO. Lo segundo hace falta porque hay compañías a las que
       * ARION llama de otra manera: FedEx llega como «TNT AIRWAYS S.A.» y
       * Amazon como «ASL AIRLINES», que es quien le vuela. Eran 241 vuelos en
       * dos meses y medio abriéndose sin aerolínea, y en el caso de FedEx
       * también sin su juego de campos propio.
       */
      const porNombre = matchAirlineByArionName(data.airline_code ?? '', airlinesConCodigo);
      const matchedAirline = porNombre
        ?? matchAirlineByFlightNumber(data.flight_number ?? flightNumber ?? '', airlinesConCodigo);
      const resolvedAirline = matchedAirline?.code ?? null;

      if (resolvedAirline && !airline) {
        setAirline(resolvedAirline as AirlineCode);
        filled.add('airline');
      }

      // El vuelo está en ARION pero su compañía no cuadra con el catálogo.
      // Antes esto no se veía: la escala simplemente salía vacía y no había
      // forma de saber si faltaba el vuelo o fallaba el cruce. Con el nombre
      // delante se arregla en el catálogo en vez de a ciegas.
      if (!resolvedAirline && !airline && String(data.airline_code ?? '').trim()) {
        // «DEFAULT AIRLINE» con número UFO es aviación privada, no una
        // compañía que falte en el catálogo. Decir lo segundo mandaba al
        // agente a buscar una aerolínea que no existe.
        toast(
          esAviacionPrivada(data.airline_code ?? '', data.flight_number ?? '')
            ? 'Este vuelo es de aviación privada: no lo lleva ninguna compañía del catálogo.'
            // «Elígela a mano» era un callejón sin salida: si la compañía no
            // está, no hay nada que elegir. Pasó de verdad el 07/12/2026 con
            // Air Malta (KM586/KM587) y el agente se quedó con el avión en el
            // puesto sin poder abrir la escala. La salida existe y se llama
            // «Sin Marca», que lleva bodegas genéricas de todos los modelos;
            // lo que faltaba era decirlo.
            : `ARION dice «${data.airline_code}»: esa compañía no está en el catálogo. Abre la escala con «Sin Marca», que lleva bodegas genéricas, y repórtalo al terminar para darla de alta.`,
          { duration: 6000 },
        );
      }

      // 2. Modelo de avión
      const targetAirline = (resolvedAirline ?? airline) as AirlineCode;
      const currentModels = targetAirline ? getModelsForAirline(targetAirline) : [];

      if (data.aircraft_type && currentModels.length > 0) {
        const match = resolveAircraftModel(data.aircraft_type, currentModels);
        if (match && !aircraftModel) {
          setAircraftModel(match.model);
          filled.add('aircraftModel');
        }
      }

      // Si solo hay un modelo para la aerolínea, seleccionarlo automáticamente
      if (!filled.has('aircraftModel') && currentModels.length === 1 && !aircraftModel) {
        setAircraftModel(currentModels[0].model);
        filled.add('aircraftModel');
      }

      // 3. Parking (parking_code — tal cual viene de ARION, con o sin prefijo T:
      //    la "T" es justo lo que distingue terminal de remoto)
      if (freshestParking && !tango) {
        const clean = String(freshestParking).replace(/\s+/g, '').toUpperCase();
        if (clean) {
          setTango(clean);
          applyParkingRule(clean);
          filled.add('tango');
        }
      }

      // 4. Vuelo de salida (departure_fn). En una fila de salida ese campo
      //    apunta al vuelo CONECTADO, que es el de llegada: escribirlo aquí
      //    pondría el número de la llegada en el campo de la salida.
      if (!desdeSalida && data.departure_fn) {
        const depFlight = String(data.departure_fn).trim().toUpperCase();
        if (depFlight && depFlight !== clean) {
          const newPrefix = resolvedAirline ? getAirlinePrefix(resolvedAirline as AirlineCode) : getAirlinePrefix(airline);
          // El campo guarda prefijo + resto, así que hay que quitar del número de
          // ARION exactamente el prefijo, no todas las letras: prefijos que acaban
          // en dígito (ITA = "AZ0") duplicaban el cero ("AZ063" → "AZ0"+"063" =
          // "AZ0063"), un vuelo que no existe y que rompía el cruce con ARION.
          const numericPart = depFlight.startsWith(newPrefix)
            ? depFlight.slice(newPrefix.length)
            : depFlight.replace(/^[A-Z]+/, '');
          setDepartureFlightNumber(newPrefix + numericPart);
          filled.add('departureFlightNumber');
        }
      }

      // 5. Hora de salida (ETD preferido, si no STD). Desde la fila de salida
      //    la hora es la suya propia, no la de la conexión.
      const depTime = desdeSalida
        ? (extractTime(data.etd) ?? extractTime(data.edt) ?? extractTime(data.sdt))
        : (extractTime(data.etd) ?? extractTime(data.connection_sdt));
      if (depTime && !departureTime) {
        setDepartureTime(depTime);
        filled.add('departureTime');
      }

      // Matrícula
      if (data.registration && !matricula) {
        setMatricula(data.registration.toUpperCase());
        filled.add('matricula');
      }

      if (filled.size > 0) {
        setAutofilledFields((prev) => new Set([...prev, ...filled]));
      }

      lastArionKeyRef.current = arionKey;
    })();
  }, [flightNumber, departureFlightNumber, date]);



  // Clear autofill markers when user manually edits a field
  const clearAutofillFor = (field: string) => {
    setAutofilledFields((prev) => {
      const next = new Set(prev);
      next.delete(field);
      return next;
    });
  };

  const [showModelError, setShowModelError] = React.useState(false);
  // Vale cualquiera de los dos números: ver utils/escalaStart.
  const canContinue = puedeContinuar({
    flightNumber, departureFlightNumber, prefijo: activePrefix, airline, soloSalida,
  });

  // Clear error once a model is chosen
  React.useEffect(() => {
    if (aircraftModel) setShowModelError(false);
  }, [aircraftModel]);

  const handleContinueClick = () => {
    if (!aircraftModel) {
      setShowModelError(true);
      return;
    }
    onContinue();
  };

  const handleAirlineChange = (v: AirlineCode) => {
    // Strip old prefix from flight number if present
    const oldPrefix = getAirlinePrefix(airline);
    let numericPart = flightNumber;
    if (oldPrefix && numericPart.startsWith(oldPrefix)) {
      numericPart = numericPart.slice(oldPrefix.length);
    }
    // Remove any non-digit characters from the numeric part
    numericPart = numericPart.replace(/\D/g, '');

    // Same for departure flight number
    let depNumericPart = departureFlightNumber;
    if (oldPrefix && depNumericPart.startsWith(oldPrefix)) {
      depNumericPart = depNumericPart.slice(oldPrefix.length);
    }
    depNumericPart = depNumericPart.replace(/\D/g, '');

    setAirline(v);
    const newPrefix = getAirlinePrefix(v);
    setFlightNumber(newPrefix + numericPart);
    setDepartureFlightNumber(newPrefix + depNumericPart);

    const newModels = getModelsForAirline(v);
    setAircraftModel(newModels.length === 1 ? newModels[0].model : '');
  };

  /**
   * La escala elegida del listado del día.
   *
   * Sólo se ponen la aerolínea y los dos números de vuelo. Todo lo demás
   * —puesto, modelo, matrícula, horas— lo rellena el mismo efecto de siempre
   * en cuanto ve el número; es el camino que lleva meses funcionando y no
   * tiene sentido duplicarlo aquí con otra copia de las mismas reglas.
   *
   * La aerolínea va PRIMERO porque de ella depende el prefijo del campo de
   * vuelo: al revés, el número entraría con el prefijo de la compañía anterior.
   */
  const elegirDelListado = (escala: EscalaDelDia) => {
    const compania =
      matchAirlineByArionName(escala.aerolinea ?? '', airlinesConCodigo)
      ?? matchAirlineByFlightNumber(escala.vuelo, airlinesConCodigo);

    if (compania?.code) {
      setAirline(compania.code as AirlineCode);
      const modelos = getModelsForAirline(compania.code as AirlineCode);
      if (modelos.length === 1) setAircraftModel(modelos[0].model);
    }
    setFlightNumber(escala.vuelo);
    if (escala.vueloSalida) setDepartureFlightNumber(escala.vueloSalida);

    if (escala.yaTieneEscala) {
      toast.warning(`Ya tienes una escala del ${escala.vuelo}`, {
        description: 'Míralo antes de crear otra, no vaya a quedar repetida.',
      });
    }
  };

  const handleFlightNumberChange = (value: string) => {
    if (isPrefixedMode) {
      // Only allow digits after the prefix
      const digits = value.slice(activePrefix.length).replace(/\D/g, '');
      setFlightNumber(activePrefix + digits);
    } else {
      setFlightNumber(value.toUpperCase());
    }
  };

  const handleDepartureFlightNumberChange = (value: string) => {
    if (isPrefixedMode) {
      const digits = value.slice(activePrefix.length).replace(/\D/g, '');
      setDepartureFlightNumber(activePrefix + digits);
    } else {
      setDepartureFlightNumber(value.toUpperCase());
    }
  };

  return (
    <div className="aero-flight-info-page min-h-screen bg-background flex items-center justify-center p-4">
      <Card className="aero-flight-info-card card-operational w-full max-w-lg">
        <CardHeader className="pb-4">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-3 text-xl">
              <div className="p-2 rounded-lg bg-primary/20">
                <Plane className="h-6 w-6 text-primary" />
              </div>
              Nueva Escala
            </CardTitle>
            <Button variant="destructive" size="sm" onClick={onCancel} className="gap-1.5">
              <X className="h-4 w-4" />
              Cancelar
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Elegir la escala de la lista del día, en vez de teclear el vuelo */}
          {!isEditing && (
            <SelectorDeEscalas
              date={date}
              vuelosConEscala={vuelosConEscala}
              onElegir={elegirDelListado}
            />
          )}

          {/* Airline — FIRST */}
          <div className="space-y-2">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">
              Aerolínea <span className="text-destructive">*</span>
              {autofilledFields.has('airline') && (
                <span className="ml-2 text-[10px] font-medium text-primary bg-primary/10 px-1.5 py-0.5 rounded">AUTO</span>
              )}
            </Label>
            <Select value={airline || undefined} onValueChange={(v) => { clearAutofillFor('airline'); handleAirlineChange(v as AirlineCode); }}>
              <SelectTrigger className={cn("aero-flight-select input-operational", autofilledFields.has('airline') && "ring-1 ring-primary/40 bg-primary/5")}>
                <SelectValue placeholder="Seleccionar Aerolínea" />
              </SelectTrigger>
              <SelectContent className="aero-flight-select-menu">
                {allAirlines.map((a) => (
                  <SelectItem key={a.code} value={a.code}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Vuelo de llegada + Vuelo de salida */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                Vuelo de llegada {!soloSalida && <span className="text-destructive">*</span>}
              </Label>
                <div className="relative flex items-center">
                  {isPrefixedMode && (
                    <span className={cn(
                      "absolute left-3 text-sm font-mono font-semibold z-10 pointer-events-none",
                      soloSalida ? "text-muted-foreground/50" : "text-primary"
                    )}>
                      {activePrefix}
                    </span>
                  )}
                  <Input
                    type="text"
                    inputMode={isPrefixedMode ? 'numeric' : 'text'}
                    value={isPrefixedMode ? flightNumber.slice(activePrefix.length) : flightNumber}
                    onChange={(e) => handleFlightNumberChange(isPrefixedMode ? activePrefix + e.target.value : e.target.value)}
                    placeholder={isPrefixedMode ? '1234' : 'Ej: TP1234'}
                    disabled={soloSalida}
                    className={cn("input-operational font-mono pr-8", isPrefixedMode && "pl-[calc(0.75rem+var(--prefix-width,1.5ch))]", soloSalida && "opacity-50 cursor-not-allowed")}
                    style={isPrefixedMode ? { paddingLeft: `${12 + activePrefix.length * 9}px` } : undefined}
                  />
                  {lookupLoading && !soloSalida && (
                    <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
                  )}
                  {!lookupLoading && successFlash.size > 0 && !soloSalida && (
                    <CheckCircle2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-500" />
                  )}
                </div>
              {lookupError && !soloSalida && (
                <p className="text-xs text-destructive mt-1">{lookupError}</p>
              )}
              {arrivalNotFound && !soloSalida && (
                <p className="text-[11px] text-muted-foreground mt-1">
                  Vuelo no encontrado — rellena los datos manualmente
                </p>
              )}
              {arrivalLookup.result?.ldmRaw && !soloSalida && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs font-mono border-amber-500/50 text-amber-600 hover:bg-amber-500/10 mt-1"
                  onClick={() => setShowLdm(true)}
                >
                  LDM
                </Button>
              )}
            </div>
            <div className="space-y-2">
              <Label className={cn(
                "text-xs uppercase tracking-wide",
                hasFlightConflict
                  ? "text-destructive font-bold"
                  : "text-muted-foreground"
              )}>
                Vuelo de salida
                {hasFlightConflict && (
                  <span className="ml-1 animate-pulse">⚠</span>
                )}
              </Label>
              <div className="relative flex items-center">
                {isPrefixedMode && (
                  <span className={cn(
                    "absolute left-3 text-sm font-mono font-semibold z-10 pointer-events-none",
                    hasFlightConflict
                      ? "text-destructive"
                      : "text-primary"
                  )}>
                    {activePrefix}
                  </span>
                )}
                <Input
                  type="text"
                  inputMode={isPrefixedMode ? 'numeric' : 'text'}
                  value={isPrefixedMode ? departureFlightNumber.slice(activePrefix.length) : departureFlightNumber}
                  onChange={(e) => handleDepartureFlightNumberChange(isPrefixedMode ? activePrefix + e.target.value : e.target.value)}
                  placeholder={isPrefixedMode ? '1234' : 'Ej: TP1234'}
                  className={cn(
                    "input-operational font-mono pr-8",
                    isPrefixedMode && "pl-[calc(0.75rem+var(--prefix-width,1.5ch))]",
                    hasFlightConflict && "blink-required"
                  )}
                  style={isPrefixedMode ? { paddingLeft: `${12 + activePrefix.length * 9}px` } : undefined}
                />
                {departureLookupLoading && (
                  <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
                )}
                {!departureLookupLoading && successFlash.size > 0 && (
                  <CheckCircle2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-500" />
                )}
              </div>
              {hasFlightConflict && (
                <div
                  className="rounded-md p-2 text-[11px] font-bold text-black leading-tight border-2 border-destructive"
                  style={{ backgroundColor: '#FFFF00' }}
                >
                  No puede ser igual al vuelo de llegada
                </div>
              )}
              {departureNotFound && !hasFlightConflict && (
                <p className="text-[11px] text-muted-foreground mt-1">
                  Vuelo no encontrado — rellena los datos manualmente
                </p>
              )}
            </div>
          </div>

          {/* Parking + En Remoto */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
                En Remoto
                {remoteAuto && (
                  <span className="text-[10px] font-medium text-primary bg-primary/10 px-1.5 py-0.5 rounded normal-case tracking-normal">
                    AUTO · {isRemote ? 'parking sin T' : 'parking en terminal'}
                  </span>
                )}
              </Label>
              <div className="flex items-center gap-2">
                <Switch
                  checked={isRemote}
                  onCheckedChange={(v) => { setIsRemote(v); setRemoteAuto(false); }}
                  className="aero-flight-toggle aero-flight-toggle-warning data-[state=checked]:bg-warning"
                />
                <span className={cn(
                  'text-sm font-semibold',
                  isRemote ? 'text-warning' : 'text-muted-foreground'
                )}>
                  {isRemote ? 'Sí' : 'No'}
                </span>
              </div>
            </div>

            {/* Parking + Modelo — el parking se muestra siempre, sea remoto o no,
                para no perder el valor autocompletado al marcar "En Remoto". */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                    Parking
                  </Label>
                  {autofilledFields.has('tango') && (
                    <span className="text-[10px] font-medium text-primary bg-primary/10 px-1.5 py-0.5 rounded">AUTO</span>
                  )}
                  <ParkingRefreshButton
                    flightNumber={flightNumber}
                    currentValue={tango}
                    onUpdate={(v) => { setTango(v); applyParkingRule(v); }}
                    onFlash={flashParking}
                  />
                </div>
                <Input
                  type="text"
                  maxLength={6}
                  value={tango}
                  onChange={(e) => {
                    clearAutofillFor('tango');
                    const v = e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
                    setTango(v);
                    applyParkingRule(v);
                  }}
                  placeholder="Ej: T14 o 14"
                  className={cn(
                    "input-operational font-mono transition-all",
                    (parkingFlash || remoteFlash) && "ring-2 ring-green-500",
                    autofilledFields.has('tango') && "ring-1 ring-primary/40 bg-primary/5"
                  )}
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                  Modelo de Avión <span className="text-destructive">*</span>
                  {autofilledFields.has('aircraftModel') && (
                    <span className="ml-2 text-[10px] font-medium text-primary bg-primary/10 px-1.5 py-0.5 rounded">AUTO</span>
                  )}
                </Label>
                <Select value={aircraftModel} onValueChange={(v) => { clearAutofillFor('aircraftModel'); setAircraftModel(v); }}>
                  <SelectTrigger
                    className={cn(
                      "aero-flight-select input-operational",
                      autofilledFields.has('aircraftModel') && "ring-1 ring-primary/40 bg-primary/5",
                      showModelError && !aircraftModel && "blink-required"
                    )}
                  >
                    <SelectValue placeholder="Modelo" />
                  </SelectTrigger>
                  <SelectContent className="aero-flight-select-menu">
                    {models.map((m) => (
                      <SelectItem key={m.model} value={m.model}>
                        {m.label} — {m.turnaroundMinutes} min
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Push Back — sólo tiene sentido en remoto */}
            {isRemote && (
              <div className="flex items-center justify-between">
                <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                  Push Back
                </Label>
                <div className="flex items-center gap-2">
                  <Switch
                    checked={pushBack}
                    onCheckedChange={setPushBack}
                    className="aero-flight-toggle aero-flight-toggle-warning data-[state=checked]:bg-warning"
                  />
                  <span className={cn(
                    'text-sm font-semibold',
                    pushBack ? 'text-warning' : 'text-muted-foreground'
                  )}>
                    {pushBack ? 'Sí' : 'No'}
                  </span>
                </div>
              </div>
            )}

            {showModelError && !aircraftModel && (
              <div className="mt-1 flex items-start gap-1.5 rounded-md border border-destructive bg-destructive/10 p-1.5 text-destructive">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <p className="text-[11px] font-semibold leading-tight">
                  Debes elegir un modelo de aeronave para continuar.
                </p>
              </div>
            )}

            {/* Sólo Llegada + Sólo Salida en una misma línea */}
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border">
              <div className="flex items-center justify-between rounded-md border border-border bg-muted/30 px-3 py-2">
                <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                  Sólo Llegada
                </Label>
                <div className="flex items-center gap-2">
                  <Switch
                    checked={soloLlegada}
                    onCheckedChange={(v) => {
                      setSoloLlegada(v);
                      if (v) setSoloSalida(false);
                    }}
                    className="aero-flight-toggle data-[state=checked]:bg-primary"
                  />
                  <span className={cn(
                    'text-sm font-semibold',
                    soloLlegada ? 'text-primary' : 'text-muted-foreground'
                  )}>
                    {soloLlegada ? 'Sí' : 'No'}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-md border border-border bg-muted/30 px-3 py-2">
                <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                  Sólo Salida
                </Label>
                <div className="flex items-center gap-2">
                  <Switch
                    checked={soloSalida}
                    onCheckedChange={(v) => {
                      setSoloSalida(v);
                      if (v) setSoloLlegada(false);
                    }}
                    className="aero-flight-toggle data-[state=checked]:bg-primary"
                  />
                  <span className={cn(
                    'text-sm font-semibold',
                    soloSalida ? 'text-primary' : 'text-muted-foreground'
                  )}>
                    {soloSalida ? 'Sí' : 'No'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Date — only visible when editing an existing turnaround */}
          {isEditing && (
            <div className="space-y-2">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                Fecha del Vuelo
              </Label>
              <Popover open={isCalendarOpen} onOpenChange={setIsCalendarOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      'aero-flight-date input-operational w-full justify-start text-left font-normal',
                      !date && 'text-muted-foreground'
                    )}
                  >
                    <CalendarIcon className="mr-2 h-5 w-5" />
                    {date ? format(date, 'PPP', { locale: es }) : 'Seleccionar fecha'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="aero-flight-calendar w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={date}
                    onSelect={(d) => {
                      if (d) {
                        setDate(d);
                        setIsCalendarOpen(false);
                      }
                    }}
                    initialFocus
                    className="pointer-events-auto"
                  />
                </PopoverContent>
              </Popover>
            </div>
          )}

          {/* Airline and Aircraft Model already rendered above */}

          {/* Matrícula + Hora Salida side by side */}
          <div className="aero-flight-meta-row grid grid-cols-2 items-start gap-3">
            <div className="aero-flight-meta-field flex flex-col gap-2">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                Matrícula
                {autofilledFields.has('matricula') && (
                  <span className="ml-2 text-[10px] font-medium text-primary bg-primary/10 px-1.5 py-0.5 rounded">AUTO</span>
                )}
              </Label>
              <Input
                value={matricula}
                onChange={(e) => { clearAutofillFor('matricula'); setMatricula(e.target.value.toUpperCase()); }}
                placeholder="Matrícula"
                className={cn("input-operational font-mono", autofilledFields.has('matricula') && "ring-1 ring-primary/40 bg-primary/5")}
              />
              {(() => {
                const normalized = matricula.replace(/[-\s]/g, '').toUpperCase();
                if (normalized === 'EIIMN') {
                  return (
                    <div className="mt-2 flex items-start gap-2 rounded-md border-2 border-destructive bg-destructive/10 p-2 text-destructive">
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                      <p className="text-xs font-semibold leading-tight">
                        ⚠️ AVISO: Esta aeronave (EI-IMN) tiene problemas en 2 bodegas del compartimento trasero.
                      </p>
                    </div>
                  );
                }
                return null;
              })()}
            </div>
            <TimeInput
              className="aero-flight-meta-field"
              label="Hora Salida"
              value={departureTime}
              onChange={setDepartureTime}
            />
          </div>

          {/* Continue */}
          <Button
            onClick={handleContinueClick}
            disabled={!canContinue}
            className="w-full gap-2 h-12 text-lg font-semibold"
            size="lg"
          >
            Continuar con el vuelo
            <ArrowRight className="h-5 w-5" />
          </Button>
        </CardContent>
      </Card>

      <Dialog open={showLdm} onOpenChange={setShowLdm}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-mono">LDM · {flightNumber}</DialogTitle>
          </DialogHeader>
          <pre className="text-sm font-mono bg-muted p-4 rounded-lg whitespace-pre-wrap leading-relaxed">
            {arrivalLookup.result?.ldmRaw ?? ''}
          </pre>
        </DialogContent>
      </Dialog>
    </div>
  );
};
