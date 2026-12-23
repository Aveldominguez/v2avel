import React, { useCallback, useEffect, useState } from 'react';
import { format, parse } from 'date-fns';
import { es } from 'date-fns/locale';
import {
  AlertTriangle, FileDown, Loader2, Plus, Save, Share2, Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { useAdmin } from '@/hooks/useAdmin';
import {
  actualizarInforme, borrarInforme, guardarInforme, listarInformes,
} from '@/lib/informes';
import { useMyProfile } from '@/hooks/useMyProfile';
import { generateIncidentPdf } from '@/utils/generateIncidentPdf';
import { cn } from '@/lib/utils';

interface StandaloneReportDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

interface InformeGuardado {
  id: string;
  author_name: string;
  report_date: string;
  location: string | null;
  description: string;
  /** De quién trata, cuando trata de alguien. */
  sobre_quien: string | null;
  created_at: string;
}

/** Fecha del campo (YYYY-MM-DD) a la que sale impresa (DD/MM/YYYY). */
export const fechaImpresa = (iso: string): string => {
  const d = parse(iso, 'yyyy-MM-dd', new Date());
  return isNaN(d.getTime()) ? iso : format(d, 'dd/MM/yyyy', { locale: es });
};

/**
 * Primera línea de un informe, para la lista.
 *
 * Se corta aquí y no sólo con CSS: `truncate` deja el texto en una línea,
 * pero su anchura MÍNIMA sigue siendo la del texto entero, así que un
 * informe largo estiraba el diálogo a 3800 px y se salía de la pantalla con
 * todo lo demás detrás. Cortando el dato, no hay nada que estirar.
 */
export const resumenInforme = (texto: string, maximo = 80): string => {
  const plano = (texto ?? '').replace(/\s+/g, ' ').trim();
  return plano.length <= maximo ? plano : `${plano.slice(0, maximo - 1).trimEnd()}…`;
};

/** Nombre del fichero: sin espacios ni barras, que rompen la descarga. */
export const nombreArchivoInforme = (fechaIso: string, ubicacion: string): string => {
  const trozo = ubicacion.trim().replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
  return `informe-${trozo || 'general'}-${fechaIso}.pdf`;
};

/**
 * Informe de incidente que no va ligado a ninguna escala.
 *
 * Es el mismo impreso de siempre, con las tres casillas adaptadas: donde la
 * escala pone el vuelo y el parking, aquí van la fecha de los hechos y el
 * sitio donde ocurrieron. Se guarda, para poder volver a abrirlo y
 * reexportarlo: un informe que se entrega conviene tenerlo.
 */
export const StandaloneReportDialog: React.FC<StandaloneReportDialogProps> = ({ open, onOpenChange }) => {
  const { user } = useAuth();
  const { isAdmin } = useAdmin();
  const { displayName } = useMyProfile();

  const hoy = format(new Date(), 'yyyy-MM-dd');
  const [editandoId, setEditandoId] = useState<string | null>(null);
  /*
   * De quién trata el informe, cuando trata de alguien. Hay informes sobre un
   * hecho aislado o sobre una actuación inapropiada de un trabajador que no
   * van ligados a ninguna escala. Texto libre de momento: la plantilla llega
   * con el módulo de Formación.
   */
  const [sobreQuien, setSobreQuien] = useState('');
  const [nombre, setNombre] = useState('');
  const [fecha, setFecha] = useState(hoy);
  const [ubicacion, setUbicacion] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [compartiendo, setCompartiendo] = useState(false);
  const [previos, setPrevios] = useState<InformeGuardado[]>([]);
  // Un informe no se borra de un toque: la papelera está pegada a la fila
  // que se pulsa para abrirlo, y en el móvil un roce se lleva por delante
  // algo que puede haber costado media escala escribir.
  const [aBorrar, setABorrar] = useState<InformeGuardado | null>(null);
  const [borrando, setBorrando] = useState(false);

  const limpiar = useCallback(() => {
    setEditandoId(null);
    setNombre(displayName);
    setFecha(format(new Date(), 'yyyy-MM-dd'));
    setUbicacion('');
    setSobreQuien('');
    setDescripcion('');
  }, [displayName]);

  const cargarPrevios = useCallback(async () => {
    if (!user) return;
    const { datos, error } = await listarInformes({ autorId: user.id, origen: 'suelto' });
    // Si falla, se deja la lista como estaba y no se vacía: enseñar «no tienes
    // informes» cuando lo que pasa es que no se han podido leer hace pensar
    // que se han perdido.
    if (error) return;
    setPrevios(datos.slice(0, 10).map((r) => ({
      id: r.id,
      author_name: r.autorNombre,
      report_date: r.fecha,
      location: r.lugar,
      description: r.descripcion,
      sobre_quien: r.sobreQuien,
      created_at: r.creadoEn,
    })));
  }, [user]);

  useEffect(() => {
    if (!open) return;
    limpiar();
    void cargarPrevios();
  }, [open, limpiar, cargarPrevios]);

  const datosPdf = () => ({
    casillas: [
      { etiqueta: 'NOMBRE', valor: nombre },
      { etiqueta: 'FECHA', valor: fechaImpresa(fecha) },
      { etiqueta: 'UBICACIÓN', valor: ubicacion },
    ] as [ { etiqueta: string; valor: string }, { etiqueta: string; valor: string }, { etiqueta: string; valor: string } ],
    descripcion,
    fecha: fechaImpresa(fecha),
  });

  const faltaAlgo = !nombre.trim() || !descripcion.trim();

  const guardar = async () => {
    if (!user || faltaAlgo) return;
    setGuardando(true);
    try {
      const comun = {
        autorNombre: nombre.trim(),
        fecha,
        descripcion: descripcion.trim(),
        lugar: ubicacion.trim() || null,
        sobreQuien: sobreQuien.trim() || null,
        // Las casillas se guardan tal cual se imprimen, para que el informe
        // que reexporte un responsable salga igual que el que se entregó.
        casillas: datosPdf().casillas,
      };
      const { error } = editandoId
        ? await actualizarInforme(editandoId, comun)
        : await guardarInforme({ ...comun, autorId: user.id, origen: 'suelto' });
      if (error) throw new Error(error);
      toast({ title: editandoId ? 'Informe actualizado' : 'Informe guardado' });
      await cargarPrevios();
      limpiar();
    } catch (e) {
      toast({
        title: 'No se pudo guardar',
        description: e instanceof Error ? e.message : 'Inténtalo de nuevo.',
        variant: 'destructive',
      });
    } finally {
      setGuardando(false);
    }
  };

  const exportar = async () => {
    setExportando(true);
    try {
      const blob = await generateIncidentPdf(datosPdf());
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = nombreArchivoInforme(fecha, ubicacion);
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast({ title: 'PDF descargado' });
    } catch {
      toast({ title: 'Error al generar el PDF', variant: 'destructive' });
    } finally {
      setExportando(false);
    }
  };

  const compartir = async () => {
    setCompartiendo(true);
    try {
      const blob = await generateIncidentPdf(datosPdf());
      const file = new File([blob], nombreArchivoInforme(fecha, ubicacion), { type: 'application/pdf' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: 'Informe de incidente', files: [file] });
      } else {
        await exportar();
      }
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') {
        toast({ title: 'Error al compartir', variant: 'destructive' });
      }
    } finally {
      setCompartiendo(false);
    }
  };

  const abrirPrevio = (r: InformeGuardado) => {
    setEditandoId(r.id);
    setNombre(r.author_name);
    setFecha(r.report_date);
    setUbicacion(r.location ?? '');
    setSobreQuien(r.sobre_quien ?? '');
    setDescripcion(r.description);
  };

  const borrarPrevio = async () => {
    if (!aBorrar) return;
    setBorrando(true);
    try {
      const { error } = await borrarInforme(aBorrar.id);
      if (error) throw new Error(error);
      if (editandoId === aBorrar.id) limpiar();
      await cargarPrevios();
      toast({ title: 'Informe borrado' });
      setABorrar(null);
    } catch (e) {
      toast({
        title: 'No se pudo borrar',
        description: e instanceof Error ? e.message : undefined,
        variant: 'destructive',
      });
    } finally {
      setBorrando(false);
    }
  };

  const ocupado = guardando || exportando || compartiendo;

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => { if (!ocupado) onOpenChange(v); }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto overflow-x-hidden">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-warning" />
            {editandoId ? 'Editar informe' : 'Nuevo informe'}
          </DialogTitle>
          <DialogDescription className="text-left">
            Informe de incidente sin escala: se imprime en la hoja de la empresa, con tu nombre,
            la fecha de los hechos y dónde ocurrieron.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="inf-nombre">Nombre</Label>
            <Input id="inf-nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={60} />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="inf-fecha">Fecha de los hechos</Label>
              <Input id="inf-fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="inf-ubicacion">Ubicación</Label>
              <Input
                id="inf-ubicacion"
                value={ubicacion}
                onChange={(e) => setUbicacion(e.target.value.toUpperCase())}
                placeholder="T16, sala 6, almacén…"
                maxLength={40}
                className="font-mono"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="inf-sobre">Sobre quién <span className="text-muted-foreground">(opcional)</span></Label>
            <Input
              id="inf-sobre"
              value={sobreQuien}
              onChange={(e) => setSobreQuien(e.target.value)}
              placeholder="Nombre del trabajador, si el informe trata de alguien"
              maxLength={80}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="inf-desc">Descripción</Label>
            <Textarea
              id="inf-desc"
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              placeholder="Qué pasó, cuándo, quién estaba y qué se hizo."
              rows={7}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Button className="w-full gap-2" onClick={guardar} disabled={ocupado || faltaAlgo}>
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {editandoId ? 'Guardar cambios' : 'Guardar informe'}
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1 gap-2" onClick={exportar} disabled={ocupado || faltaAlgo}>
                {exportando ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
                PDF
              </Button>
              <Button variant="outline" className="flex-1 gap-2" onClick={compartir} disabled={ocupado || faltaAlgo}>
                {compartiendo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
                Compartir
              </Button>
            </div>
            {editandoId && (
              <Button variant="ghost" className="w-full gap-2" onClick={limpiar} disabled={ocupado}>
                <Plus className="h-4 w-4" />
                Empezar uno nuevo
              </Button>
            )}
          </div>

          {previos.length > 0 && (
            <div className="min-w-0 space-y-1.5 border-t border-border pt-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Informes guardados
              </p>
              {previos.map((r) => (
                <div
                  key={r.id}
                  className={cn(
                    'flex min-w-0 items-start gap-2 rounded-md border p-2 text-xs',
                    editandoId === r.id ? 'border-primary bg-primary/10' : 'border-border',
                  )}
                >
                  <button
                    type="button"
                    className="min-w-0 flex-1 overflow-hidden text-left"
                    onClick={() => abrirPrevio(r)}
                  >
                    <p className="truncate font-medium">{resumenInforme(r.description)}</p>
                    <p className="truncate text-muted-foreground">
                      {fechaImpresa(r.report_date)}{r.location ? ` · ${r.location}` : ''}
                    </p>
                  </button>
                  {/*
                    * Borrar sólo los administradores, y lo impone la base de
                    * datos con su política. Un informe sobre un hecho aislado
                    * o sobre una actuación inapropiada es una constancia, y
                    * quien lo escribe no debería poder hacerla desaparecer
                    * después. Corregirlo sí, pulsando encima.
                    */}
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setABorrar(r)}
                      className="shrink-0 rounded p-1 text-muted-foreground hover:text-destructive"
                      aria-label="Borrar informe"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
      </Dialog>

      <AlertDialog open={!!aBorrar} onOpenChange={(v) => { if (!v && !borrando) setABorrar(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar este informe?</AlertDialogTitle>
            <AlertDialogDescription className="text-left">
              {aBorrar && (
                <>
                  <span className="mb-2 block font-mono text-xs">
                    {fechaImpresa(aBorrar.report_date)}{aBorrar.location ? ` · ${aBorrar.location}` : ''}
                  </span>
                  <span className="mb-2 block italic">«{resumenInforme(aBorrar.description, 120)}»</span>
                </>
              )}
              No se puede deshacer. Si ya lo has entregado en PDF, esa copia no se borra.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={borrando}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); void borrarPrevio(); }}
              className="bg-destructive hover:bg-destructive/90"
              disabled={borrando}
            >
              {borrando ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Eliminar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};
