"use client";

import React, { useMemo } from "react";

const MESES_ES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

interface PeriodoSelectProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  /** Formato del valor emitido: "YYYY-MM" (por defecto) o "MM / YYYY" (Liquidación Consolidada) */
  format?: "YYYY-MM" | "MM / YYYY";
  /** Cantidad de meses hacia atrás a incluir (por defecto 14) */
  mesesAtras?: number;
  /** Cantidad de meses hacia adelante a incluir (por defecto 2) */
  mesesAdelante?: number;
}

function formatValue(anio: number, mes: number, format: "YYYY-MM" | "MM / YYYY"): string {
  const mesPad = String(mes).padStart(2, "0");
  return format === "MM / YYYY" ? `${mesPad} / ${anio}` : `${anio}-${mesPad}`;
}

function formatLabel(anio: number, mes: number, format: "YYYY-MM" | "MM / YYYY"): string {
  const nombreMes = MESES_ES[mes - 1] || `Mes ${mes}`;
  const mesPad = String(mes).padStart(2, "0");
  return format === "MM / YYYY"
    ? `${mesPad} / ${anio} (${nombreMes})`
    : `${nombreMes} ${anio} (${mesPad}/${anio})`;
}

function parseValue(val: string, format: "YYYY-MM" | "MM / YYYY"): { anio: number; mes: number } | null {
  if (!val) return null;
  if (format === "MM / YYYY") {
    const parts = val.split("/").map((p) => Number(p.trim()));
    if (parts.length === 2 && parts[0] >= 1 && parts[0] <= 12 && parts[1] >= 2000) {
      return { mes: parts[0], anio: parts[1] };
    }
    return null;
  }
  const parts = val.split("-").map((p) => Number(p.trim()));
  if (parts.length === 2 && parts[0] >= 2000 && parts[1] >= 1 && parts[1] <= 12) {
    return { anio: parts[0], mes: parts[1] };
  }
  return null;
}

export default function PeriodoSelect({
  value,
  onChange,
  disabled = false,
  required = false,
  className = "w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-medium text-slate-900 dark:text-white cursor-pointer",
  format = "YYYY-MM",
  mesesAtras = 14,
  mesesAdelante = 2,
}: PeriodoSelectProps) {
  const opciones = useMemo(() => {
    const hoy = new Date();
    const baseAnio = hoy.getFullYear();
    const baseMes = hoy.getMonth() + 1;

    const list: { value: string; label: string; sortKey: number }[] = [];
    const seen = new Set<string>();

    for (let offset = mesesAdelante; offset >= -mesesAtras; offset--) {
      const d = new Date(baseAnio, baseMes - 1 + offset, 1);
      const a = d.getFullYear();
      const m = d.getMonth() + 1;
      const v = formatValue(a, m, format);
      if (!seen.has(v)) {
        seen.add(v);
        list.push({ value: v, label: formatLabel(a, m, format), sortKey: a * 100 + m });
      }
    }

    // Asegurar que el valor actual siempre esté presente en la lista
    if (value && !seen.has(value)) {
      const parsed = parseValue(value, format);
      if (parsed) {
        list.push({
          value,
          label: formatLabel(parsed.anio, parsed.mes, format),
          sortKey: parsed.anio * 100 + parsed.mes,
        });
        list.sort((a, b) => b.sortKey - a.sortKey);
      } else {
        list.unshift({ value, label: value, sortKey: 999999 });
      }
    }

    return list;
  }, [value, format, mesesAtras, mesesAdelante]);

  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      required={required}
      className={className}
    >
      {opciones.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}
