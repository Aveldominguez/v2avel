import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, ChevronDown, ChevronUp, FileDown, Loader2, MapPin, Plane,
  RefreshCw, Search, Trash2, UserRound, X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from '@/hooks/use-toast';
import { generateIncidentPdf } from '@/utils/generateIncidentPdf';
import { fechaImpresa, nombreArchivoInforme, resumenInforme } from '@/components/StandaloneReportDialog';
import {
  borrarInforme, listarInformes, type FiltrosDeInformes, type Informe, type OrigenInforme,
} from '@/lib/informes';

interface InformesCardProps {
  /** Para distinguir a dos personas que se llamen igual, por su correo. */
  usuarios?: { user_id: string; email: string; display_name: string | null }[];
}

const TODOS = 'TODOS';

/**
 * Todos los informes, en un solo sitio, con buscador y filtros.
 *
 * Antes había dos y ninguno servía para consultar: el de la escala vivía
 * dentro de su JSONB, donde no se puede ni listar ni buscar, y la tabla de
 * los sueltos se creó en octubre y nunca se usó. Así que el panel enseñaba
 * una tabla vacía mientras los informes de verdad eran invisibles.
 *
 * Un informe puede ir ligado a una escala o no. Los hay sobre un hecho
 * aislado o sobre la actuación de alguien, sin escala ninguna. Todos son la
 * misma cosa y se consultan juntos.
 *
 * La lista nace plegada y cada informe se abre uno a uno: con el texto entero
 * de todos a la vez hay que bajar media pantalla para llegar al siguiente.
 */
export const InformesCard: React.FC<InformesCardProps> = ({ usuarios = [] }) => {
  const [informes, setInformes] = useState<Informe[]>([]);
  const [cargando, setCargando] = useState(true);
  /*
   * El fallo va aparte de la lista a propósito. Supabase no lanza el error:
   * devuelve `{ data: null, error }`, y una pantalla que sólo mire los datos
   * enseña «no hay informes» cuando lo que pasa es que no se han podido leer.
   * Eso, en un apartado de informes, es hacerle creer a un responsable que no
   * hay nada escrito.
   */
  const [fallo, setFallo] = useState<string | null>(null);
  const [exportando, setExportando] = useState<string | null>(null);
  const [borrando, setBorrando] = useState<string | null>(null);
  const [aBorrar, setABorrar] = useState<Informe | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [desplegado, setDesplegado] = useState<string | null>(null);

  // Filtros
  const [texto, setTexto] = useState('');
  const [textoAplicado, setTextoAplicado] = useState('');
  const [autor, setAutor] = useState(TODOS);
  const [origen, setOrigen] = useState<OrigenInforme | typeof TODOS>(TODOS);
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');

  /*
   * El buscador espera a que se deje de teclear. La búsqueda va al servidor
   * —que es lo que aguanta cuando haya miles— y una consulta por tecla sería
   * una por letra.
   */
  useEffect(() => {
    const t = setTimeout(() => setTextoAplicado(texto), 350);
    return () => clearTimeout(t);
  }, [texto]);

  const filtros = useMemo<FiltrosDeInformes>(() => ({
    texto: textoAplicado || undefined,
    autorId: autor === TODOS ? undefined : autor,
    origen: origen === TODOS ? undefined : origen,
    desde: desde || undefined,
    hasta: hasta || undefined,
  }), [textoAplicado, autor, origen, desde, hasta]);

  const cargar = useCallback(async () => {
    setCargando(true);
    const { datos, error } = await listarInformes(filtros);
    setFallo(error);
    // Si falló, la lista se vacía en vez de dejar la de antes: una lista vieja
    // junto a un aviso de error se lee como si fuera la buena.
    setInformes(error ? [] : datos);
    setCargando(false);
  }, [filtros]);

  useEffect(() => { if (abierto) void cargar(); }, [abierto, cargar]);

  const autores = useMemo(() => {
    const porId = new Map<string, string>();
    for (const r of informes) {
      if (porId.has(r.autorId)) continue;
      const u = usuarios.find((x) => x.user_id === r.autorId);
      porId.set(r.autorId, u?.email ? `${r.autorNombre} · ${u.email}` : r.autorNombre);
    }
    return [...porId.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [informes, usuarios]);

  const hayFiltro = Boolean(textoAplicado || autor !== TODOS || origen !== TODOS || desde || hasta);

  const limpiarFiltros = () => {
    setTexto(''); setTextoAplicado(''); setAutor(TODOS); setOrigen(TODOS); setDesde(''); setHasta('');
  };

  const exportar = async (r: Informe) => {
    setExportando(r.id);
    try {
      /*
       * Las casillas se reimprimen tal cual se guardaron. Sólo se rearman en
       * los informes antiguos, que se migraron desde dentro de la escala y no
       * las tienen: de esos no se sabe cómo se imprimieron.
       */
      const casillas = r.casillas ?? [
        { etiqueta: 'NOMBRE', valor: r.autorNombre },
        { etiqueta: r.vuelo ? 'VUELO/FECHA' : 'FECHA', valor: r.vuelo ? `${r.vuelo} · ${fechaImpresa(r.fecha)}` : fechaImpresa(r.fecha) },
        { etiqueta: r.vuelo ? 'PARKING' : 'UBICACIÓN', valor: r.lugar ?? '' },
      ];
      const blob = await generateIncidentPdf({
        casillas: casillas as [typeof casillas[0], typeof casillas[0], typeof casillas[0]],
        descripcion: r.descripcion,
        fecha: fechaImpresa(r.fecha),
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = nombreArchivoInforme(r.fecha, r.vuelo ?? r.lugar ?? '');
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast({
        title: 'No se pudo exportar el informe',
        description: e instanceof Error ? e.message : undefined,
        variant: 'destructive',
      });
    } finally {
      setExportando(null);
    }
  };

  const confirmarBorrado = async () => {
    if (!aBorrar) return;
    setBorrando(aBorrar.id);
    const { error } = await borrarInforme(aBorrar.id);
    setBorrando(null);
    setABorrar(null);
    if (error) {
      toast({ title: 'No se pudo borrar', description: error, variant: 'destructive' });
      return;
    }
    toast({ title: 'Informe borrado' });
    void cargar();
  };

  return (
    <Card>
      <CardHeader
        className="cursor-pointer select-none"
        onClick={() => setAbierto((v) => !v)}
      >
        <CardTitle className="flex items-center justify-between text-base">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            Informes
            {abierto && !cargando && !fallo && (
              <Badge variant="secondary">{informes.length}</Badge>
            )}
          </span>
          {abierto ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </CardTitle>
      </CardHeader>

      {abierto && (
        <CardContent className="space-y-4">
          {/* Buscador y filtros */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                placeholder="Buscar en el texto, el vuelo, la persona, el lugar o el autor…"
                className="pl-9"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              <Select value={origen} onValueChange={(v) => setOrigen(v as OrigenInforme | typeof TODOS)}>
                <SelectTrigger><SelectValue placeholder="Origen" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODOS}>Con escala y sin ella</SelectItem>
                  <SelectItem value="escala">Ligados a una escala</SelectItem>
                  <SelectItem value="suelto">Sin escala</SelectItem>
                </SelectContent>
              </Select>
              <Select value={autor} onValueChange={setAutor}>
                <SelectTrigger><SelectValue placeholder="Autor" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODOS}>Cualquier autor</SelectItem>
                  {autores.map(([id, etiqueta]) => (
                    <SelectItem key={id} value={id}>{etiqueta}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} aria-label="Desde" />
              <Input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} aria-label="Hasta" />
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => void cargar()} disabled={cargando}>
                <RefreshCw className={`mr-2 h-3.5 w-3.5 ${cargando ? 'animate-spin' : ''}`} />
                Actualizar
              </Button>
              {hayFiltro && (
                <Button variant="ghost" size="sm" onClick={limpiarFiltros}>
                  <X className="mr-2 h-3.5 w-3.5" />
                  Quitar filtros
                </Button>
              )}
            </div>
          </div>

          {/* Estado */}
          {cargando && (
            <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Cargando informes…
            </p>
          )}

          {!cargando && fallo && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
              <p className="font-medium text-destructive">No se han podido leer los informes.</p>
              <p className="mt-1 text-muted-foreground">
                Esto NO quiere decir que no haya ninguno. {fallo}
              </p>
            </div>
          )}

          {!cargando && !fallo && informes.length === 0 && (
            <p className="py-6 text-sm text-muted-foreground">
              {hayFiltro ? 'Ningún informe cumple esos filtros.' : 'Todavía no hay informes.'}
            </p>
          )}

          {/* Lista */}
          {!cargando && !fallo && informes.map((r) => {
            const esteAbierto = desplegado === r.id;
            return (
              <div key={r.id} className="rounded-md border p-3">
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    className="flex-1 text-left"
                    onClick={() => setDesplegado(esteAbierto ? null : r.id)}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{fechaImpresa(r.fecha)}</span>
                      {r.origen === 'escala' ? (
                        <Badge variant="outline" className="gap-1">
                          <Plane className="h-3 w-3" />
                          {r.vuelo || 'escala'}
                        </Badge>
                      ) : (
                        <Badge variant="secondary">Sin escala</Badge>
                      )}
                      {r.sobreQuien && (
                        <Badge variant="outline" className="gap-1">
                          <UserRound className="h-3 w-3" />
                          {r.sobreQuien}
                        </Badge>
                      )}
                      {r.lugar && (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <MapPin className="h-3 w-3" />{r.lugar}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{r.autorNombre}</p>
                    {!esteAbierto && (
                      <p className="mt-1 text-sm text-muted-foreground">{resumenInforme(r.descripcion)}</p>
                    )}
                  </button>
                  <div className="flex shrink-0 gap-1">
                    <Button
                      variant="ghost" size="icon"
                      onClick={() => void exportar(r)}
                      disabled={exportando === r.id}
                      title="Exportar el PDF"
                    >
                      {exportando === r.id
                        ? <Loader2 className="h-4 w-4 animate-spin" />
                        : <FileDown className="h-4 w-4" />}
                    </Button>
                    <Button
                      variant="ghost" size="icon"
                      onClick={() => setABorrar(r)}
                      disabled={borrando === r.id}
                      title="Borrar"
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
                {esteAbierto && (
                  <p className="mt-3 whitespace-pre-wrap border-t pt-3 text-sm">{r.descripcion}</p>
                )}
              </div>
            );
          })}
        </CardContent>
      )}

      <AlertDialog open={Boolean(aBorrar)} onOpenChange={(v) => !v && setABorrar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Borrar este informe?</AlertDialogTitle>
            <AlertDialogDescription>
              Un informe es una constancia de algo que pasó y no se puede recuperar
              después. {aBorrar ? `Es el de ${aBorrar.autorNombre}, del ${fechaImpresa(aBorrar.fecha)}.` : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void confirmarBorrado()}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Borrar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
};
