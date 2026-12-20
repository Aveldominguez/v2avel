import React from 'react';
import { AirlineCode, AIRLINES, FieldValue } from '@/types/turnaround';
import { getFieldsByAirline } from '@/data/fieldDefinitions';
import { getCompartmentsByAirline, isPairedHold, activeSubHolds } from '@/data/compartmentDefinitions';
import { AirlineFieldsTable } from './AirlineFieldsTable';
import { CompartmentsTable } from './CompartmentsTable';
import { ComoditysDialog } from './ComoditysDialog';
import { AirEstWeightBalance } from './AirEstWeightBalance';
import { Card, CardContent } from '@/components/ui/card';
import { Luggage } from 'lucide-react';
import { sumNumericTokens, firstNumericToken } from '@/utils/sumCargoUnits';
import { quienFirma } from '@/lib/autoria';

interface AirlineTabsProps {
  airline: AirlineCode;
  aircraftModel?: string;
  fieldValues: FieldValue[];
  onChange: (values: FieldValue[]) => void;
  disabled?: boolean;
}

export const AirlineTabs: React.FC<AirlineTabsProps> = ({
  airline,
  aircraftModel,
  fieldValues,
  onChange,
  disabled = false
}) => {
  const airlineInfo = AIRLINES.find(a => a.code === airline);
  const compartments = getCompartmentsByAirline(airline, aircraftModel);

  const handleFieldChange = (fieldId: string | string[], value: string | string[], previousValue?: string | null | (string | null | undefined)[]) => {
    // Support batch updates: if fieldId is an array, apply all changes at once
    const ids = Array.isArray(fieldId) ? fieldId : [fieldId];
    const vals = Array.isArray(value) ? value : [value];
    const prevs = Array.isArray(previousValue) ? previousValue : [previousValue];

    const updated = [...fieldValues];
    ids.forEach((fid, i) => {
      const val = vals[i] ?? vals[0];
      const prev = prevs[i] ?? prevs[0];
      const isSettingNil = val === 'NIL' && prev !== undefined && prev !== null;
      const isClearingNil = prev === null;
      const existingIdx = updated.findIndex(v => v.fieldDefinitionId === fid);

      const entry: FieldValue = {
        fieldDefinitionId: fid,
        value: val,
        previousValue: isClearingNil ? undefined : (prev ?? (existingIdx >= 0 ? updated[existingIdx].previousValue : undefined)),
        nilSetAt: isSettingNil ? new Date().toISOString() : (isClearingNil ? undefined : (existingIdx >= 0 ? updated[existingIdx].nilSetAt : undefined)),
        updatedAt: new Date(),
        // Quién lo escribe. Fase 0 de PLAN_POR_BLOQUES.md: si no hay sesión,
        // se queda sin firma antes que firmar en falso.
        updatedBy: quienFirma() ?? (existingIdx >= 0 ? updated[existingIdx].updatedBy : undefined)
      };

      if (existingIdx >= 0) {
        updated[existingIdx] = entry;
      } else {
        updated.push(entry);
      }
    });
    onChange(updated);
  };

  // Total across all compartments; excludes numbers followed by "kg" (peso, no unidades).
  // En compartimentos paletizados (holdStyle 'ita': ITA/TAP con AKE-AKH) solo
  // cuenta el primer número del campo de contenido de cada posición.
  const totalBodegas = React.useMemo(() => {
    if (!compartments.length) return 0;
    const leerCampo = (id: string): string =>
      fieldValues.find((fv) => fv.fieldDefinitionId === id)?.value || '';
    const ids = new Set<string>();
    const contentIds = new Set<string>();
    const extraPrefixes: string[] = [];
    compartments.forEach((comp) => {
      comp.holds.forEach((h) => {
        if (comp.holdStyle === 'ita') {
          // Una posición divisible aporta sólo el modo activo (palé, o las dos
          // mitades): lo escrito en el otro modo sigue guardado pero no suma.
          if (!isPairedHold(h)) {
            activeSubHolds(h, leerCampo).forEach((sub) => contentIds.add(`${sub.id}-content`));
          }
        } else if (isPairedHold(h)) {
          ids.add(h.left.id);
          ids.add(h.right.id);
        } else {
          ids.add(h.id);
        }
      });
      if (comp.holdStyle !== 'ita' && comp.expandable) extraPrefixes.push(`${comp.id}-extra-`);
    });
    let total = 0;
    fieldValues.forEach((fv) => {
      if (ids.has(fv.fieldDefinitionId) || extraPrefixes.some((p) => fv.fieldDefinitionId.startsWith(p))) {
        total += sumNumericTokens(fv.value || '');
      } else if (contentIds.has(fv.fieldDefinitionId)) {
        total += firstNumericToken(fv.value || '');
      }
    });
    return total;
  }, [compartments, fieldValues]);

  return (
    <Card className="card-operational">
      <div className="border-b-2 border-border px-4 pt-4 pb-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-lg bg-accent/20 shrink-0">
              <Luggage className="h-5 w-5 text-accent" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold truncate">Carga de SALIDA ✈️</h2>
              <p className="text-sm text-muted-foreground truncate">{airlineInfo?.name}</p>
            </div>
          </div>
          {totalBodegas > 0 && (
            <div className="flex flex-col items-end shrink-0">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Total en bodegas</span>
              <span className="font-mono font-bold text-xl text-primary leading-tight">{totalBodegas}</span>
            </div>
          )}
        </div>
      </div>

      <CardContent className="pt-6 space-y-4">
        {airline === 'AIR_EST' && aircraftModel === '340F' ? (
          <AirEstWeightBalance
            fieldValues={fieldValues}
            onChange={onChange}
            disabled={disabled}
          />
        ) : compartments.length > 0 ? (
          <>
            {/* Sky Express: show compartments inline, codes in dialog */}
            <CompartmentsTable compartments={compartments} values={fieldValues} onChange={handleFieldChange} disabled={disabled} airline={airline} />
            {airline !== 'FEDEX' && airline !== 'AMAZON' && (
              <ComoditysDialog
                fields={getFieldsByAirline(airline)}
                values={fieldValues}
                onChange={handleFieldChange}
                disabled={disabled}
              />
            )}
          </>
        ) : (
          <AirlineFieldsTable fields={getFieldsByAirline(airline)} values={fieldValues} onChange={handleFieldChange} disabled={disabled} />
        )}
      </CardContent>
    </Card>
  );
};