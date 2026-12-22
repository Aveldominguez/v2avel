/**
 * Los interruptores de fase, para encender y apagar desde el móvil.
 *
 * Son de ESTE aparato, no de la cuenta (ver `src/lib/interruptores.ts`): se
 * apagan sin cobertura y sin tocar a los demás móviles. Por eso la tarjeta lo
 * dice en pantalla, para que nadie apague aquí dando por hecho que apaga en
 * rampa.
 */
import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { ToggleLeft } from 'lucide-react';
import { useInterruptor, ponerInterruptor, type Interruptor } from '@/lib/interruptores';

interface Fila {
  nombre: Interruptor;
  título: string;
  explicación: string;
}

const FILAS: Fila[] = [
  {
    nombre: 'bodegas-del-registro',
    título: 'Bodegas desde el registro',
    explicación:
      'Pinta las bodegas desde la tabla de anotaciones en vez de desde el JSON de la escala, y pone el nombre de quien escribió cada valor que no sea tuyo. Fase 2. Si algo no cuadra en jornada, apágalo aquí: la app vuelve al comportamiento de siempre al instante, sin descargar nada.',
  },
  {
    nombre: 'tiempos-al-registro',
    título: 'Anotar también las horas',
    explicación:
      'Encendido por defecto desde la v4.944. Además del guardado de siempre, cada hora que escribas o borres deja su fila en el registro, con tu nombre y el momento en que la escribiste. Fase 3, primer paso. En pantalla no cambia NADA: las horas se siguen viendo y guardando igual que hoy, esto sólo añade el testigo en paralelo. Si falla, no estorba al guardado; y si lo apagas aquí, se queda apagado en este móvil.',
  },
  {
    nombre: 'diario-al-calzar',
    título: 'Mandar el diario al calzar (temporal)',
    explicación:
      'Encendido por defecto desde la v4.944, y para quitarlo cuando sobre. Al apuntar Calzos Llegada y Calzos Salida, el móvil manda solo su diario al panel de reportes: una vez por cada calzo y por cada escala, sin avisar en pantalla y sin retrasar el guardado. Está para recoger datos mientras se cierran las fases del registro; si no trae nada nuevo, no manda nada.',
  },
];

const FilaInterruptor: React.FC<{ fila: Fila }> = ({ fila }) => {
  const encendido = useInterruptor(fila.nombre);
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-border p-3">
      <div className="min-w-0">
        <Label htmlFor={`int-${fila.nombre}`} className="text-sm font-semibold">
          {fila.título}
        </Label>
        <p className="mt-1 text-xs leading-snug text-muted-foreground">{fila.explicación}</p>
      </div>
      <Switch
        id={`int-${fila.nombre}`}
        checked={encendido}
        onCheckedChange={(v) => ponerInterruptor(fila.nombre, v)}
        aria-label={fila.título}
      />
    </div>
  );
};

export const InterruptoresCard: React.FC = () => (
  <Card className="card-operational">
    <CardHeader>
      <CardTitle className="flex items-center gap-2">
        <ToggleLeft className="h-5 w-5" />
        Interruptores de fase
      </CardTitle>
      <p className="text-xs text-muted-foreground">
        Valen sólo para este móvil y se guardan en él. Cada uno trae su posición de
        fábrica; lo que cambies aquí manda sobre ella y aguanta de un día para otro.
      </p>
    </CardHeader>
    <CardContent className="space-y-3">
      {FILAS.map((f) => (
        <FilaInterruptor key={f.nombre} fila={f} />
      ))}
    </CardContent>
  </Card>
);
