import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useMyProfile } from '@/hooks/useMyProfile';
import { registrarAnotaciones } from '@/lib/anotaciones';
import { useAnotacionesEnVivo } from '@/hooks/useAnotacionesEnVivo';
import { quienFirma } from '@/lib/autoria';
import { CALZOS, diarioAlCalzar } from '@/lib/diarioAlCalzar';
import { getFieldsByAirline } from '@/data/fieldDefinitions';
import { useNavigate, useParams } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { useAppUpdate } from '@/hooks/useAppUpdate';
import { TurnaroundTimes, AirlineCode, FieldValue, TimeValidationError, AIRLINES, getAirlinePrefix, getEscalaTimeFields } from '@/types/turnaround';
import { interruptorEncendido } from '@/lib/interruptores';
import { cambiosDeTiempos, leerMemoria, guardarMemoria } from '@/lib/tiemposDelRegistro';
import { getModelsForAirline } from '@/data/aircraftModels';
import { validateTimes, formatDateTime } from '@/utils/timeValidation';
import { useTurnarounds, idDelFallo } from '@/hooks/useTurnarounds';
import { useOfflineSync, saveDraft, loadDraft, clearDraft, TurnaroundDraft } from '@/hooks/useOfflineSync';
import { useUploadsInFlight } from '@/hooks/useUploadsInFlight';
import { getEmptyTimes } from '@/hooks/useTurnaroundStore';
import { FlightInfoStep } from '@/components/turnaround/FlightInfoStep';
import { AirlineTimesBlock } from '@/components/turnaround/AirlineTimesBlock';
import { AirlineTabs } from '@/components/turnaround/AirlineTabs';
import { ConnectionStatus } from '@/components/turnaround/ConnectionStatus';
import { BandaAvisos } from '@/components/turnaround/BandaAvisos';
import { LoadingSheetField } from '@/components/turnaround/LoadingSheetField';
import AirCanadaCargoScanner from '@/components/turnaround/AirCanadaCargoScanner';
import { FileUploadField } from '@/components/turnaround/FileUploadField';
import { ObservationPhotos } from '@/components/turnaround/ObservationPhotos';
import { AttachmentRecovery } from '@/components/turnaround/AttachmentRecovery';
import { RecuperarEnEscala } from '@/components/turnaround/RecuperarEnEscala';
import { AvisoDestacado } from '@/components/AvisoDestacado';
import { PdfExportDialog } from '@/components/turnaround/PdfExportDialog';
import EquipmentSection from '@/components/turnaround/EquipmentSection';
import PersonalSection, { type PersonaEnEscala } from '@/components/turnaround/PersonalSection';
import MeteoEscalaSection from '@/components/turnaround/MeteoEscalaSection';
import { useRegistroMeteo } from '@/hooks/useRegistroMeteo';
import { registrarMeteoDeEscala, sePuedeRellenar, DIAS_DE_HISTORICO } from '@/utils/meteoEscala';
import { supabase } from '@/integrations/supabase/client';
import BodegasSection from '@/components/turnaround/BodegasSection';
import { EquipmentSelection } from '@/data/equipmentDefinitions';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from '@/hooks/use-toast';
import { ArrowLeft, Save, Clock, AlertTriangle, Loader2, FileText, Plane, Pencil, FileDown, RefreshCw, Luggage, UserRound } from 'lucide-react';
import { useArionSync } from '@/hooks/useArionSync';
import { fetchParkingFromArion } from '@/utils/arionParking';
import { isRemoteParking } from '@/types/turnaround';
import { decideParkingUpdate, isParkingLocked } from '@/utils/parkingLock';
import { formatBaggageBelt } from '@/utils/baggageBelt';
import { nombreCoordinador } from '@/utils/coordinatorName';
import { hayNumeroDeVuelo } from '@/utils/escalaStart';
import { isBackendReachable } from '@/lib/backendReachability';
import { anotar } from '@/lib/diario';
import { horariosDeArion, type FilaArion } from '@/utils/horariosArion';
import { revisarGuardado, tiposQueSeVacian, mandaElBorrador, type FotoEscala } from '@/utils/guardadoSeguro';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { format } from 'date-fns';
import { useAuth } from '@/hooks/useAuth';
import { guardarInformeDeEscala } from '@/lib/informes';
import { es } from 'date-fns/locale';

import { WindAlertBadge } from '@/components/WindAlertBadge';
import { getImpersonatedUser, clearImpersonatedUser } from '@/utils/adminImpersonation';
import { LogOut as ExitUserIcon, UserCircle2 } from 'lucide-react';
import { IncidentReportDialog, type IncidentReportData } from '@/components/turnaround/IncidentReportDialog';
import { IssueReportButton } from '@/components/turnaround/IssueReportButton';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

const AUTOSAVE_DELAY = 3000; // 3 seconds debounce
// Retardo del borrador local: lo justo para no escribir en disco en cada tecla
// pero seguir siendo instantáneo a ojo del que apunta.
const DRAFT_DELAY = 800;

const TurnaroundForm: React.FC = () => {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const isEditing = Boolean(id);

  const { createTurnaround, updateTurnaround, getTurnaroundById } = useTurnarounds();
  const { isOnline, syncing, pendingCount, enqueue } = useOfflineSync();
  const { updateAvailable } = useAppUpdate();

  const [step, setStep] = useState(isEditing ? 2 : 1);
  const [flightNumber, setFlightNumber] = useState('');
  const [date, setDate] = useState<Date>(new Date());
  const [airline, setAirline] = useState<AirlineCode | ''>('');
  // Safe cast for step 2+ where airline is guaranteed to be set
  const selectedAirline = airline as AirlineCode;
  const [tango, setTango] = useState('');
  const [isRemote, setIsRemote] = useState(false);
  const [aircraftModel, setAircraftModel] = useState('');
  const { user } = useAuth();
  const [remoteLocation, setRemoteLocation] = useState('');
  const [matricula, setMatricula] = useState('');
  // Firma la hoja de Control de Rampa como capataz.
  const { displayName: nombreCapataz } = useMyProfile();

  // Lo que `anotarBloques` necesita saber, siempre al día. Ver abajo.
  const aerolineaParaAnotar = useRef<AirlineCode>('WIZZ');
  const nombreParaAnotar = useRef<string | null>(null);

  /*
   * El canal de tiempo real de esta escala. Encendido y callado: de momento
   * sólo deja en el diario lo que llegue de otro móvil. Ver el hook.
   */
  useAnotacionesEnVivo(id);

  useEffect(() => {
    aerolineaParaAnotar.current = selectedAirline;
    nombreParaAnotar.current = nombreCapataz || null;
  }, [selectedAirline, nombreCapataz]);

  /*
   * Fase 1 de PLAN_POR_BLOQUES.md: además del JSON de siempre, cada campo
   * tocado deja su fila en `anotaciones`, con su autor y la hora del móvil.
   *
   * Se lanza sin esperarla a propósito. En esta fase el registro es un testigo
   * en paralelo, no la verdad, así que no puede retrasar ni romper el guardado
   * que sí cuenta: si falla, no avanza su marca y lo reintenta en el siguiente.
   */
  const anotarBloques = useCallback((
    escalaId: string,
    valores: FieldValue[],
    horasAhora?: TurnaroundTimes,
  ) => {
    // Por referencia y no por cierre: los guardados de abajo son callbacks de
    // larga vida, y si capturasen esta función se quedarían con la aerolínea
    // que hubiera al crearse. El bloque de un campo se decide con la de ahora.
    const aerolinea = aerolineaParaAnotar.current;
    const equipaje = new Set(getFieldsByAirline(aerolinea).map((f) => f.id));
    const yo = quienFirma();

    /*
     * Fase 3, primer paso: las horas también.
     *
     * `times` no guarda cuándo se escribió cada hora, así que el cuándo se
     * averigua comparando con lo que se vio la vez anterior. Todo eso vive en
     * `tiemposDelRegistro.ts`, que es puro y está probado; aquí sólo se le
     * pasan las horas de ahora y la rejilla que corresponde a esta escala.
     *
     * Sale como `FieldValue` con el id `tiempos.<clave>`, así que de ahí para
     * abajo no hay nada nuevo: la marca de agua, la pregunta al servidor para
     * no repetir y el filtro de no firmar lo ajeno son los mismos.
     *
     * Al encenderlo a media escala, la primera pasada sella con la hora de
     * ese momento todo lo que ya estuviera escrito. Es lo mismo que hicieron
     * las bodegas en la fase 1 y no hay forma mejor: el cuándo de verdad de
     * esas horas no lo sabe nadie, no está guardado en ninguna parte.
     *
     * LA REJILLA SE PIDE CON `getEscalaTimeFields`, NO CON EL SELECTOR VIEJO.
     *
     * Aquí iba `getTimeFieldsForAirline`, que es el heredado y hoy sólo lo
     * usan FedEx y Amazon: para el resto la escala se pinta con
     * `getArrivalFields` + `getDepartureFields`, y los dos listados llevaban
     * años separados. El PDF ya pagó este error —le faltaban entre 7 y 11
     * campos por aerolínea— y `getEscalaTimeFields` nació justo para eso.
     *
     * Con el selector viejo, la W61701 del 22/12/2026 dejó tres horas fuera
     * del registro: 2ª Muelle (10:17), 3ª Muelle (10:24) y Cierre Puertas
     * Bodega (10:32). Estaban en la escala y en el PDF, pero no en el
     * registro, y son justo las que la fase 5 iba a leer.
     */
    let todos = valores;
    if (horasAhora && yo && interruptorEncendido('tiempos-al-registro')) {
      const rejilla = getEscalaTimeFields(
        aerolinea,
        !!horasAhora.isRemote,
        !!horasAhora.soloLlegada,
        !!horasAhora.soloSalida,
      );
      const { valores: horas, memoria } = cambiosDeTiempos(
        horasAhora, rejilla, leerMemoria(escalaId), Date.now(), yo,
      );
      guardarMemoria(escalaId, memoria);
      todos = [...valores, ...horas];
    }

    void registrarAnotaciones(escalaId, todos, yo, nombreParaAnotar.current, equipaje);
  }, []);
  // El coordinador se escribe desde la cabecera, no desde la rejilla de horas.
  const [showCoordinador, setShowCoordinador] = useState(false);
  const [coordinadorBorrador, setCoordinadorBorrador] = useState('');
  const [soloLlegada, setSoloLlegada] = useState(false);
  const [soloSalida, setSoloSalida] = useState(false);
  const [pushBack, setPushBack] = useState(false);
  const [departureTime, setDepartureTime] = useState<string | null>(null);
  const [departureFlightNumber, setDepartureFlightNumber] = useState('');
  const [times, setTimes] = useState<TurnaroundTimes>(getEmptyTimes());
  const [fieldValues, setFieldValues] = useState<FieldValue[]>([]);
  const [observations, setObservations] = useState('');
  const [loadingSheetUrls, setLoadingSheetUrls] = useState<string[]>([]);
  const [fileUrls, setFileUrls] = useState<string[]>([]);
  const [observationPhotos, setObservationPhotos] = useState<string[]>([]);
  const [incidentReport, setIncidentReport] = useState<IncidentReportData | null>(null);
  const [equipmentSelections, setEquipmentSelections] = useState<EquipmentSelection[]>([]);
  const [personal, setPersonal] = useState<PersonaEnEscala[]>([]);
  const [rellenandoMeteo, setRellenandoMeteo] = useState(false);
  const [bodegasData, setBodegasData] = useState<{ f1: string; f2: string; f3: string; a1: string; a2: string; a3: string }>({ f1: '', f2: '', f3: '', a1: '', a2: '', a3: '' });
  const [errors, setErrors] = useState<TimeValidationError[]>([]);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [loading, setLoading] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [pdfDialogOpen, setPdfDialogOpen] = useState(false);

  /*
   * Qué pasó la última vez que se pulsó Guardar, Y DÓNDE QUEDÓ.
   *
   * Antes esto era un parpadeo verde de 1,2 segundos y un aviso flotante. En
   * jornada real, con el avión delante y el sol de plano, el agente pulsó
   * Guardar, no vio nada y dio por hecho que el botón no funcionaba — cuando
   * sí había guardado. La confirmación de la acción más importante de la app
   * no puede ser algo que se desvanece.
   *
   * Ahora el propio botón lo dice y SE QUEDA dicho hasta que se vuelva a
   * tocar algo: mientras no haya cambios nuevos, sigue siendo verdad.
   *
   * Y distingue dónde quedó, que es lo que el agente necesita saber de
   * verdad: «Guardado» es que está arriba; «En el móvil» es que está a salvo
   * aquí y subirá solo.
   */
  const [guardado, setGuardado] = useState<{ donde: 'servidor' | 'movil'; hora: string } | null>(null);
  const marcarGuardado = useCallback((donde: 'servidor' | 'movil') => {
    setGuardado({
      donde,
      hora: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
    });
  }, []);
  /*
   * «En el móvil» deja de ser verdad en cuanto la cola termina de subir.
   *
   * Visto en la prueba de campo del 29/11/2026: se guardaba sin servidor, el
   * botón se quedaba en ámbar diciendo «En el móvil», volvía la cobertura, la
   * cola subía el cambio… y el botón seguía diciendo lo mismo. El agente leía
   * que su trabajo sigue sin subir cuando ya está arriba, y lo normal es que
   * se quede esperando o vuelva a guardar por si acaso.
   *
   * La hora que se enseña sigue siendo la del guardado, que es la que le
   * importa: a esa hora apuntó el dato y a esa hora quedó a salvo.
   */
  useEffect(() => {
    // `!saving`: durante la subida la cola está vacía todavía y sin esto el
    // botón se pondría verde antes de que el servidor haya confirmado nada.
    if (guardado?.donde === 'movil' && pendingCount === 0 && isOnline && !saving) {
      setGuardado({ donde: 'servidor', hora: guardado.hora });
    }
  }, [guardado, pendingCount, isOnline, saving]);

  const saveButtonRef = useRef<HTMLButtonElement | null>(null);
  const [showSaveFab, setShowSaveFab] = useState(false);

  useEffect(() => {
    const el = saveButtonRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setShowSaveFab(!entry.isIntersecting),
      { threshold: 0, rootMargin: '0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loading, step]);
  const [originStation, setOriginStation] = useState<string | null>(null);
  const [destStation, setDestStation] = useState<string | null>(null);
  const [homeStation, setHomeStation] = useState<string | null>(null);
  const [ldmRaw, setLdmRaw] = useState<string | null>(null);
  const [scheduledArrival, setScheduledArrival] = useState<string | null>(null);
  const [scheduledEta, setScheduledEta] = useState<string | null>(null);
  const [scheduledStd, setScheduledStd] = useState<string | null>(null);
  const [scheduledEtd, setScheduledEtd] = useState<string | null>(null);

  const [airlineLogo, setAirlineLogo] = useState<string | null>(null);
  // Sala y cinta de equipaje, tal cual las publica ARION ("N617").
  const [baggageBelt, setBaggageBelt] = useState<string | null>(null);


  // Fetch origin (arrival source) + home station + departure dest + STA/ETA/STD from ARION.
  // If ARION has no row we keep whatever we hydrated from the saved turnaround
  // so persisted info (origin/dest/home/LDM/logo) survives even if scheduled_flights is gone.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!flightNumber.trim() && !departureFlightNumber.trim()) {
        return;
      }
      try {
        const { supabase } = await import('@/integrations/supabase/client');
        const toIso = (d: Date) => {
          const mm2 = String(d.getMonth() + 1).padStart(2, '0');
          const dd2 = String(d.getDate()).padStart(2, '0');
          return `${d.getFullYear()}-${mm2}-${dd2}`;
        };
        const dateStr = toIso(date);
        const nextDay = new Date(date); nextDay.setDate(nextDay.getDate() + 1);
        const nextDayStr = toIso(nextDay);
        const numbers = [flightNumber.trim(), departureFlightNumber.trim()].filter(Boolean);
        if (numbers.length === 0) return;

        // Normaliza un número de vuelo para comparar con ARION: quita espacios,
        // mayúsculas y elimina ceros a la izquierda de la parte numérica
        // ("AZ 059", "AZ059" y "AZ59" son el mismo vuelo).
        const normFn = (fn: string): string => {
          const clean = fn.replace(/\s+/g, '').toUpperCase();
          const m = clean.match(/^([A-Z]+)0*(\d+)$/);
          return m ? `${m[1]}${m[2]}` : clean;
        };

        // Variantes por número para el filtro del servidor (el matching fino se hace en cliente)
        const variants = new Set<string>();
        for (const n of numbers) {
          const clean = n.replace(/\s+/g, '').toUpperCase();
          variants.add(n);
          variants.add(clean);
          const m = clean.match(/^([A-Z]+)0*(\d+)$/);
          if (m) {
            variants.add(`${m[1]}${m[2]}`);
            variants.add(`${m[1]}0${m[2]}`);
            variants.add(`${m[1]}${m[2].padStart(3, '0')}`);
            variants.add(`${m[1]}${m[2].padStart(4, '0')}`);
          }
        }

        const SELECT_COLS = 'flight_number, movement_type, source_station, home_station, ldm_raw, airline_logo, sdt, edt, connection_sdt, flight_date, departure_fn, baggage_belt, coordinator';
        const { data } = await supabase
          .from('scheduled_flights')
          .select(SELECT_COLS)
          .in('flight_number', Array.from(variants))
          .in('flight_date', [dateStr, nextDayStr]);
        if (cancelled || !data) return;

        // Preferir la fila del día del formulario; usar el día siguiente solo como fallback
        // (salidas que cruzan la medianoche).
        const pickByDate = (matches: any[]) =>
          matches.find((r: any) => r.flight_date === dateStr) ?? matches[0] ?? null;
        const findRow = (fn: string, movement: 'A' | 'D', rows: any[] = data) => {
          const target = normFn(fn);
          return pickByDate(rows.filter((r: any) =>
            r.movement_type === movement && normFn(String(r.flight_number ?? '')) === target
          ));
        };
        const arrival = findRow(flightNumber.trim(), 'A');
        let departure = findRow(departureFlightNumber.trim(), 'D');

        // Si la salida no aparece con el número que muestra el formulario, buscarla
        // por el `departure_fn` que la propia llegada trae de ARION: es el dato
        // exacto de la conexión y no depende de cómo compongamos el número aquí.
        const linkedDepFn = (arrival as any)?.departure_fn
          ? String((arrival as any).departure_fn).trim()
          : null;
        if (!departure && linkedDepFn) {
          const { data: depData } = await supabase
            .from('scheduled_flights')
            .select(SELECT_COLS)
            .eq('flight_number', linkedDepFn)
            .eq('movement_type', 'D')
            .in('flight_date', [dateStr, nextDayStr]);
          if (cancelled) return;
          if (depData && depData.length > 0) departure = pickByDate(depData as any[]);
        }
        const arrOrigin = (arrival as any)?.source_station ?? null;
        const depDest = (departure as any)?.source_station ?? null;
        const home = ((arrival as any)?.home_station ?? (departure as any)?.home_station) ?? null;
        const ldm = (arrival as any)?.ldm_raw ?? null;
        const logo = ((arrival as any)?.airline_logo ?? (departure as any)?.airline_logo) ?? null;
        // Se entrega en la llegada, así que sólo se mira esa fila.
        const belt = (arrival as any)?.baggage_belt ?? null;
        // El coordinador firma en cualquiera de los dos movimientos.
        const coord = nombreCoordinador((arrival as any)?.coordinator) ?? nombreCoordinador((departure as any)?.coordinator);
        const extractTime = (val: string | null | undefined): string | null => {
          if (!val) return null;
          const m = String(val).match(/(\d{2}:\d{2})$/);
          return m ? m[1] : null;
        };
        // Ver utils/horariosArion: el STD salía de la hora del vuelo
        // CONECTADO de la fila de salida, que es la de la llegada.
        const { sta, eta, std, etd } = horariosDeArion(arrival as FilaArion, departure as FilaArion);
        // Keep previous value when ARION returns nothing (preserve persisted info)
        if (arrOrigin !== null) setOriginStation(arrOrigin);
        if (depDest !== null) setDestStation(depDest);
        if (home !== null) setHomeStation(home);
        if (ldm !== null) setLdmRaw(ldm);
        if (logo !== null) setAirlineLogo(logo);
        if (belt !== null) setBaggageBelt(belt);
        // Sólo si está vacío: cuando se abre la escala el coordinador aún no
        // ha firmado y lo normal es escribirlo a mano. Lo escrito manda.
        if (coord) setTimes((t) => (t.coordinator ? t : { ...t, coordinator: coord }));
        if (sta !== null) setScheduledArrival(sta);
        if (eta !== null) setScheduledEta(eta);
        if (std !== null) setScheduledStd(std);
        if (etd !== null) setScheduledEtd(etd);
      } catch { /* ignore */ }
    })();
    return () => { cancelled = true; };
  }, [flightNumber, departureFlightNumber, date]);




  // Auto-save refs
  // Subidas de adjuntos en marcha: guardar con alguna a medias perdía el
  // archivo, porque su URL sólo entra en la escala al terminar la subida.
  const uploadsInFlight = useUploadsInFlight();
  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftWarned = useRef(false);
  /**
   * La escala se ha abierto SIN poder contrastarla con el servidor (copia del
   * móvil o borrador). Mientras esto sea cierto no se guarda nada solo: si lo
   * que se ha cargado está incompleto, el guardado automático lo subiría y
   * destruiría lo bueno que hubiera arriba. Es lo que paso con la AZ058 del
   * 5/11: la escala acabo en el servidor sin una sola hora.
   */
  const [sinConfirmar, setSinConfirmar] = useState(false);
  /**
   * Lo último que se sabe que está guardado en el servidor.
   *
   * Sirve de testigo: antes de escribir se compara con lo que se va a subir y,
   * si el cambio hace desaparecer datos que ya estaban, no pasa solo. Es la red
   * que faltaba cuando la AZ058 se quedó sin horas.
   */
  const horasEnServidor = useRef<Partial<TurnaroundTimes> | null>(null);
  /**
   * Lo último confirmado del servidor, ENTERO: horas, recuentos, personal,
   * equipos, adjuntos y observaciones. Con sólo las horas no se detectaba que
   * un guardado vaciara todo lo demás, que es lo que pasó con la PC1099.
   */
  const fotoEnServidor = useRef<FotoEscala | null>(null);
  /** Si lo que se pintó al abrir salió del borrador del móvil o del servidor. */
  const vinoDeBorrador = useRef(false);
  /**
   * El guardado automático se ha parado porque iba a borrar datos. No es lo
   * mismo que `sinConfirmar` —aquí el servidor sí contestó— y el aviso tiene
   * que decir otra cosa: lo bueno sigue arriba y no se ha tocado.
   */
  const [borradoDetenido, setBorradoDetenido] = useState(false);
  /** Guardado a mano que borra datos: se para y se pregunta. */
  const [avisoBorrado, setAvisoBorrado] = useState<{ perdidos: string[]; extra?: Partial<TurnaroundTimes> } | null>(null);
  const hasUnsavedChanges = useRef(false);
  const isInitialLoad = useRef(true);
  const savedAndNavigating = useRef(false);

  // Load data on mount — from server or draft
  useEffect(() => {
    let isMounted = true;
    const loadData = async () => {
      if (id) {
        setLoading(true);
        // Try loading from draft first (offline edits)
        const draft = loadDraft(id);
        let existing = null;
        let confirmada = false;
        try {
          const r = await getTurnaroundById(id);
          existing = r.escala;
          confirmada = r.confirmada;
        } catch (err) {
          console.warn('Failed to fetch from server, will use draft if available:', err);
        }

        if (isMounted) {
          /*
           * El borrador gana si es más nuevo... salvo que esté vacío.
           *
           * Al recuperar datos desde OTRO dispositivo, el móvil seguía con su
           * borrador de antes —más reciente que la escala del servidor— y lo
           * enseñaba: salían las horas (que nunca se perdieron) pero no el
           * personal, los recuentos ni las observaciones recién recuperados.
           * Había que esperar a que el borrador caducara.
           *
           * Un borrador es trabajo a medias: puede tener MÁS que el servidor,
           * nunca dos tipos de dato MENOS. Si los tiene, está desfasado y
           * manda el servidor.
           */
          const delBorrador = mandaElBorrador(
            draft && { times: draft.times, fieldValues: draft.fieldValues as FotoEscala['fieldValues'], observations: draft.observations ?? '', savedAt: draft.savedAt },
            existing && { times: existing.times, fieldValues: existing.fieldValues as FotoEscala['fieldValues'], observations: existing.observations ?? '', updatedAt: existing.updatedAt.getTime() },
          );
          if (draft && !delBorrador && existing) {
            console.warn('[escala] borrador desfasado: manda la copia del servidor');
            try { clearDraft(id); } catch { /* da igual */ }
          }

          /*
           * QUIÉN GANÓ AL ABRIR, ESCRITO EN EL DIARIO.
           *
           * El 22/12/2026 saltó dos veces «el guardado automático borraría
           * observaciones», en la W61701 y en la A3700, las dos justo después
           * de un guardado abortado. La protección hizo su trabajo —no se
           * perdió nada— pero el autoguardado se quedó apagado el resto de la
           * escala, y del diario NO se puede saber por qué la pantalla estaba
           * sin observaciones: si las borró el agente o si lo que se pintó fue
           * un borrador viejo que no las tenía.
           *
           * Son dos cosas muy distintas y llevan a arreglos opuestos, así que
           * aquí se apunta la decisión con sus números en vez de adivinarla
           * después. Si gana el borrador y además le falta algo que el
           * servidor sí tiene, eso es lo que hay que mirar.
           */
          if (draft && existing) {
            const faltan = tiposQueSeVacian(
              { times: existing.times, fieldValues: existing.fieldValues as FotoEscala['fieldValues'], observations: existing.observations ?? '' },
              { times: draft.times, fieldValues: draft.fieldValues as FotoEscala['fieldValues'], observations: draft.observations ?? '' },
            );
            const desfase = Math.round((draft.savedAt - existing.updatedAt.getTime()) / 1000);
            anotar('guardado',
              `al abrir manda ${delBorrador ? 'el borrador del móvil' : 'la copia del servidor'}` +
                ` (borrador ${desfase >= 0 ? `${desfase} s más nuevo` : `${-desfase} s más viejo`})` +
                (faltan.length ? `; al borrador le falta: ${faltan.join(', ')}` : '; no le falta nada'));
          }

          // Use draft if it's newer than server data, or if server is unavailable
          if (delBorrador) {
            // Un borrador son cambios de ESTE móvil que no se confirmaron: se
            // enseñan, pero no se suben solos.
            vinoDeBorrador.current = true;
            setSinConfirmar(true);
            applyDraft(draft);
          } else if (existing) {
            setFlightNumber(existing.flightNumber);
            setDate(existing.date);
            setAirline(existing.airline);
            setTimes(existing.times);
            // Escalas antiguas guardaban el parking en remoteLocation cuando
            // estaban marcadas como remotas (tango quedaba a null).
            setTango(existing.times.tango || existing.times.remoteLocation || '');
            setIsRemote(existing.times.isRemote || false);
            setRemoteLocation(existing.times.remoteLocation || '');
            setAircraftModel(existing.times.aircraftModel || '');
            setMatricula(existing.times.matricula || '');
            setSoloLlegada(existing.times.soloLlegada || false);
            setSoloSalida(existing.times.soloSalida || false);
            setPushBack(existing.times.pushBack || false);
            setDepartureTime(existing.times.departureTime || null);
            setDepartureFlightNumber(existing.times.departureFlightNumber || '');
            setFieldValues(existing.fieldValues);
            setObservations(existing.observations || '');
            // Backward compat: migrate loadingSheetUrl to loadingSheetUrls
            const existingLsUrls = existing.times.loadingSheetUrls || [];
            if (existingLsUrls.length === 0 && existing.times.loadingSheetUrl) {
              setLoadingSheetUrls([existing.times.loadingSheetUrl]);
            } else {
              setLoadingSheetUrls(existingLsUrls);
            }
            // Backward compat: migrate fileUrl to fileUrls
            const existingFileUrls = existing.times.fileUrls || [];
            if (existingFileUrls.length === 0 && existing.times.fileUrl) {
              setFileUrls([existing.times.fileUrl]);
            } else {
              setFileUrls(existingFileUrls);
            }
            setObservationPhotos(existing.times.observationPhotos || []);
            setIncidentReport(existing.times.incidentReport || null);
            setEquipmentSelections(existing.times.equipment || []);
            setPersonal(existing.times.personal || []);
            setBodegasData(existing.times.bodegasData || { f1: '', f2: '', f3: '', a1: '', a2: '', a3: '' });
            // Hydrate ARION-derived info from saved record (will be refreshed if scheduled_flights still has data)
            setOriginStation((existing.times as any).originStation ?? null);
            setDestStation((existing.times as any).destStation ?? null);
            setHomeStation((existing.times as any).homeStation ?? null);
            setLdmRaw((existing.times as any).ldmRaw ?? null);
            setAirlineLogo((existing.times as any).airlineLogo ?? null);
            setBaggageBelt((existing.times as any).baggageBelt ?? null);
            setScheduledArrival((existing.times as any).scheduledArrival ?? null);
            setScheduledEta((existing.times as any).scheduledEta ?? null);
            setScheduledStd((existing.times as any).scheduledStd ?? null);
            setScheduledEtd((existing.times as any).scheduledEtd ?? null);
            setLastSaved(existing.updatedAt);
            // Si el servidor no ha contestado, esto puede ser una copia vieja.
            if (!confirmada) setSinConfirmar(true);
            // Sólo vale de testigo lo que el servidor ha confirmado.
            if (confirmada) {
              horasEnServidor.current = existing.times;
              fotoEnServidor.current = {
                times: existing.times,
                fieldValues: existing.fieldValues as FotoEscala['fieldValues'],
                observations: existing.observations ?? '',
              };
            }
          } else if (draft) {
            applyDraft(draft);
            toast({
              title: 'Hay cambios sin guardar en este móvil',
              description: 'Revisa que esté todo y pulsa Guardar para subirlos.',
            });
          } else {
            toast({ title: 'Error', description: 'No se encontró la escala', variant: 'destructive' });
            navigate('/');
          }
          setLoading(false);
          // Mark initial load complete after a tick
          setTimeout(() => { isInitialLoad.current = false; }, 500);
        }
      } else {
        // New turnaround — always start fresh
        clearDraft();
        isInitialLoad.current = false;
      }
    };
    loadData();
    return () => { isMounted = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const applyDraft = (draft: TurnaroundDraft) => {
    setFlightNumber(draft.flightNumber);
    setDate(new Date(draft.date));
    setAirline(draft.airline);
    setAircraftModel(draft.aircraftModel || '');
    setMatricula(draft.matricula || '');
    setSoloLlegada(draft.soloLlegada || false);
    setSoloSalida(draft.soloSalida || false);
    setPushBack(draft.times?.pushBack || false);
    setDepartureTime(draft.times?.departureTime || null);
    setDepartureFlightNumber(draft.times?.departureFlightNumber || '');
    setTimes(draft.times);
    setTango(draft.tango);
    setIsRemote(draft.isRemote);
    setRemoteLocation(draft.remoteLocation);
    setFieldValues(draft.fieldValues);
    setObservations(draft.observations);
    setStep(draft.step);
    // Restore fields stored inside times that have separate state
    if (draft.times) {
      const t = draft.times;
      const lsUrls = t.loadingSheetUrls || [];
      setLoadingSheetUrls(lsUrls.length === 0 && t.loadingSheetUrl ? [t.loadingSheetUrl] : lsUrls);
      const fUrls = t.fileUrls || [];
      setFileUrls(fUrls.length === 0 && t.fileUrl ? [t.fileUrl] : fUrls);
      setObservationPhotos(t.observationPhotos || []);
      setIncidentReport(t.incidentReport || null);
      setEquipmentSelections(t.equipment || []);
      setPersonal(t.personal || []);
      setBodegasData(t.bodegasData || { f1: '', f2: '', f3: '', a1: '', a2: '', a3: '' });
    }
  };

  useEffect(() => {
    setErrors(validateTimes(times));
  }, [times]);

  /**
   * `extra` sirve para guardar un dato recién escrito sin esperar a que React
   * actualice el estado: al guardar el informe desde su diálogo hay que
   * mandarlo YA, y `incidentReport` todavía valdría lo de antes.
   */
  const getTimesWithFlightInfo = useCallback((extra?: Partial<TurnaroundTimes>): TurnaroundTimes => ({
    ...times,
    // El parking se guarda siempre, sea remoto o de terminal: es el mismo dato
    // de ARION (T14 / 14) y antes se perdía al marcar "En Remoto".
    tango: tango || null,
    isRemote,
    remoteLocation: isRemote ? (tango || remoteLocation || null) : null,
    aircraftModel: aircraftModel || null,
    matricula: matricula || null,
    soloLlegada,
    soloSalida,
    pushBack,
    departureTime,
    departureFlightNumber: departureFlightNumber || null,
    loadingSheetUrl: loadingSheetUrls[0] || null,
    loadingSheetUrls,
    fileUrl: fileUrls[0] || null,
    fileUrls,
    observationPhotos,
    incidentReport,
    equipment: equipmentSelections,
    personal,
    bodegasData,
    // ARION-derived info (persisted with the turnaround so it survives in PDFs/offline)
    originStation: originStation || null,
    destStation: destStation || null,
    homeStation: homeStation || null,
    ldmRaw: ldmRaw || null,
    airlineLogo: airlineLogo || null,
    baggageBelt: baggageBelt || null,
    scheduledArrival: scheduledArrival || (times as any).scheduledArrival || null,
    scheduledEta: scheduledEta || (times as any).scheduledEta || null,
    scheduledStd: scheduledStd || (times as any).scheduledStd || null,
    scheduledEtd: scheduledEtd || (times as any).scheduledEtd || null,
    // CPM snapshot survives in 'times' (set by AirlineTimesBlock when CPM is opened)
    cpmRawLines: (times as any).cpmRawLines ?? null,
    ...extra,
  }), [times, tango, isRemote, remoteLocation, aircraftModel, matricula, soloLlegada, soloSalida, pushBack, departureTime, departureFlightNumber, loadingSheetUrls, fileUrls, observationPhotos, incidentReport, equipmentSelections, personal, bodegasData, originStation, destStation, homeStation, ldmRaw, airlineLogo, baggageBelt, scheduledArrival, scheduledEta, scheduledStd, scheduledEtd]);

  // --- Build current draft snapshot ---
  const buildDraft = useCallback((): TurnaroundDraft => ({
    turnaroundId: id,
    flightNumber,
    date: date.toISOString(),
    airline: selectedAirline,
    aircraftModel,
    times: getTimesWithFlightInfo(),
    fieldValues,
    observations,
    tango,
    matricula,
    isRemote,
    soloLlegada,
    soloSalida,
    remoteLocation,
    step,
    savedAt: Date.now(),
  }), [id, flightNumber, date, selectedAirline, aircraftModel, getTimesWithFlightInfo, fieldValues, observations, tango, matricula, isRemote, soloLlegada, soloSalida, remoteLocation, step]);

  /**
   * Escribe el borrador en el móvil. Si no cabe se avisa UNA vez y bien claro:
   * hasta ahora fallaba en silencio y el usuario seguía apuntando horas que no
   * quedaban respaldadas en ningún sitio.
   */
  const flushDraft = useCallback(() => {
    if (isInitialLoad.current || savedAndNavigating.current) return;
    let ok = false;
    try { ok = saveDraft(buildDraft()); } catch { ok = false; }
    if (!ok && !draftWarned.current) {
      draftWarned.current = true;
      toast({
        title: '⚠️ El móvil no puede guardar el borrador',
        description: 'Almacenamiento lleno. Pulsa Guardar ahora para no perder lo apuntado.',
        variant: 'destructive',
      });
    }
    if (ok) draftWarned.current = false;
  }, [buildDraft]);

  // --- Auto-save: save draft to localStorage on any change ---
  useEffect(() => {
    if (isInitialLoad.current || savedAndNavigating.current) return;
    hasUnsavedChanges.current = true;
    // Hay cambios nuevos: lo que decía el botón ya no es verdad.
    setGuardado(null);

    // Borrador local con retardo. Antes se serializaba la escala ENTERA a
    // localStorage en cada pulsación de tecla; es una escritura síncrona que
    // bloquea el hilo de la pantalla y en el móvil se notaba como tirones y
    // como que el cursor del campo se quedaba colgado. El respaldo real ante
    // un cierre inesperado lo da el flush de `pagehide`/`visibilitychange`.
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = setTimeout(() => { flushDraft(); }, DRAFT_DELAY);

    // Debounced server save (only in step 2, editing mode, online)
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);

    /*
     * El guardado automático se queda parado mientras la escala no esté
     * contrastada con el servidor. Subir sola una copia que no se ha podido
     * comprobar es justo lo que borró las horas de la AZ058.
     *
     * OJO: esto NO puede durar todo el turno. El 11/11/2026, con cobertura
     * mala a ratos, una escala se abrió sin poder comprobarse y se quedó así
     * horas: no se guardó sola ni una vez y el borrador acabó siendo la única
     * copia. Por eso el efecto de abajo reintenta la comprobación cada poco y
     * en cuanto el servidor contesta se reanuda el guardado normal.
     */
    if (isEditing && step === 2 && !sinConfirmar) {
      autoSaveTimer.current = setTimeout(() => {
        autoSaveToServer();
      }, AUTOSAVE_DELAY);
    }

    return () => {
      if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
      if (draftTimer.current) clearTimeout(draftTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flightNumber, date, airline, aircraftModel, times, fieldValues, observations, tango, matricula, isRemote, remoteLocation, pushBack, departureTime, departureFlightNumber, loadingSheetUrls, fileUrls, observationPhotos, incidentReport, equipmentSelections, personal, bodegasData, originStation, destStation, homeStation, ldmRaw, airlineLogo, baggageBelt, scheduledArrival, scheduledEta, scheduledStd, scheduledEtd]);

  /*
   * Guardado inmediato en cuanto cambian los adjuntos.
   *
   * La URL de un archivo sólo existe en memoria hasta que hay un guardado. Con
   * el autoguardado normal (3 s) bastaba con que la escala se recargara antes
   * para perderla: un adjunto real se perdió así porque el siguiente guardado
   * llegó 29 minutos más tarde. Las fotos de esa misma escala sobrevivieron
   * porque se guardó 5 segundos después.
   */
  const adjuntos = `${loadingSheetUrls.join('|')}#${fileUrls.join('|')}#${observationPhotos.join('|')}`;
  useEffect(() => {
    if (isInitialLoad.current || savedAndNavigating.current) return;
    flushDraft();
    /*
     * Aquí se perdieron las horas de la AZ058 del 5/11.
     *
     * Al pulsar "Recuperar archivos" cambia la lista de adjuntos y esto subía
     * la escala ENTERA al instante. Como esa escala se había abierto con una
     * copia que el servidor no había confirmado —y por tanto sin horas—, el
     * guardado se llevó por delante las que sí estaban arriba. Quedó sólo la
     * hoja de carga, que es justo lo que acababa de recuperarse.
     *
     * Mientras no esté contrastada, el adjunto se queda en el borrador del
     * móvil y sube cuando el operario pulse Guardar.
     */
    if (isEditing && !sinConfirmar) autoSaveToServer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adjuntos]);

  /**
   * Reintenta contrastar la escala con el servidor mientras no se haya podido.
   *
   * Sin esto, un único fallo de red al abrir dejaba la escala sin guardado
   * automático durante todo el turno. Con cobertura intermitente basta con
   * que el servidor conteste una vez para volver a la normalidad.
   */
  useEffect(() => {
    if (!isEditing || !id || !sinConfirmar) return;
    let cancelado = false;

    const comprobar = async () => {
      /*
       * Se intenta aunque el vigilante diga que no hay servidor.
       *
       * Antes se exigía `isBackendReachable()`, de modo que la recuperación
       * dependía de que OTRO mecanismo acertara: si el vigilante se quedaba
       * en «sin servidor» por un falso negativo, esta escala no se volvía a
       * comprobar en todo el turno y el autoguardado seguía apagado. La
       * petición de aquí abajo es la prueba de verdad; lo único que se mira
       * es que el móvil tenga red, porque sin eso no hay nada que intentar.
       */
      if (cancelado) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      try {
        const r = await getTurnaroundById(id);
        if (cancelado || !r.confirmada || !r.escala) return;
        // Ya se sabe qué hay arriba: el guardado automático puede reanudarse
        // con la red de seguridad de revisarGuardado puesta.
        horasEnServidor.current = r.escala.times;
        fotoEnServidor.current = {
          times: r.escala.times,
          fieldValues: r.escala.fieldValues as FotoEscala['fieldValues'],
          observations: r.escala.observations ?? '',
        };
        setSinConfirmar(false);
      } catch {
        // Sigue sin haber servidor; se reintenta en el siguiente aviso.
      }
    };

    comprobar();
    const t = setInterval(comprobar, 20_000);
    window.addEventListener('online', comprobar);
    document.addEventListener('visibilitychange', comprobar);
    return () => {
      cancelado = true;
      clearInterval(t);
      window.removeEventListener('online', comprobar);
      document.removeEventListener('visibilitychange', comprobar);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditing, id, sinConfirmar]);

  /*
   * Registro meteorológico de la escala.
   *
   * Se anota desde que se ponen calzos de llegada, con lo que la app ya tiene
   * cargado, y se va completando sola. No depende de haber cobertura justo al
   * cerrar, que en rampa es pedirle mucho a la suerte.
   */
  useRegistroMeteo({
    activo: isEditing,
    fecha: date instanceof Date ? date : new Date(date),
    times: times as unknown as Record<string, unknown>,
    setTimes: setTimes as unknown as (f: (t: Record<string, unknown>) => Record<string, unknown>) => void,
  });

  // --- Lifecycle safety net: flush draft before iOS suspends/kills the WebView ---
  useEffect(() => {
    const onVisibility = () => { if (document.visibilityState === 'hidden') flushDraft(); };
    window.addEventListener('pagehide', flushDraft);
    window.addEventListener('beforeunload', flushDraft);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushDraft);
      window.removeEventListener('beforeunload', flushDraft);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [flushDraft]);

  /*
   * El diario se manda solo al apuntar una hora de calzos.
   *
   * Temporal, para la temporada de las fases 3 a 5 (ver `diarioAlCalzar.ts`).
   * Toda la decisión está allí y está probada; aquí sólo se le cuenta qué
   * valor tenía la hora y cuál tiene ahora.
   *
   * LA PRIMERA PASADA NO MANDA NADA, SÓLO SE ENTERA DE CÓMO ESTABA LA ESCALA.
   *
   * Si no, abrir una escala ya calzada contaría como calzar: pasaría de
   * «nada» a «10:25» en el primer render y mandaría un reporte por cada vez
   * que alguien la abre. Una escala terminada se abre muchas veces.
   *
   * Y por eso espera a `loading`: mientras la escala se está trayendo, las
   * horas están vacías. Sin esperar, la propia carga sería el salto de
   * «nada» a «10:25», que es justo lo que no se quiere contar.
   */
  const calzosComoEstaban = useRef<Record<string, unknown> | null>(null);
  useEffect(() => {
    if (!isEditing || !id || loading) return;
    const ahora: Record<string, unknown> = {};
    for (const clave of Object.keys(CALZOS)) {
      ahora[clave] = (times as unknown as Record<string, unknown>)[clave];
    }
    const antes = calzosComoEstaban.current;
    calzosComoEstaban.current = ahora;
    if (!antes) return;

    for (const clave of Object.keys(CALZOS)) {
      diarioAlCalzar(
        { id: quienFirma() ?? '', email: null },
        id, clave, antes[clave], ahora[clave],
        flightNumber || '(sin vuelo)',
      );
    }
  }, [isEditing, id, loading, times, flightNumber]);

  const autoSaveToServer = useCallback(async () => {
    if (!isEditing || !id || !flightNumber.trim()) return;

    const finalTimes = getTimesWithFlightInfo();

    /*
     * Un guardado automático no borra nunca. Nadie le ha dicho a la app que
     * suba esto: si lo que va a escribir hace desaparecer horas que ya estaban
     * en el servidor, es un fallo de la app, no una corrección del operario.
     * Se queda parado y se avisa; el borrador del móvil sigue guardándose.
     */
    const safeDate = date instanceof Date ? date : new Date(date);
    const safeFvs: FieldValue[] = fieldValues.map(fv => ({
      ...fv,
      updatedAt: fv.updatedAt instanceof Date ? fv.updatedAt : new Date(fv.updatedAt),
    }));

    const vaciados = tiposQueSeVacian(fotoEnServidor.current, {
      times: finalTimes,
      fieldValues: fieldValues as FotoEscala['fieldValues'],
      observations: observations.trim(),
    });
    const veredicto = revisarGuardado(horasEnServidor.current, finalTimes);
    if (veredicto.peligroso || vaciados.length > 0) {
      console.error('Guardado automático detenido: borraría',
        [...veredicto.perdidos, ...vaciados].join(', '),
        // De dónde salió lo que hay en pantalla. Con esto y la línea de «al
        // abrir manda», el diario cuenta la historia entera sin preguntar.
        `(la pantalla se abrió con ${vinoDeBorrador.current ? 'el borrador del móvil' : 'la copia del servidor'})`);
      setBorradoDetenido(true);
      /*
       * PERO EL REGISTRO SE ANOTA IGUAL.
       *
       * El 22/12/2026, en la A3700 y la W61701, la protección saltó a media
       * mañana y a partir de ahí no subió nada: ni la escala ni el registro,
       * porque `anotarBloques` sólo corría después de un guardado con éxito.
       * El agente siguió apuntando horas durante dos horas y ninguna llegó a
       * ninguna parte.
       *
       * Y no tenía por qué: `anotaciones` sólo añade filas, nunca borra
       * ninguna ni pisa un valor. Por construcción no puede causar el daño
       * del que esta protección defiende. Al revés: es lo único que permitió
       * recuperar el texto borrado de la W61701.
       *
       * O sea que la protección hace lo que debe —no escribir encima de la
       * escala— y el registro hace lo suyo: dejar constancia de lo que se
       * tecleó, incluido el borrado, con su hora y su autor.
       */
      anotarBloques(id, safeFvs, finalTimes);
      toast({
        title: 'Guardado automático detenido',
        description: vaciados.length > 0
          ? `Este cambio dejaría sin nada: ${vaciados.join(', ')}. No se ha subido.`
          : `Este cambio borraría ${veredicto.perdidos.length} datos ya guardados. Revisa la escala antes de guardar.`,
        variant: 'destructive',
      });
      return;
    }
    /*
     * Y si ya no borraría nada, el aviso se va.
     *
     * `setBorradoDetenido(true)` no tenía vuelta: el cartel rojo se quedaba
     * puesto el resto de la escala aunque el conflicto estuviera resuelto
     * —confirmando el guardado a mano, o escribiendo de nuevo lo borrado—, y
     * el agente no tenía forma de saber si seguía subiendo o no. Se apaga
     * aquí, que es el único sitio donde consta que la pantalla ya no destruye
     * nada: lo decide la comprobación de arriba, no un botón.
     */
    setBorradoDetenido(false);
    const fieldValuesForDb = safeFvs.map(fv => ({
      fieldDefinitionId: fv.fieldDefinitionId,
      value: fv.value,
      previousValue: fv.previousValue,
      nilSetAt: fv.nilSetAt,
      updatedAt: fv.updatedAt.toISOString(),
      updatedBy: fv.updatedBy,
    }));

    if (isOnline) {
      try {
        await updateTurnaround(id, flightNumber, safeDate, selectedAirline, finalTimes, safeFvs, observations.trim());
        horasEnServidor.current = finalTimes;
        setLastSaved(new Date());
        hasUnsavedChanges.current = false;
        anotarBloques(id, safeFvs, finalTimes);
        // Don't clear draft on auto-save; keep as safety net until explicit manual save
      } catch (err) {
        console.warn('Auto-save to server failed, queuing offline:', err);
        enqueue({
          type: 'update',
          turnaroundId: id,
          data: {
            flightNumber,
            date: safeDate.toISOString().split('T')[0],
            airline: selectedAirline,
            times: finalTimes,
            fieldValues: fieldValuesForDb,
            observations,
          },
        });
      }
    } else {
      // Offline: enqueue for later sync
      enqueue({
        type: 'update',
        turnaroundId: id,
        data: {
          flightNumber,
          date: safeDate.toISOString().split('T')[0],
          airline: selectedAirline,
          times: finalTimes,
          fieldValues: fieldValuesForDb,
          observations,
        },
      });
      setLastSaved(new Date());
      hasUnsavedChanges.current = false;
    }
  }, [id, flightNumber, date, airline, fieldValues, observations, isEditing, isOnline, getTimesWithFlightInfo, updateTurnaround, enqueue]);

  /**
   * Hace falta un número de vuelo, pero sirve el de salida: hay escalas en
   * las que sólo se hace la salida y el de llegada no se conoce. Exigir el de
   * llegada dejaba la escala bloqueada después de haberse autocompletado
   * entera con el número de salida.
   */
  const faltaNumeroDeVuelo = useCallback(() => !hayNumeroDeVuelo({
    flightNumber,
    departureFlightNumber,
    prefijo: getAirlinePrefix(selectedAirline),
    airline,
  }), [flightNumber, departureFlightNumber, selectedAirline, airline]);

  const avisoSinNumero = () => toast({
    title: 'Campo requerido',
    description: 'Escribe el número de vuelo, el de llegada o el de salida.',
    variant: 'destructive',
  });

  const handleContinue = () => {
    if (faltaNumeroDeVuelo()) {
      avisoSinNumero();
      return;
    }
    setStep(2);
  };

  const handleSave = useCallback(async (extra?: Partial<TurnaroundTimes>, borradoAceptado?: boolean) => {
    if (faltaNumeroDeVuelo()) {
      avisoSinNumero();
      return;
    }

    /*
     * Con una subida a medias se AVISA, pero se guarda.
     *
     * Durante dos años esto hacía `return`: Guardar no funcionaba mientras
     * quedara un adjunto en camino, «para no dejar la foto fuera de la
     * escala». El 21/12/2026, con dos fotos abortadas por la cobertura de
     * plataforma, el agente se quedó sin poder guardar y dejó la escala
     * abierta a propósito, fiándose de la copia del móvil. Tenía razón, y
     * eso es justo lo que delata el fallo: el motivo del bloqueo ya no era
     * cierto.
     *
     * No lo era porque más arriba hay un efecto que guarda la escala ENTERA
     * en cuanto cambia la lista de adjuntos. O sea: cuando la subida termina,
     * la foto entra sola, se haya guardado antes o no. Y si no termina, el
     * archivo está en el borrador del móvil y en IndexedDB, y vuelve con
     * «Recuperar archivos».
     *
     * Así que el bloqueo no protegía la foto —ya estaba protegida por otras
     * tres vías— y en cambio sí costaba lo único que no se recupera: las
     * horas de una escala en puerta.
     */
    if (uploadsInFlight > 0) {
      anotar(
        'guardado',
        `Se guarda con ${uploadsInFlight} subida(s) a medias: el adjunto entra solo al terminar`,
      );
      toast({
        title: `Se guarda, y ${uploadsInFlight} archivo(s) siguen subiendo`,
        description:
          'Entran solos en la escala en cuanto terminen. Si falla la subida, el archivo sigue en el móvil: «Recuperar archivos».',
      });
    }

    /*
     * Guardar a mano sí puede borrar —el operario corrige lo que apuntó mal—,
     * pero no media escala de golpe sin decirlo. A partir de tres datos se
     * para y se pregunta: si es un fallo de la app, aquí se corta.
     */
    if (!borradoAceptado) {
      const propuesta = getTimesWithFlightInfo(extra);
      const vaciados = tiposQueSeVacian(fotoEnServidor.current, {
        times: propuesta,
        fieldValues: fieldValues as FotoEscala['fieldValues'],
        observations: observations.trim(),
      });
      const veredicto = revisarGuardado(horasEnServidor.current, propuesta);
      if (veredicto.peligroso || vaciados.length > 0) {
        setAvisoBorrado({ perdidos: [...veredicto.perdidos, ...vaciados], extra });
        return;
      }
    }

    setBorradoDetenido(false);

    /*
     * Lo primero: dejarlo a salvo en el móvil y DECIRLO YA.
     *
     * Antes se esperaba a que la subida terminara para confirmar nada. Con
     * mala cobertura eso son hasta 20 segundos (el tope de las peticiones)
     * mirando un botón que no reacciona: el 30/11/2026 hubo siete guardados
     * abortados así, y el agente lo vivió como que la app no respondía.
     *
     * Y es que no hacía falta esperar: en cuanto el borrador está escrito, lo
     * apuntado está a salvo aunque se cierre la app o se acabe la batería. Se
     * confirma eso al instante, y cuando la subida llega el botón pasa a
     * verde. Si no llega, se queda en ámbar, que es la verdad.
     */
    flushDraft();
    marcarGuardado('movil');

    setSaving(true);
    try {
      const finalTimes = getTimesWithFlightInfo(extra);
      const safeDate = date instanceof Date ? date : new Date(date);
      const safeFvs: FieldValue[] = fieldValues.map(fv => ({
        ...fv,
        updatedAt: fv.updatedAt instanceof Date ? fv.updatedAt : new Date(fv.updatedAt),
      }));
      const fieldValuesForDb = safeFvs.map(fv => ({
        fieldDefinitionId: fv.fieldDefinitionId,
        value: fv.value,
        previousValue: fv.previousValue,
        nilSetAt: fv.nilSetAt,
        updatedAt: fv.updatedAt.toISOString(),
        updatedBy: fv.updatedBy,
      }));

      // Always write locally first (createTurnaround/updateTurnaround already do this).
      // Then, if offline OR server call fails, enqueue for background sync.
      try {
        if (isEditing && id) {
          await updateTurnaround(id, flightNumber, safeDate, selectedAirline, finalTimes, safeFvs, observations.trim());
          horasEnServidor.current = finalTimes;
          fotoEnServidor.current = {
            times: finalTimes, fieldValues: safeFvs, observations: observations.trim(),
          };
          if (!isOnline) {
            enqueue({
              type: 'update',
              turnaroundId: id,
              data: {
                flightNumber,
                date: safeDate.toISOString().split('T')[0],
                airline: selectedAirline,
                times: finalTimes,
                fieldValues: fieldValuesForDb,
                observations,
              },
            });
            toast({ title: '📱 Guardado localmente', description: 'Se sincronizará al volver online' });
            // También cuenta como guardado para quien pulsa: queda a salvo en
            // el móvil y se envía solo. Lo que cambia lo cuenta el botón.
            marcarGuardado('movil');
          } else {
            setLastSaved(new Date());
            clearDraft(id);
            setSinConfirmar(false);
            marcarGuardado('servidor');
            anotarBloques(id, safeFvs, finalTimes);
          }
        } else {
          const created = await createTurnaround(flightNumber, safeDate, selectedAirline, finalTimes, safeFvs, observations.trim());
          if (!isOnline && created) {
            enqueue({
              type: 'create',
              turnaroundId: created.id, // local UUID for remap on sync
              data: {
                flightNumber,
                date: safeDate.toISOString().split('T')[0],
                airline: selectedAirline,
                times: finalTimes,
                fieldValues: fieldValuesForDb,
                observations,
              },
            });
            toast({ title: '📱 Guardado localmente', description: 'Se sincronizará al volver online' });
          }
          clearDraft();
          savedAndNavigating.current = true;
          if (created) {
            anotarBloques(created.id, safeFvs, finalTimes);
            navigate(`/turnaround/${created.id}`, { replace: true });
          } else {
            navigate('/', { replace: true });
          }
        }
      } catch (err) {
        console.error('Error saving:', err);
        /*
         * Network/RLS error — fall back to queue so nothing is lost.
         *
         * OJO CON EL IDENTIFICADOR. Al crear una escala nueva no hay `id` en
         * la ruta todavía, así que aquí iba `turnaroundId: id` = undefined, y
         * la cola insertaba SIN identificador: el servidor inventaba otro y
         * nacía una escala duplicada. Es lo que pasó el 17/12/2026 con la
         * W47546 y la TO4638, con 10 y 25 segundos entre las dos filas.
         *
         * `createTurnaround` ya genera el identificador antes de hablar con
         * el servidor y lo manda dentro del fallo justo para esto.
         */
        const idCreada = idDelFallo(err);
        enqueue({
          type: isEditing ? 'update' : 'create',
          turnaroundId: id ?? idCreada,
          data: {
            flightNumber,
            date: safeDate.toISOString().split('T')[0],
            airline: selectedAirline,
            times: finalTimes,
            fieldValues: fieldValuesForDb,
            observations,
          },
        });
        toast({ title: '📱 Guardado localmente', description: 'Se reintentará automáticamente' });
        /*
         * Esto faltaba. Si el guardado fallaba y caía a la cola, el botón no
         * decía absolutamente nada: ni verde, ni texto. Desde fuera, pulsar
         * Guardar «no hacía nada», cuando en realidad el trabajo estaba a
         * salvo y esperando a subir.
         */
        marcarGuardado('movil');
        if (!isEditing) {
          clearDraft();
          savedAndNavigating.current = true;
          navigate('/', { replace: true });
        }
      }
    } catch (err) {
      console.error('Unexpected error in handleSave:', err);
      toast({ title: 'Error', description: 'Error inesperado al guardar', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  }, [faltaNumeroDeVuelo, flightNumber, date, airline, fieldValues, observations, isEditing, id, navigate, createTurnaround, updateTurnaround, getTimesWithFlightInfo, isOnline, enqueue]);

  // ---- Parking en vivo -------------------------------------------------
  // En LEMD el parking se asigna ~1 h antes del vuelo y puede cambiar hasta
  // minutos antes si el puesto está ocupado. Por eso la escala relee el
  // parking de ARION: a mano tocando el dato en la cabecera, y sola cada
  // pocos minutos mientras la escala del día está abierta.
  const { syncToday: syncArionToday } = useArionSync();
  const [parkingRefreshing, setParkingRefreshing] = useState(false);
  const [parkingChanged, setParkingChanged] = useState(false);
  const isToday = React.useMemo(() => {
    const now = new Date();
    return date.getFullYear() === now.getFullYear()
      && date.getMonth() === now.getMonth()
      && date.getDate() === now.getDate();
  }, [date]);

  // Parking que ARION propone y no coincide con el de la escala. No se aplica
  // solo: se enseña para que decida quien está en la pista.
  const [arionParking, setArionParking] = useState<string | null>(null);

  const applyParkingUpdate = useCallback((code: string) => {
    setTango(code);
    const remote = isRemoteParking(code);
    if (remote !== null) setIsRemote(remote);
    setParkingChanged(true);
    setArionParking(null);
    setTimeout(() => setParkingChanged(false), 6000);
  }, []);

  const dateISO = React.useMemo(() => {
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${mm}-${dd}`;
  }, [date]);

  const refreshParking = useCallback(async () => {
    const fn = flightNumber.trim();
    if (!fn) {
      toast({ title: 'Sin número de vuelo', description: 'La escala no tiene vuelo de llegada para consultar en ARION.' });
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast({ title: 'Sin conexión', description: 'El parking no se puede consultar ahora.', variant: 'destructive' });
      return;
    }
    setParkingRefreshing(true);
    try {
      // Primero se fuerza la sincronización con ARION para traer lo último,
      // y después se lee el parking ya actualizado.
      await syncArionToday();
      const code = await fetchParkingFromArion(fn, dateISO);
      if (!code) {
        toast({ title: 'ARION todavía no da parking', description: `El vuelo ${fn} aún no tiene puesto asignado.` });
        return;
      }
      if (code === tango.trim().toUpperCase()) {
        toast({ title: `Parking sin cambios: ${code}` });
        return;
      }
      // Consultar no es aceptar: si ya hay un parking puesto, se propone y se
      // cambia con un toque. Así ARION no puede llevarse por delante el puesto
      // real cuando el aeropuerto movió el avión y ARION no se enteró.
      if (tango.trim()) {
        setArionParking(code);
        toast({
          title: `ARION indica ${code}`,
          description: `La escala tiene ${tango.trim()}. Abajo puedes cambiarlo o mantener el tuyo.`,
        });
        return;
      }
      applyParkingUpdate(code);
      toast({
        title: `Parking asignado: ${code}`,
        description: isRemoteParking(code) ? 'Puesto remoto — la escala se ha marcado como remota.' : 'Puesto de terminal.',
      });
    } catch (err) {
      console.error('[parking] refresh error', err);
      toast({ title: 'Error', description: 'No se pudo actualizar el parking.', variant: 'destructive' });
    } finally {
      setParkingRefreshing(false);
    }
  }, [flightNumber, dateISO, tango, syncArionToday, applyParkingUpdate]);

  /*
   * Revisión automática del parking cada 5 min, sólo en escalas de hoy.
   *
   * Se para en cuanto hay una hora registrada: si el avión ya está recibido,
   * está en un puesto concreto y de ahí no se mueve. ARION, en cambio, sigue
   * publicando el puesto que le asignaron en su día aunque el aeropuerto lo
   * haya cambiado, y antes machacaba el parking real cada pocos minutos.
   *
   * Y aunque no esté fijada, esta comprobación ya nunca pisa un parking que
   * haya puesto una persona: si difiere, lo propone y decide quien está allí.
   */
  const parkingFijado = isParkingLocked(times);
  useEffect(() => {
    if (!isToday || !flightNumber.trim()) return;
    if (times.chocksOff || parkingFijado) return;
    let cancelled = false;
    const check = async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      try {
        const code = await fetchParkingFromArion(flightNumber.trim(), dateISO);
        if (cancelled || !code) return;
        const accion = decideParkingUpdate(code, tango, times);
        if (accion === 'ignore') return;
        if (accion === 'suggest') {
          setArionParking(code);
          return;
        }
        applyParkingUpdate(code);
        toast({
          title: `Parking asignado: ${code}`,
          description: isRemoteParking(code) ? 'Puesto remoto — la escala se ha marcado como remota.' : 'Puesto de terminal.',
        });
      } catch { /* silencioso: es una comprobación de fondo */ }
    };
    const interval = setInterval(check, 5 * 60 * 1000);
    return () => { cancelled = true; clearInterval(interval); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isToday, flightNumber, dateISO, tango, times.chocksOff, parkingFijado, applyParkingUpdate]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  // Step 1: Flight info
  if (step === 1) {
    return (
      <FlightInfoStep
        flightNumber={flightNumber}
        setFlightNumber={setFlightNumber}
        departureFlightNumber={departureFlightNumber}
        setDepartureFlightNumber={setDepartureFlightNumber}
        tango={tango}
        setTango={setTango}
        isRemote={isRemote}
        setIsRemote={setIsRemote}
        remoteLocation={remoteLocation}
        setRemoteLocation={setRemoteLocation}
        pushBack={pushBack}
        setPushBack={setPushBack}
        date={date}
        setDate={setDate}
        airline={airline}
        setAirline={setAirline}
        aircraftModel={aircraftModel}
        setAircraftModel={setAircraftModel}
        matricula={matricula}
        setMatricula={setMatricula}
        soloLlegada={soloLlegada}
        setSoloLlegada={setSoloLlegada}
        soloSalida={soloSalida}
        setSoloSalida={setSoloSalida}
        departureTime={departureTime}
        setDepartureTime={setDepartureTime}
        scheduledArrival={scheduledArrival}
        setScheduledArrival={setScheduledArrival}
        scheduledEta={scheduledEta}
        setScheduledEta={setScheduledEta}
        scheduledStd={scheduledStd}
        setScheduledStd={setScheduledStd}
        scheduledEtd={scheduledEtd}
        setScheduledEtd={setScheduledEtd}
        
        isEditing={isEditing}
        onContinue={handleContinue}
        onCancel={() => { clearDraft(); navigate('/'); }}
      />
    );
  }

  // Step 2: Operational
  const airlineInfo = AIRLINES.find(a => a.code === airline);


  const impersonated = getImpersonatedUser();
  const headerTopOffset = updateAvailable ? 40 : 0;
  const impersonationBarHeight = impersonated ? 36 : 0;

  return (
    // Columna flexible para que la barra de Guardar pueda ir pegada al final:
    // ver el comentario de `classic-save-bar` más abajo.
    <div className="min-h-screen flex flex-col bg-background">
      {impersonated && (
        <div
          className="sticky z-[60] bg-warning text-warning-foreground border-b-2 border-warning/60"
          style={{ top: headerTopOffset }}
        >
          <div className="container mx-auto px-4 py-1.5 flex items-center justify-between gap-2 text-xs sm:text-sm font-mono">
            <div className="flex items-center gap-2 min-w-0">
              <UserCircle2 className="h-4 w-4 shrink-0" />
              <span className="truncate">
                <span className="opacity-80 mr-1">Cuenta:</span>
                <span className="font-bold">{impersonated.email}</span>
              </span>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2 gap-1 bg-background/90 text-foreground hover:bg-background"
              onClick={() => { clearImpersonatedUser(); navigate('/admin'); }}
            >
              <ExitUserIcon className="h-3.5 w-3.5" />
              <span>Salir</span>
            </Button>
          </div>
        </div>
      )}
      <header
        className={cn("aero-flight-header sticky z-50 bg-card/95 backdrop-blur border-b-2 border-border")}
        style={{ top: headerTopOffset + impersonationBarHeight }}
      >
        <div className="container mx-auto px-4 py-3 space-y-2">
          {/* Top row: back button + save */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              {!isEditing && (
                <button
                  onClick={() => setStep(1)}
                  className="aero-header-action shrink-0 flex items-center justify-center h-9 w-9 rounded-lg border-2 bg-muted border-border text-foreground hover:bg-muted/80 transition-colors"
                  aria-label="Volver atrás"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
              )}
              {isEditing && (
                <button
                  onClick={() => navigate(-1)}
                  className="aero-header-action shrink-0 flex items-center justify-center h-9 w-9 rounded-lg border-2 bg-muted border-border text-foreground hover:bg-muted/80 transition-colors"
                  aria-label="Volver atrás"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
              )}
              {airlineLogo && (
                <img
                  src={airlineLogo}
                  alt={airlineInfo?.name ?? 'Airline logo'}
                  className="aero-airline-logo h-7 w-auto max-w-[64px] object-contain"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                />
              )}
            </div>

            {/* min-w-0 (y no shrink-0) para que este grupo pueda ceder ancho:
                con shrink-0 el contenido empujaba el botón Guardar fuera del
                padding del contenedor en pantallas de ~412px. */}
            <div className="flex min-w-0 items-center gap-1.5">
              <button
                onClick={() => setStep(1)}
                className="aero-header-action shrink-0 flex items-center justify-center h-9 w-9 rounded-lg border-2 bg-muted border-border text-foreground hover:bg-muted/80 transition-colors"
                title="Editar datos del vuelo"
                aria-label="Editar datos del vuelo"
              >
                <Pencil className="h-4 w-4" />
              </button>
              <WindAlertBadge className="h-9 min-w-9" />
              <ConnectionStatus
                isOnline={isOnline}
                syncing={syncing}
                pendingCount={pendingCount}
                lastSaved={lastSaved}
              />
              <Button
                ref={saveButtonRef}
                onClick={() => handleSave()}
                size="sm"
                className={cn(
                  'gap-1 shrink-0 h-9 px-2 text-xs transition-colors duration-200',
                  // Tope duro: pase lo que pase con el texto, no se come la fila.
                  'max-w-[9.5rem] overflow-hidden',
                  // El color dice dónde quedó: verde arriba, ámbar en el móvil.
                  guardado?.donde === 'servidor' && 'bg-emerald-600 hover:bg-emerald-600 text-white',
                  guardado?.donde === 'movil' && 'bg-amber-600 hover:bg-amber-600 text-white',
                )}
                disabled={saving}
                aria-label="Guardar"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {/*
                  El botón cuenta lo que pasó y se queda dicho.
                  Un parpadeo de segundo y pico no se ve con el avión delante:
                  el agente pulsaba, no veía nada y creía que no funcionaba.

                  PERO NO PUEDE CRECER. Esta fila ya echó una vez al botón de
                  Guardar fuera de la pantalla, y con el logo de la aerolínea
                  puesto va más justa todavía. Por eso la palabra desaparece
                  en pantallas estrechas y se queda sólo la hora con su color
                  —ámbar en el móvil, verde arriba—, y además el texto se
                  recorta antes que empujar a nadie.
                */}
                {/*
                  El RESULTADO manda sobre el «Guardando». En cuanto el dato
                  está en el móvil ya es verdad que está guardado, aunque la
                  subida siga en marcha: la rueda del icono dice que sigue
                  intentándolo, y el texto dice dónde está a salvo mientras
                  tanto. Esperar al servidor para decir algo era dejar al
                  agente mirando un botón mudo hasta veinte segundos.
                */}
                <span className="truncate">
                  {guardado ? (
                    <>
                      <span className="hidden min-[430px]:inline">
                        {guardado.donde === 'servidor' ? 'Guardado ' : 'En el móvil '}
                      </span>
                      {guardado.hora}
                    </>
                  ) : saving ? 'Guardando' : 'Guardar'}
                </span>
              </Button>
            </div>
          </div>

          {/*
            Datos de la escala. El reporte de fallo abre la fila por la
            izquierda: es la única acción que baja aquí, y va lejos de editar y
            viento —que están arriba a la derecha— para no provocar toques
            falsos al buscar esos dos.
            La fecha no se muestra: dentro de la escala ya se sabe qué día es.
          */}
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-semibold">
            <IssueReportButton
              turnaroundId={id}
              flightNumber={flightNumber}
              airlineName={airlineInfo?.name ?? String(airline || '')}
              aircraftModel={aircraftModel}
              date={date}
              matricula={matricula}
              tango={tango}
              isRemote={isRemote}
              remoteLocation={remoteLocation}
              departureTime={departureTime}
              className="h-6 w-6"
            />
            <span>{airlineInfo?.name}</span>
            <span>|</span>
            <span>{aircraftModel}</span>
            <span>|</span>
            <button
              type="button"
              onClick={refreshParking}
              disabled={parkingRefreshing}
              title="Tocar para consultar el parking en ARION"
              aria-label="Actualizar parking desde ARION"
              /*
               * El color va EN LÍNEA y no como clase.
               *
               * Es un <button>, y en la cabecera acababa pintado con el gris
               * apagado de `--muted-foreground` (contraste 3 sobre el azul,
               * ilegible al sol) mientras el resto de la fila iba en blanco.
               * Ni `text-foreground` ni ninguna clase lo corregían: la clase
               * no llegaba a aplicarse al botón. Heredando el color de la
               * cabecera queda igual que el texto que lo rodea, y además es
               * correcto en los cinco estilos sin fijar un blanco literal.
               * Medido: contraste 3 → 17,23.
               */
              style={{ color: 'inherit' }}
              className={cn(
                'inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold transition-colors',
                'hover:bg-muted active:scale-95 disabled:opacity-60',
                // En remoto el aviso lo da el fondo ámbar, no el color del
                // texto: así se distingue sin perder legibilidad.
                isRemote && 'bg-warning/25 ring-1 ring-warning/60',
                parkingChanged && 'ring-2 ring-green-500 bg-green-500/10'
              )}
            >
              {parkingRefreshing
                ? <Loader2 className="h-3 w-3 animate-spin" />
                : <RefreshCw className="h-3 w-3 opacity-80" />}
              {(tango || remoteLocation) || 'Parking'}
              {isRemote && (tango || remoteLocation) ? ' · Remoto' : ''}
            </button>
            {matricula && (
              <>
                <span>|</span>
                <span>{matricula}</span>
              </>
            )}
            {/* La barra separadora va DENTRO del bloque, no como elemento
                suelto: así viaja con la sala al pasar a la línea siguiente en
                vez de quedarse colgando al final de la anterior.
                Sin color propio: hereda el de la fila, que es el que mejor
                contrasta en cada estilo (blanco sobre la cabecera oscura). */}
            {formatBaggageBelt(baggageBelt) && (
              <span className="flex items-center gap-2 whitespace-nowrap">
                <span aria-hidden>|</span>
                <span className="flex items-center gap-1">
                  <Luggage className="h-3 w-3" />
                  {formatBaggageBelt(baggageBelt)}
                </span>
              </span>
            )}
            {/* Coordinador, detrás de la sala y la cinta. Se toca para
                escribirlo o corregirlo: tenía un campo propio en el bloque de
                llegada que ocupaba sitio en la zona de trabajo y, además,
                desaparecía en las escalas de sólo salida. Aquí está siempre, y
                se muestra aunque esté vacío o no habría dónde pulsar.
                La barra va dentro del bloque para que viaje con el nombre al
                saltar de línea, y el color se hereda de la fila. */}
            <span className="flex items-center gap-2 whitespace-nowrap">
              <span aria-hidden>|</span>
              <button
                type="button"
                onClick={() => { setCoordinadorBorrador(times.coordinator ?? ''); setShowCoordinador(true); }}
                style={{ color: 'inherit' }}
                className={cn(
                  'inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold transition-colors',
                  'hover:bg-muted active:scale-95',
                  !times.coordinator && 'opacity-70',
                )}
                title="Tocar para escribir el coordinador"
              >
                <UserRound className="h-3 w-3" />
                {times.coordinator || 'Coordinador'}
              </button>
            </span>
            {errors.length > 0 && (
              <>
                <span>|</span>
                <span className="flex items-center gap-1 text-warning">
                  <AlertTriangle className="h-3 w-3" />
                  {errors.length} aviso{errors.length > 1 ? 's' : ''}
                </span>
              </>
            )}

          </div>

          {/*
            Franja de avisos. Va DEBAJO de los datos del vuelo y a todo el
            ancho de la cabecera (de ahí los márgenes negativos, que anulan el
            padding del contenedor). Cuando no hay nada que avisar no se pinta
            y no ocupa altura ninguna.
          */}
          <BandaAvisos
            isOnline={isOnline}
            pendingCount={pendingCount}
            className="-mx-4 -mb-3 mt-1"
          />

          <div id="aero-flight-documents" className="aero-only" />

          {/* Flight route row: centered arrival/departure (temas dark/light/exterior) */}
          {(homeStation && (originStation || destStation)) && (
            <div className="classic-only sky-replaced flex items-center justify-center gap-3 text-xs font-semibold">
              {homeStation && originStation && (
                <span className="route-segment text-emerald-600 dark:text-emerald-400">
                  <Plane className="route-plane h-3 w-3" />
                  <span className="route-emoji">✈</span> {originStation} → {homeStation}
                </span>
              )}
              {homeStation && originStation && homeStation && destStation && (
                <span className="text-muted-foreground">|</span>
              )}
              {homeStation && destStation && (
                <span className="route-segment text-rose-600 dark:text-rose-400">
                  <Plane className="route-plane h-3 w-3" />
                  <span className="route-emoji">✈</span> {homeStation} → {destStation}
                </span>
              )}
            </div>
          )}

          {/* Flight route bar: tarjeta ancha LIS/MAD con avión animado (solo tema Sky) */}
          {homeStation && originStation && (
            <div className="route-sky-bar">
              <div className="route-sky-bar-row">
                <div>
                  <div className="route-sky-bar-code text-emerald-600 dark:text-emerald-400">{originStation}</div>
                  <div className="route-sky-bar-label">ORIGEN</div>
                </div>
                <div className="route-sky-bar-track">
                  <svg viewBox="0 0 200 28" preserveAspectRatio="none" className="w-full h-full absolute inset-0">
                    <line x1="4" y1="14" x2="196" y2="14" strokeWidth="2.5" className="route-sky-bar-line" />
                  </svg>
                  <Plane className="route-sky-bar-plane h-4 w-4 rotate-45" />
                </div>
                <div className="text-right">
                  <div className="route-sky-bar-code text-foreground">{homeStation}</div>
                  <div className="route-sky-bar-label">DESTINO</div>
                </div>
              </div>
            </div>
          )}
          {homeStation && destStation && (
            <div className="route-sky-bar">
              <div className="route-sky-bar-row">
                <div>
                  <div className="route-sky-bar-code text-foreground">{homeStation}</div>
                  <div className="route-sky-bar-label">ORIGEN</div>
                </div>
                <div className="route-sky-bar-track">
                  <svg viewBox="0 0 200 28" preserveAspectRatio="none" className="w-full h-full absolute inset-0">
                    <line x1="4" y1="14" x2="196" y2="14" strokeWidth="2.5" className="route-sky-bar-line" />
                  </svg>
                  <Plane className="route-sky-bar-plane h-4 w-4 rotate-45" />
                </div>
                <div className="text-right">
                  <div className="route-sky-bar-code text-rose-600 dark:text-rose-400">{destStation}</div>
                  <div className="route-sky-bar-label">DESTINO</div>
                </div>
              </div>
            </div>
          )}

        </div>
      </header>

      {/* `pb-28` reservaba hueco para la barra fija, que se superponía al
          contenido. Ahora la barra ocupa su propio sitio y sobra ese hueco. */}
      <main className="w-full flex-1 px-2 sm:px-4 py-6 space-y-6 pb-6">
        {/* ARION propone otro parking. Nunca se aplica solo: si el aeropuerto
            movió el avión, el que manda es quien está en la pista. */}
        {arionParking && (
          <div className="rounded-lg border-2 border-sky-500 bg-sky-500/15 p-3 text-sky-700 dark:text-sky-400">
            <p className="font-semibold">ARION indica el parking {arionParking}</p>
            <p className="text-sm opacity-90">
              La escala tiene {tango || remoteLocation || 'ninguno'}. Si el avión no se ha movido, ignóralo.
            </p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => applyParkingUpdate(arionParking)}
                className="flex-1 rounded-md border-2 border-current bg-background/60 py-2 font-semibold"
              >
                Cambiar a {arionParking}
              </button>
              <button
                type="button"
                onClick={() => setArionParking(null)}
                className="flex-1 rounded-md border border-current/40 py-2 font-medium"
              >
                Mantener el mío
              </button>
            </div>
          </div>
        )}

        {/* Adjuntos que se subieron pero no llegaron a quedar en la escala. */}
        {/* Datos recuperables de esta escala: lo ve quien la trabaja. */}
        {isEditing && (
          <RecuperarEnEscala
            turnaroundId={id}
            hayCambiosSinGuardar={hasUnsavedChanges.current}
            onAntesDeRecargar={() => {
              // La pantalla tiene los datos de ANTES de restaurar. Se corta
              // todo guardado y se marca como navegando, para que ni el
              // autoguardado ni el flush de salida los suban encima.
              savedAndNavigating.current = true;
              hasUnsavedChanges.current = false;
              if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
              if (draftTimer.current) clearTimeout(draftTimer.current);
              if (id) clearDraft(id);
            }}
          />
        )}

        {borradoDetenido && (
          <AvisoDestacado
            tono="alerta"
            icono={<AlertTriangle className="h-5 w-5" />}
            titulo="Guardado automático detenido"
          >
            Lo que hay en pantalla borraría horas que ya estaban guardadas, así que
            no se ha subido la escala: en el servidor siguen intactas. Si has sido tú
            quien las ha quitado, pulsa Guardar y confirma. <b>Lo que escribas se sigue
            apuntando en el registro</b>, con tu nombre y su hora, aunque este aviso
            esté puesto.
          </AvisoDestacado>
        )}

        {sinConfirmar && (
          <AvisoDestacado
            icono={<AlertTriangle className="h-5 w-5" />}
            titulo="Esta escala no se ha podido comprobar con el servidor"
          >
            {/*
              Lo PRIMERO, que lo escrito está a salvo.

              El texto anterior decía «no se guardará sola» y se quedaba ahí.
              En jornada real eso se leyó como «no se está guardando nada», y
              el agente siguió apuntando horas sin saber si las estaba
              perdiendo. Lo que no se hace es SUBIRLAS, que es otra cosa: el
              borrador del móvil se escribe igual, pase lo que pase.
            */}
            <b>Lo que escribas se está guardando en este móvil.</b> Lo que no se hace
            sola es subirlo: como no se ha podido leer lo que hay en el servidor,
            no se escribe encima a ciegas. Se sigue intentando solo; cuando
            vuelva la cobertura, pulsa Guardar y este aviso desaparecerá.
          </AvisoDestacado>
        )}

        <AttachmentRecovery
          turnaroundId={id}
          loadingSheetUrls={loadingSheetUrls}
          fileUrls={fileUrls}
          observationPhotos={observationPhotos}
          onRecover={(r) => {
            if (r.loadingSheetUrls.length) setLoadingSheetUrls(prev => [...prev, ...r.loadingSheetUrls]);
            if (r.fileUrls.length) setFileUrls(prev => [...prev, ...r.fileUrls]);
            if (r.observationPhotos.length) setObservationPhotos(prev => [...prev, ...r.observationPhotos]);
          }}
        />
        <div id="sec-tiempos" className="scroll-mt-48">
        <AirlineTimesBlock
          airline={selectedAirline}
          aircraftModel={aircraftModel}
          isRemote={isRemote}
          soloLlegada={soloLlegada}
          soloSalida={soloSalida}
          times={{ ...times, pushBack, departureFlightNumber: departureFlightNumber || null } as any}
          onChange={(newTimes: any) => {
            const { departureFlightNumber: dfn, ...rest } = newTimes || {};
            if (dfn !== undefined && (dfn || '') !== departureFlightNumber) {
              setDepartureFlightNumber(dfn || '');
            }
            setTimes(rest);
          }}
          errors={errors}
          departureTime={departureTime}
          onDepartureTimeChange={setDepartureTime}
          flightNumber={flightNumber}
          ldmRaw={ldmRaw}
          scheduledArrival={scheduledArrival}
          scheduledEta={scheduledEta}
          scheduledStd={scheduledStd}
          scheduledEtd={scheduledEtd}
          flightDate={date}
          originStation={originStation}
          destStation={destStation}
          homeStation={homeStation}
        />
        </div>

        <div id="sec-campos" className="scroll-mt-48 space-y-6">
        {(selectedAirline === 'AIR_CANADA' || selectedAirline === 'AIR_CANADA_CARGO') && (
          <AirCanadaCargoScanner
            /*
              En una escala de SÓLO SALIDA el número de llegada está vacío.
              Pasarlo vacío hacía que el escáner guardara con una clave en
              blanco y luego no encontrara nada: así se "perdieron" 22
              posiciones y el bulk de la AC835 del 12/11.
            */
            flightNumber={flightNumber || departureFlightNumber}
            flightDate={date ? format(date, 'yyyy-MM-dd') : ''}
            aircraftType={aircraftModel}
            turnaroundId={id}
            soloLlegada={soloLlegada}
            soloSalida={soloSalida}
          />
        )}




        {(selectedAirline === 'FEDEX' || selectedAirline === 'AMAZON') && (
          <BodegasSection
            data={bodegasData}
            onChange={setBodegasData}
          />
        )}

        {selectedAirline !== 'FEDEX' && selectedAirline !== 'AMAZON' && selectedAirline !== 'AIR_CANADA' && selectedAirline !== 'AIR_CANADA_CARGO' && !soloLlegada && (
          <AirlineTabs
            airline={selectedAirline}
            aircraftModel={aircraftModel}
            fieldValues={fieldValues}
            onChange={setFieldValues}
            escalaId={id}
          />
        )}
        </div>

        <MeteoEscalaSection
          meteo={times.meteo}
          sePuedeRellenar={isEditing && sePuedeRellenar(
            date instanceof Date ? date : new Date(date),
            times as unknown as Record<string, unknown>,
          )}
          fueraDePlazo={
            Date.now() - (date instanceof Date ? date : new Date(date)).getTime()
              > DIAS_DE_HISTORICO * 86_400_000
          }
          rellenando={rellenandoMeteo}
          onRellenar={async () => {
            setRellenandoMeteo(true);
            try {
              const m = await registrarMeteoDeEscala(
                date instanceof Date ? date : new Date(date),
                times as unknown as Record<string, unknown>,
                (nombre, opciones) => supabase.functions.invoke(nombre, opciones),
              );
              if (!m) {
                toast({
                  title: 'El aeropuerto no tiene partes de ese rato',
                  description: 'Puede que la escala sea de hace más de una semana.',
                });
                return;
              }
              setTimes((t) => ({ ...t, meteo: m }));
              toast({
                title: 'Meteorología registrada',
                description: `${m.observaciones.length} partes guardados. Pulsa Guardar para que queden en la escala.`,
              });
            } catch (e) {
              toast({
                title: 'No se pudo pedir la meteorología',
                description: e instanceof Error ? e.message : undefined,
                variant: 'destructive',
              });
            } finally {
              setRellenandoMeteo(false);
            }
          }}
        />

        <div id="sec-personal" className="scroll-mt-48">
        <PersonalSection personal={personal} onChange={setPersonal} />
        </div>

        <div id="sec-equipos" className="scroll-mt-48">
        <EquipmentSection
          airline={selectedAirline}
          aircraftModel={aircraftModel || null}
          isRemote={isRemote}
          pushBack={pushBack}
          equipment={equipmentSelections}
          onChange={setEquipmentSelections}
        />
        </div>

        <Button
          type="button"
          variant="secondary"
          className="aero-export-pdf w-full gap-2 font-semibold"
          onClick={() => setPdfDialogOpen(true)}
        >
          <FileDown className="h-4 w-4" />
          Exportar PDF
        </Button>

        {/* Coordinador: se abre tocando su nombre en la cabecera. */}
        <Dialog open={showCoordinador} onOpenChange={setShowCoordinador}>
          <DialogContent className="max-w-xs">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <UserRound className="h-5 w-5 text-primary" />
                Coordinador
              </DialogTitle>
              <DialogDescription className="text-left">
                Quién ha dado el visto bueno. Sale en la hoja de Control de Rampa.
              </DialogDescription>
            </DialogHeader>
            <Input
              value={coordinadorBorrador}
              onChange={(e) => setCoordinadorBorrador(e.target.value.toUpperCase())}
              placeholder="Nombre del coordinador"
              maxLength={30}
              className="h-12 text-center font-mono text-base"
              autoFocus
            />
            <p className="text-xs text-muted-foreground">
              Se guarda junto con la escala, al darle a Guardar.
            </p>
            <DialogFooter className="flex-col gap-2 sm:flex-col">
              <Button
                className="w-full"
                onClick={() => {
                  const limpio = coordinadorBorrador.trim().replace(/\s+/g, ' ');
                  setTimes((t) => ({ ...t, coordinator: limpio || null }));
                  setShowCoordinador(false);
                }}
              >
                Aceptar
              </Button>
              <Button variant="outline" className="w-full" onClick={() => setShowCoordinador(false)}>
                Cancelar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Se elige qué imágenes van al PDF antes de generarlo. */}
        {/* Un guardado a mano que borra varios datos ya guardados: se pregunta. */}
        <AlertDialog open={!!avisoBorrado} onOpenChange={(v) => { if (!v) setAvisoBorrado(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Este guardado borra datos</AlertDialogTitle>
              <AlertDialogDescription>
                {avisoBorrado && (
                  <>
                    Vas a dejar en blanco {avisoBorrado.perdidos.length} datos que ya estaban
                    guardados en el servidor. Si no has sido tú quien los ha borrado, cancela:
                    es un fallo de la app y los datos siguen arriba.
                  </>
                )}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  const pendiente = avisoBorrado;
                  setAvisoBorrado(null);
                  if (pendiente) handleSave(pendiente.extra, true);
                }}
              >
                Guardar igualmente
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <PdfExportDialog
          open={pdfDialogOpen}
          onOpenChange={setPdfDialogOpen}
          counts={{
            loadingSheets: loadingSheetUrls.length,
            files: fileUrls.length,
            observationPhotos: observationPhotos.length,
          }}
          tieneLirEscaneada={selectedAirline === 'AIR_CANADA' || selectedAirline === 'AIR_CANADA_CARGO'}
          onExport={async ({ formato, images, lirAirCanada }) => {
            const comun = {
              flightNumber,
              date,
              airline: selectedAirline,
              aircraftModel,
              isRemote,
              remoteLocation,
              tango,
              times: getTimesWithFlightInfo(),
              fieldValues,
              observations,
            };

            if (formato === 'informe') {
              const { generateTurnaroundPdf } = await import('@/utils/generateTurnaroundPdf');
              await generateTurnaroundPdf(comun, images);
              return;
            }

            // El detalle de la LIR escaneada va en hojas aparte, y sólo si se pide.
            let lirHtml = '';
            if (lirAirCanada) {
              const { buildAirCanadaScannerHtml } = await import('@/utils/generateTurnaroundPdf');
              const bruto = await buildAirCanadaScannerHtml(
                flightNumber,
                format(date, 'yyyy-MM-dd'),
                { arrival: 'LIR DE LLEGADA', departure: 'LIR DE SALIDA' },
              );
              if (bruto) {
                lirHtml = `<section class="hoja" data-pdf-section>${bruto}</section>`;
              }
            }

            const { generateControlRampaPdf } = await import('@/utils/generateControlRampaPdf');
            await generateControlRampaPdf({ ...comun, capataz: nombreCapataz }, { lirAirCanada: lirHtml });
          }}
        />

        {selectedAirline === 'WESTJET' && (
          <div className="text-xs font-semibold text-amber-600 dark:text-amber-400 border border-amber-500/50 bg-amber-500/10 rounded-md p-3 leading-relaxed">
            En la LIR, hay que remarcar en círculo la matrícula del avión, la edición de la LIR y plasmar las iniciales de tu nombre en ambas marcas para afirmar la información.
          </div>
        )}

        <div id="sec-fotos" className="scroll-mt-48 space-y-6">
        {selectedAirline !== 'FEDEX' && !soloLlegada && (
          <LoadingSheetField
            turnaroundId={id}
            imageUrls={loadingSheetUrls}
            onChange={setLoadingSheetUrls}
          />
        )}

        <FileUploadField
          turnaroundId={id}
          fileUrls={fileUrls}
          onChange={setFileUrls}
        />
        </div>

        <Card id="sec-obs" className="card-operational scroll-mt-48">
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center justify-between text-lg">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-muted">
                  <FileText className="h-5 w-5 text-muted-foreground" />
                </div>
                Observaciones
              </div>
              {/* El parking se guarda tal cual lo publica ARION, con su "T" si
                  la lleva: anteponer otra producía "TT31" en el informe. */}
              {/*
                El informe se guarda EN EL SERVIDOR al darle a Guardar dentro
                de su diálogo, no sólo en la pantalla. Antes sólo se quedaba
                en memoria y en el borrador del móvil: si la escala no se
                guardaba después, el borrador caducaba a las 48 h y el informe
                desaparecía, habiendo dicho "guardado correctamente".
                En una escala todavía sin crear no se puede, y entonces el
                diálogo lo dice en vez de prometer lo que no hace.
              */}
              <IncidentReportDialog
                flightNumber={flightNumber}
                date={date}
                parking={tango || remoteLocation || '—'}
                reportData={incidentReport}
                onSave={setIncidentReport}
                onPersist={isEditing && id
                  ? async (data) => {
                      await handleSave({ incidentReport: data });
                      /*
                       * Y además a la tabla de informes, que es desde donde se
                       * consultan. Dentro del JSONB de la escala no se puede
                       * ni listar ni buscar: para encontrar uno había que ir
                       * abriendo escalas de una en una.
                       *
                       * Se guarda en los dos sitios a la vez, no en uno: el
                       * PDF de la escala y el recuperador leen `incidentReport`
                       * de `times`. Sacarlo de ahí es trabajo de la fase 4,
                       * cuando salga del blob la escala entera.
                       *
                       * El fallo se traga a posta. La escala YA está guardada
                       * cuando se llega aquí, así que avisar de un fallo haría
                       * creer que no se ha guardado nada, que es lo contrario
                       * de lo que pasa. Y si la migración todavía no se ha
                       * pasado, esto falla sin romper el guardado de siempre.
                       */
                      const { error } = await guardarInformeDeEscala({
                        escalaId: id,
                        autorId: user?.id ?? '',
                        autorNombre: data.nombre,
                        fecha: format(date, 'yyyy-MM-dd'),
                        descripcion: data.descripcion,
                        vuelo: flightNumber,
                        origen: 'escala',
                        casillas: [
                          { etiqueta: 'NOMBRE', valor: data.nombre },
                          { etiqueta: 'VUELO/FECHA', valor: `${flightNumber} / ${format(date, 'dd/MM/yyyy')}` },
                          { etiqueta: 'PARKING', valor: tango || remoteLocation || '—' },
                        ],
                      });
                      if (error) console.warn('[informes] no se pudo copiar el informe de la escala:', error);
                    }
                  : undefined}
              />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Textarea
              value={observations}
              onChange={(e) => setObservations(e.target.value)}
              placeholder="Ingrese cualquier observación relevante sobre esta escala..."
              className="min-h-[120px] resize-y"
            />
            <ObservationPhotos
              turnaroundId={id}
              photos={observationPhotos}
              onChange={setObservationPhotos}
            />
          </CardContent>
        </Card>
      </main>

      {showSaveFab && step === 2 && (
        /*
         * `sticky` y NO `fixed` a propósito.
         *
         * Un elemento fijo se ancla al viewport visible del móvil. Al abrirse el
         * teclado iOS lo encoge, y al cerrarlo a veces no recalcula: la barra se
         * quedaba clavada a media pantalla, tapando contenido, hasta cerrar la
         * app entera. Pegada al flujo de la página no hay anclaje que se quede
         * obsoleto, porque se posiciona respecto al desplazamiento y no respecto
         * al viewport.
         */
        <div className="classic-save-bar sticky bottom-0 z-40 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] bg-background/95 backdrop-blur border-t border-border">
          <button
            onClick={() => handleSave()}
            disabled={saving}
            aria-label="Guardar"
            className={cn(
              'w-full flex items-center justify-center gap-2 px-4 py-3 rounded-lg font-semibold',
              'disabled:opacity-60 active:scale-[0.99] transition-all duration-200',
              guardado?.donde === 'servidor' && 'bg-emerald-600 text-white',
              guardado?.donde === 'movil' && 'bg-amber-600 text-white',
              !guardado && 'bg-primary text-primary-foreground',
            )}
          >
            {saving ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Save className="h-5 w-5" />
            )}
            <span>
              {guardado
                ? (guardado.donde === 'servidor'
                    ? `Guardado a las ${guardado.hora}`
                    : `Guardado en el móvil a las ${guardado.hora}${saving ? ' · subiendo…' : ' · subirá solo'}`)
                : saving ? 'Guardando…' : 'Guardar'}
            </span>
          </button>
        </div>
      )}
    </div>
  );
};

export default TurnaroundForm;
