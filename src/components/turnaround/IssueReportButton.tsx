import React, { useCallback, useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { diarioComoTexto } from '@/lib/diario';
import { es } from 'date-fns/locale';
import { Bug, Camera, CheckCircle2, Clock, Loader2, Send, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { toast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { buildStoragePath } from '@/utils/storageUrl';
import { compressImage } from '@/utils/imageCompressor';

interface IssueReportButtonProps {
  turnaroundId?: string;
  /**
   * Reporte de la app en general, sin escala detrás: lo que se abre desde el
   * menú de la home. No hay vuelo del que hablar, así que no se pide ni se
   * enseña, y los reportes anteriores que se listan son los generales.
   */
  general?: boolean;
  flightNumber?: string;
  airlineName?: string;
  aircraftModel?: string;
  date?: Date;
  matricula?: string;
  tango?: string;
  isRemote?: boolean;
  remoteLocation?: string;
  departureTime?: string | null;
  /** Permite encogerlo cuando comparte fila con texto pequeño. */
  className?: string;
  /**
   * Apertura desde fuera, para abrirlo desde otro botón (el menú de la home).
   * Hace falta porque el menú es un Sheet que se cierra al pulsar: el diálogo
   * tiene que vivir fuera de él, no dentro del elemento que desaparece.
   */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Con la apertura controlada desde fuera, aquí no se pinta ningún botón. */
  hideTrigger?: boolean;
}

interface ExistingReport {
  id: string;
  description: string;
  status: 'pending' | 'resolved';
  created_at: string;
}

export const IssueReportButton: React.FC<IssueReportButtonProps> = ({
  turnaroundId,
  general,
  flightNumber,
  airlineName,
  aircraftModel,
  date,
  matricula,
  tango,
  isRemote,
  remoteLocation,
  departureTime,
  className,
  open: openProp,
  onOpenChange,
  hideTrigger,
}) => {
  const { user } = useAuth();
  const [openInterno, setOpenInterno] = useState(false);
  const open = openProp ?? openInterno;
  const setOpen = useCallback((v: boolean) => {
    setOpenInterno(v);
    onOpenChange?.(v);
  }, [onOpenChange]);
  const [description, setDescription] = useState('');
  const [screenshots, setScreenshots] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [existing, setExisting] = useState<ExistingReport[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load previous reports for this escala so the user sees their status (⏳/✅)
  useEffect(() => {
    if (!open || !user) return;
    if (!general && !turnaroundId) return;
    (async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let q = (supabase as any)
        .from('issue_reports')
        .select('id, description, status, created_at')
        .eq('user_id', user.id);
      // En el reporte general no hay escala: se listan los que tampoco la tienen.
      q = general ? q.is('turnaround_id', null) : q.eq('turnaround_id', turnaroundId);
      const { data } = await q.order('created_at', { ascending: false }).limit(5);
      if (data) setExisting(data as ExistingReport[]);
    })();
  }, [open, user, turnaroundId, general]);

  const handleAddScreenshot = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    const next = [...screenshots, ...files].slice(0, 3);
    setScreenshots(next);
    setPreviews(prev => {
      prev.forEach(URL.revokeObjectURL);
      return next.map(f => URL.createObjectURL(f));
    });
    e.target.value = '';
  }, [screenshots]);

  const removeScreenshot = useCallback((idx: number) => {
    setScreenshots(prev => prev.filter((_, i) => i !== idx));
    setPreviews(prev => {
      URL.revokeObjectURL(prev[idx]);
      return prev.filter((_, i) => i !== idx);
    });
  }, []);

  const handleSubmit = async () => {
    if (!user) return;
    if (!description.trim()) {
      toast({ title: 'Describe el problema', description: 'El cuadro de texto no puede estar vacío.', variant: 'destructive' });
      return;
    }
    setSending(true);
    try {
      // Upload screenshots to the existing turnaround-files bucket
      const urls: string[] = [];
      for (const original of screenshots) {
        let file = original;
        try { file = await compressImage(original); } catch { /* use original */ }
        const ext = file.name.split('.').pop() || 'jpg';
        const path = `${user.id}/issue-${turnaroundId || 'general'}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
        const { error } = await supabase.storage.from('turnaround-files').upload(path, file, { upsert: true });
        if (error) throw error;
        urls.push(buildStoragePath('turnaround-files', path));
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: insertError } = await (supabase as any).from('issue_reports').insert({
        user_id: user.id,
        user_email: user.email ?? null,
        turnaround_id: turnaroundId ?? null,
        flight_number: flightNumber || null,
        airline: airlineName || null,
        aircraft_model: aircraftModel || null,
        flight_date: date ? format(date, 'yyyy-MM-dd') : null,
        departure_time: departureTime ?? null,
        matricula: matricula || null,
        tango: tango || null,
        is_remote: !!isRemote,
        remote_location: remoteLocation || null,
        description: description.trim(),
        screenshot_urls: urls,
        /*
         * El diario técnico del móvil viaja con el reporte.
         *
         * La descripción del agente dice QUÉ pasó; esto dice por qué. El
         * 27/11/2026 reconstruir un bloqueo costó una mañana entera porque no
         * había nada de esto: ni la hora de los hechos. Va sin la sesión ni
         * las firmas, que las tapa el propio diario.
         */
        diagnostico: diarioComoTexto(),
      });
      if (insertError) throw insertError;

      toast({ title: 'Reporte enviado', description: 'El administrador revisará el fallo. Verás un ✅ cuando esté resuelto.' });
      setDescription('');
      setScreenshots([]);
      setPreviews(prev => { prev.forEach(URL.revokeObjectURL); return []; });
      setOpen(false);
    } catch (err) {
      console.error('Issue report error:', err);
      toast({ title: 'Error', description: 'No se pudo enviar el reporte. Inténtalo de nuevo.', variant: 'destructive' });
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      {!hideTrigger && (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'aero-header-action shrink-0 flex items-center justify-center rounded-lg border-2',
          'bg-muted border-border text-warning hover:bg-muted/80 transition-colors',
          className ?? 'h-9 w-9',
        )}
        title="Reportar fallo de la app en esta escala"
        aria-label="Reportar fallo de la app"
      >
        <Bug className="h-4 w-4" />
      </button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Bug className="h-5 w-5 text-warning" />
              Reportar fallo de la app
            </DialogTitle>
            <DialogDescription>
              {general
                ? 'Para fallos de la app en general, sin relación con ninguna escala: la pantalla de inicio, el tema, el acceso, la lentitud…'
                : 'El reporte queda ligado a esta escala para que el administrador pueda analizarlo con toda la información.'}
            </DialogDescription>
          </DialogHeader>

          {/* Flight context (read-only) */}
          {!general && (
          <div className="rounded-lg bg-muted p-3 text-xs font-mono space-y-1">
            <div className="flex flex-wrap gap-x-3 gap-y-0.5">
              <span><strong>Vuelo:</strong> {flightNumber || '—'}</span>
              <span><strong>Aerolínea:</strong> {airlineName || '—'}</span>
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-0.5">
              <span><strong>Modelo:</strong> {aircraftModel || '—'}</span>
              <span><strong>Matrícula:</strong> {matricula || '—'}</span>
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-0.5">
              {date && <span><strong>Fecha:</strong> {format(date, 'dd/MM/yyyy', { locale: es })}</span>}
              {departureTime && <span><strong>Salida:</strong> {departureTime}</span>}
              <span><strong>Parking:</strong> {tango || remoteLocation || '—'}{isRemote ? ' · Remoto' : ''}</span>
            </div>
          </div>
          )}

          {/* Previous reports for this escala */}
          {existing.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Reportes anteriores</p>
              {existing.map(r => (
                <div key={r.id} className="flex items-start gap-2 rounded-md border border-border p-2 text-xs">
                  {r.status === 'resolved'
                    ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                    : <Clock className="h-4 w-4 shrink-0 text-warning" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{r.description}</p>
                    <p className="text-muted-foreground">
                      {format(new Date(r.created_at), 'dd/MM HH:mm')} · {r.status === 'resolved' ? '✅ Resuelto' : 'Pendiente'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Description */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              {general ? '¿Qué falla en la app?' : '¿Qué ha fallado?'}
            </p>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe el problema: qué intentabas hacer, qué esperabas y qué ocurrió…"
              rows={4}
              className="text-sm"
            />
          </div>

          {/* Screenshots */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Capturas de pantalla (opcional, máx. 3)</p>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={handleAddScreenshot}
            />
            <div className="flex flex-wrap gap-2">
              {previews.map((url, idx) => (
                <div key={url} className="relative h-20 w-20 overflow-hidden rounded-md border border-border">
                  <img src={url} alt={`Captura ${idx + 1}`} className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => removeScreenshot(idx)}
                    className="absolute right-0.5 top-0.5 rounded-full bg-black/60 p-0.5 text-white"
                    aria-label="Quitar captura"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              {screenshots.length < 3 && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed border-border text-muted-foreground hover:bg-muted transition-colors"
                >
                  <Camera className="h-5 w-5" />
                  <span className="text-[10px]">Añadir</span>
                </button>
              )}
            </div>
          </div>

          <Button onClick={handleSubmit} disabled={sending} className="w-full gap-2">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Enviar reporte
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default IssueReportButton;
