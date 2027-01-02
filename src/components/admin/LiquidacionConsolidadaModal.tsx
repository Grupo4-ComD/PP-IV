"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  FileDown,
  Building2,
  Receipt,
  Layers,
  ArrowUpRight,
  ArrowDownRight,
  Info,
  Calendar,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import PeriodoSelect from "@/components/common/PeriodoSelect";

export interface DistribucionItem {
  uf: number;
  pisoDepto: string;
  propietario: string;
  porcentual: number;
  deudaAnt: number;
  pagos: number;
  subtotal: number;
  ordinarias: number;
  extraordinarias: number;
  cargos: number;
  total: number;
}

// Datos de respaldo con la contabilidad oficial de Noviembre 2026
const MOCK_DISTRIBUCION: DistribucionItem[] = [
  { uf: 1, pisoDepto: "PB A", propietario: "Maria Arce", porcentual: 7.60, deudaAnt: 62676.20, pagos: -62676.20, subtotal: 0.00, ordinarias: 15304.08, extraordinarias: 40094.62, cargos: 0.00, total: 55398.70 },
  { uf: 2, pisoDepto: "PB B", propietario: "Ana Accorint", porcentual: 7.60, deudaAnt: 88267.24, pagos: -25626.19, subtotal: 62641.05, ordinarias: 15304.08, extraordinarias: 40094.62, cargos: 4384.87, total: 122424.62 },
  { uf: 3, pisoDepto: "PB C", propietario: "Hector Rodriguez", porcentual: 11.20, deudaAnt: 204751.60, pagos: -204752.00, subtotal: -0.40, ordinarias: 22553.38, extraordinarias: 59086.81, cargos: 0.00, total: 81639.79 },
  { uf: 4, pisoDepto: "1° A", propietario: "Yanina Candiota", porcentual: 9.20, deudaAnt: 149153.81, pagos: -60000.00, subtotal: 89153.81, ordinarias: 18525.99, extraordinarias: 48535.59, cargos: 6240.77, total: 162456.17 },
  { uf: 5, pisoDepto: "1° B", propietario: "Daniel Duarte", porcentual: 9.20, deudaAnt: 85550.78, pagos: -85550.78, subtotal: 0.00, ordinarias: 18525.99, extraordinarias: 48535.59, cargos: 5988.55, total: 73050.14 },
  { uf: 6, pisoDepto: "1° C", propietario: "Eduardo Casco", porcentual: 9.50, deudaAnt: 88345.25, pagos: -88550.78, subtotal: -205.53, ordinarias: 19130.10, extraordinarias: 50118.28, cargos: 30000.00, total: 99042.84 },
  { uf: 7, pisoDepto: "2° A", propietario: "Claudio Gianesin", porcentual: 15.70, deudaAnt: 129202.15, pagos: -129202.15, subtotal: 0.00, ordinarias: 31615.00, extraordinarias: 82827.05, cargos: -4200.00, total: 110242.05 },
  { uf: 8, pisoDepto: "2° B", propietario: "Guillermo Sciulli", porcentual: 15.70, deudaAnt: 34002.15, pagos: -34002.15, subtotal: 0.00, ordinarias: 31615.00, extraordinarias: 82827.05, cargos: -112000.00, total: 2442.05 },
  { uf: 9, pisoDepto: "2° C", propietario: "Paula Svampa", porcentual: 14.30, deudaAnt: 156982.85, pagos: -157000.00, subtotal: -17.15, ordinarias: 28795.83, extraordinarias: 75441.19, cargos: 0.00, total: 104219.88 },
];

const MOCK_ESTADO_CAJA = [
  { tipo: "saldo_anterior", detalle: "SALDO ANTERIOR ACUMULADO", ingresos: null, ordinarias: null, extraordinaria: null, saldo: 1788425.48, nota: null },
  { tipo: "ingreso", detalle: "Cobro Unidad 1 - PB A", ingresos: 62676.20, ordinarias: null, extraordinaria: null, saldo: 1851101.68, nota: null },
  { tipo: "ingreso", detalle: "Cobro Unidad 2 - PB B", ingresos: 25626.19, ordinarias: null, extraordinaria: null, saldo: 1876727.87, nota: null },
  { tipo: "ingreso", detalle: "Cobro Unidad 3 - PB C", ingresos: 204752.00, ordinarias: null, extraordinaria: null, saldo: 2081479.87, nota: null },
  { tipo: "ingreso", detalle: "Cobro Unidad 4 - 1° A", ingresos: 60000.00, ordinarias: null, extraordinaria: null, saldo: 2141479.87, nota: null },
  { tipo: "ingreso", detalle: "Cobro Unidad 5 - 1° B", ingresos: 85550.78, ordinarias: null, extraordinaria: null, saldo: 2227030.65, nota: null },
  { tipo: "ingreso", detalle: "Cobro Unidad 6 - 1° C", ingresos: 88550.78, ordinarias: null, extraordinaria: null, saldo: 2315581.43, nota: null },
  { tipo: "ingreso", detalle: "Cobro Unidad 7 - 2° A", ingresos: 129202.15, ordinarias: null, extraordinaria: null, saldo: 2444783.58, nota: null },
  { tipo: "ingreso", detalle: "Cobro Unidad 8 - 2° B", ingresos: 34002.15, ordinarias: null, extraordinaria: null, saldo: 2478785.73, nota: null },
  { tipo: "ingreso", detalle: "Cobro Unidad 9 - 2° C", ingresos: 157000.00, ordinarias: null, extraordinaria: null, saldo: 2635785.73, nota: null },
  { tipo: "egreso", detalle: "Limpieza 26-10 al 01-11 (Norma) - Dif. Aumento Nov", ingresos: null, ordinarias: 4200.00, extraordinaria: null, saldo: 2635785.73, nota: null },
  { tipo: "egreso", detalle: "Internet", ingresos: null, ordinarias: 12000.00, extraordinaria: null, saldo: 2635785.73, nota: null },
  { tipo: "egreso", detalle: "Limpieza 26-10 al 01-11 (Norma)", ingresos: null, ordinarias: 16800.00, extraordinaria: null, saldo: 2635785.73, nota: null },
  { tipo: "egreso", detalle: "Aysa", ingresos: null, ordinarias: 145427.83, extraordinaria: null, saldo: 2490357.90, nota: null },
  { tipo: "egreso", detalle: "Edenor", ingresos: null, ordinarias: 11927.44, extraordinaria: null, saldo: 2478430.46, nota: null },
  { tipo: "egreso", detalle: "Seguro", ingresos: null, ordinarias: 5930.02, extraordinaria: null, saldo: 2472500.44, nota: null },
  { tipo: "egreso", detalle: "Mario arreglo caño cisterna", ingresos: null, ordinarias: null, extraordinaria: 127560.80, saldo: 2344939.64, nota: null },
  { tipo: "egreso", detalle: "Impuestos MP", ingresos: null, ordinarias: 5084.16, extraordinaria: null, saldo: 2339855.48, nota: null },
  { tipo: "egreso", detalle: "Colocación Membrana 2B-2/3", ingresos: null, ordinarias: null, extraordinaria: 100000.00, saldo: 2339855.48, nota: null },
  { tipo: "fondo", detalle: "Cuota Extra: Fondo de reserva (Fondo)", ingresos: null, ordinarias: null, extraordinaria: 300000.00, saldo: null, nota: "Cuota para juntar fondos de reserva y obras, no representa egreso de caja" },
];

const MOCK_ESTADO_CAJA_TOTALES = {
  saldoAnteriorAcumulado: 1788425.48,
  totalIngresos: 847360.25,
  totalOrdinarias: 201369.45,
  totalExtraordinarias: 527560.80,
  totalUsoFondo: 0,
  saldoFinal: 2339855.48,
};

const formatMoney = (val: number | null | undefined): string => {
  if (val === null || val === undefined) return "-";
  return val.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

interface LiquidacionModalProps {
  isOpen: boolean;
  onClose: () => void;
  periodo?: string;
}

export default function LiquidacionConsolidadaModal({
  isOpen,
  onClose,
  periodo = "11 / 2026",
}: LiquidacionModalProps) {
  const [tabActiva, setTabActiva] = useState<"caja" | "distribucion">("caja");
  const [exportando, setExportando] = useState(false);
  const [periodoSeleccionado, setPeriodoSeleccionado] = useState(periodo || "11 / 2026");

  useEffect(() => {
    if (periodo) {
      setPeriodoSeleccionado(periodo);
    }
  }, [periodo]);

  // Estados para datos dinámicos
  const [cargandoDatos, setCargandoDatos] = useState(true);
  const [distribucion, setDistribucion] = useState<DistribucionItem[]>(MOCK_DISTRIBUCION);
  const [estadoCajaItems, setEstadoCajaItems] = useState<any[]>(MOCK_ESTADO_CAJA);
  const [totalesCaja, setTotalesCaja] = useState<any>(MOCK_ESTADO_CAJA_TOTALES);
  const [detalleCargos, setDetalleCargos] = useState<
    { uf: number; pisoDepto: string; propietario: string; concepto: string; monto: number }[]
  >([]);
  const [metaLiquidacion, setMetaLiquidacion] = useState<{ fechaVencimiento?: string; tasaMora?: number }>({});
  const [usandoMock, setUsandoMock] = useState(false);

  // Fetch a la API Route de Liquidaciones
  useEffect(() => {
    if (isOpen) {
      const cargarLiquidacion = async () => {
        try {
          setCargandoDatos(true);
          const [mesStr, anioStr] = periodoSeleccionado.split(" / ");
          const mes = mesStr ? mesStr.trim() : "11";
          const anio = anioStr ? anioStr.trim() : "2026";

          const res = await fetch(`/api/liquidaciones/${anio}/${mes}`, { cache: "no-store" });
          if (res.ok) {
            const data = await res.json();
            if (data.distribucion && data.distribucion.length > 0) {
              setDistribucion(data.distribucion);
              setEstadoCajaItems(data.estadoCaja || []);
              setTotalesCaja(data.totalesCaja || MOCK_ESTADO_CAJA_TOTALES);
              setDetalleCargos(data.detalleCargos || []);
              setMetaLiquidacion(data.meta || {});
              setUsandoMock(false);
            } else {
              // Si la BD está vacía (sin unidades), usamos mock para no romper la UI
              throw new Error("Base de datos vacía");
            }
          } else {
            throw new Error("Error en API (probablemente falla conexión BD)");
          }
        } catch (error) {
          console.warn("Usando datos de respaldo (Mock) porque la BD falló:", error);
          setDistribucion(MOCK_DISTRIBUCION);
          setEstadoCajaItems(MOCK_ESTADO_CAJA);
          setTotalesCaja(MOCK_ESTADO_CAJA_TOTALES);
          setDetalleCargos([]);
          setMetaLiquidacion({});
          setUsandoMock(true);
        } finally {
          setCargandoDatos(false);
        }
      };

      cargarLiquidacion();
    }
  }, [isOpen, periodoSeleccionado]);

  // Cálculos dinámicos de los totales de la planilla de distribución
  const totalGralDeudaAnt = distribucion.reduce((acc, item) => acc + item.deudaAnt, 0);
  const totalGralPagos = distribucion.reduce((acc, item) => acc + Math.abs(item.pagos), 0);
  const totalGralSubtotal = distribucion.reduce((acc, item) => acc + item.subtotal, 0);
  const totalGralOrdinarias = distribucion.reduce((acc, item) => acc + item.ordinarias, 0);
  const totalGralExtra = distribucion.reduce((acc, item) => acc + item.extraordinarias, 0);
  const totalGralCargos = distribucion.reduce((acc, item) => acc + item.cargos, 0);
  const totalGralTotal = distribucion.reduce((acc, item) => acc + item.total, 0);


  if (!isOpen) return null;

  const loadLogoDataUrl = async (): Promise<string | null> => {
    try {
      const res = await fetch("/logo-icon.png");
      if (!res.ok) return null;
      const blob = await res.blob();
      return await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  };

  const exportarPdfOficial2Paginas = async () => {
    try {
      setExportando(true);
      const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const logoDataUrl = await loadLogoDataUrl();
      const fechaEmisionStr = new Date().toLocaleDateString("es-AR");

      // Resolver fecha de vencimiento (mes vencido, día 15) si no vino en meta
      const [mStr, aStr] = periodoSeleccionado.split("/").map((s) => s.trim());
      const mNum = Number(mStr) || 12;
      const aNum = Number(aStr) || 2026;
      const mSig = mNum === 12 ? 1 : mNum + 1;
      const aSig = mNum === 12 ? aNum + 1 : aNum;
      const fechaVencStr =
        metaLiquidacion.fechaVencimiento ||
        `15/${String(mSig).padStart(2, "0")}/${aSig}`;

      const drawInstitutionalHeader = (subtituloDerecha: string) => {
        // Banda superior institucional
        doc.setFillColor(15, 23, 42);
        doc.rect(0, 0, 210, 4.5, "F");

        const textStartX = logoDataUrl ? 29 : 14;
        if (logoDataUrl) {
          try {
            doc.addImage(logoDataUrl, "PNG", 14, 9, 12, 12);
          } catch {
            // Si falla la imagen, continuamos sin bloquear el PDF
          }
        }

        doc.setFont("helvetica", "bold");
        doc.setFontSize(13.5);
        doc.setTextColor(15, 23, 42);
        doc.text("Consorcio de Propietarios Calle 425", textStartX, 14.5);

        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.2);
        doc.setTextColor(71, 85, 105);
        doc.text("Rodriguez Peña 1454, Santos Lugares • CUIT: 33-71167535-9", textStartX, 19.5);

        // Lado derecho
        doc.setFont("helvetica", "bold");
        doc.setFontSize(12);
        doc.setTextColor(15, 23, 42);
        doc.text("LIQUIDACIÓN DE EXPENSAS", 196, 14.2, { align: "right" });

        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.5);
        doc.setTextColor(71, 85, 105);
        doc.text(`Período: ${periodoSeleccionado}  •  ${subtituloDerecha}`, 196, 19.5, { align: "right" });

        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.4);
        doc.line(14, 24, 196, 24);
      };

      // ==========================================
      // PÁGINA 1: ESTADO DE CAJA (RENDICIÓN DE CUENTAS)
      // ==========================================
      drawInstitutionalHeader(`Emisión: ${fechaEmisionStr}`);

      // Resumen visual (4 tarjetas KPI compactas)
      const saldoAnt = Number(totalesCaja.saldoAnteriorAcumulado ?? 0);
      const totalIng = Number(totalesCaja.totalIngresos ?? 0);
      const saldoFin = Number(totalesCaja.saldoFinal ?? 0);
      const egresosCajaReales = Math.round((saldoAnt + totalIng - saldoFin) * 100) / 100;

      const kpiCards = [
        {
          label: "SALDO ANTERIOR",
          value: `$ ${formatMoney(saldoAnt)}`,
          bg: [248, 250, 252] as [number, number, number],
          border: [226, 232, 240] as [number, number, number],
          labelColor: [100, 116, 139] as [number, number, number],
          valColor: [15, 23, 42] as [number, number, number],
        },
        {
          label: "INGRESOS DEL MES",
          value: `+ $ ${formatMoney(totalIng)}`,
          bg: [236, 253, 245] as [number, number, number],
          border: [167, 243, 208] as [number, number, number],
          labelColor: [6, 95, 70] as [number, number, number],
          valColor: [5, 150, 105] as [number, number, number],
        },
        {
          label: "EGRESOS DE CAJA",
          value: `- $ ${formatMoney(Math.max(0, egresosCajaReales))}`,
          bg: [255, 241, 242] as [number, number, number],
          border: [254, 205, 211] as [number, number, number],
          labelColor: [159, 18, 57] as [number, number, number],
          valColor: [190, 18, 60] as [number, number, number],
        },
        {
          label: "SALDO FINAL EN CAJA",
          value: `$ ${formatMoney(saldoFin)}`,
          bg: [15, 23, 42] as [number, number, number],
          border: [15, 23, 42] as [number, number, number],
          labelColor: [148, 163, 184] as [number, number, number],
          valColor: [52, 211, 153] as [number, number, number],
        },
      ];

      const cardW = 43.25;
      const cardGap = 3;
      kpiCards.forEach((c, idx) => {
        const x = 14 + idx * (cardW + cardGap);
        doc.setFillColor(...c.bg);
        doc.setDrawColor(...c.border);
        doc.setLineWidth(0.3);
        doc.roundedRect(x, 27.5, cardW, 14.5, 2, 2, "FD");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(6.5);
        doc.setTextColor(...c.labelColor);
        doc.text(c.label, x + 3, 32.5);
        doc.setFontSize(9.5);
        doc.setTextColor(...c.valColor);
        doc.text(c.value, x + 3, 39);
      });

      doc.setFont("helvetica", "bold");
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text("1. ESTADO DE CAJA", 105, 49, { align: "center" });

      const bodyCaja: any[] = estadoCajaItems.map((item) => {
        const isSaldoAnt = item.tipo === "saldo_anterior";
        const isFondo = item.tipo === "fondo";
        const isUsoFondo = item.tipo === "uso_fondo";
        const rowFill = isSaldoAnt
          ? [241, 245, 249]
          : isFondo
          ? [239, 246, 255]
          : isUsoFondo
          ? [255, 251, 235]
          : undefined;

        return [
          {
            content: item.detalle,
            styles: {
              fontStyle: isSaldoAnt ? "bold" : isFondo ? "italic" : "normal",
              textColor: isFondo ? [30, 64, 175] : isUsoFondo ? [146, 64, 14] : [15, 23, 42],
              fillColor: rowFill,
            },
          },
          {
            content: item.ingresos ? formatMoney(item.ingresos) : "",
            styles: {
              textColor: [5, 150, 105],
              fontStyle: "bold",
              fillColor: rowFill,
            },
          },
          {
            content: item.ordinarias ? formatMoney(item.ordinarias) : "",
            styles: {
              textColor: [190, 18, 60],
              fillColor: rowFill,
            },
          },
          {
            content: item.extraordinaria ? formatMoney(item.extraordinaria) : "",
            styles: {
              textColor: isFondo ? [30, 64, 175] : [190, 18, 60],
              fontStyle: isFondo ? "italic" : "normal",
              fillColor: rowFill,
            },
          },
          {
            content: item.usoFondo ? formatMoney(item.usoFondo) : "",
            styles: {
              textColor: [180, 83, 9],
              fontStyle: item.usoFondo ? "bold" : "normal",
              fillColor: rowFill,
            },
          },
          {
            content:
              item.saldo !== null && item.saldo !== undefined
                ? isSaldoAnt
                  ? `$ ${formatMoney(item.saldo)}`
                  : formatMoney(item.saldo)
                : "--",
            styles: {
              fontStyle: "bold",
              textColor: isFondo ? [100, 116, 139] : [15, 23, 42],
              fillColor: rowFill,
            },
          },
        ];
      });

      // Fila final de Totales (fondo oscuro elegante)
      bodyCaja.push([
        { content: "TOTALES DEL PERÍODO", styles: { fontStyle: "bold", fillColor: [30, 41, 59], textColor: [255, 255, 255] } },
        { content: formatMoney(totalIng), styles: { fontStyle: "bold", fillColor: [30, 41, 59], textColor: [110, 231, 183] } },
        { content: formatMoney(totalesCaja.totalOrdinarias), styles: { fontStyle: "bold", fillColor: [30, 41, 59], textColor: [253, 164, 175] } },
        { content: formatMoney(totalesCaja.totalExtraordinarias), styles: { fontStyle: "bold", fillColor: [30, 41, 59], textColor: [253, 164, 175] } },
        { content: formatMoney(totalesCaja.totalUsoFondo ?? 0), styles: { fontStyle: "bold", fillColor: [30, 41, 59], textColor: [252, 211, 77] } },
        { content: `$ ${formatMoney(saldoFin)}`, styles: { fontStyle: "bold", fillColor: [30, 41, 59], textColor: [255, 255, 255] } },
      ]);

      autoTable(doc, {
        startY: 52.5,
        margin: { left: 14, right: 14, bottom: 18 },
        head: [["DETALLE / MOVIMIENTO", "INGRESOS ($)", "ORDINARIAS ($)", "EXTRAORD. ($)", "USO FONDO ($)", "SALDO ($)"]],
        body: bodyCaja,
        theme: "grid",
        styles: {
          fontSize: 7.2,
          cellPadding: 1.9,
          lineColor: [226, 232, 240],
          lineWidth: 0.2,
          valign: "middle",
        },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        headStyles: {
          fillColor: [241, 245, 249],
          textColor: [15, 23, 42],
          fontStyle: "bold",
          fontSize: 6.8,
          lineColor: [148, 163, 184],
          lineWidth: 0.25,
        },
        columnStyles: {
          0: { cellWidth: 62 },
          1: { cellWidth: 23, halign: "right" },
          2: { cellWidth: 23, halign: "right" },
          3: { cellWidth: 23, halign: "right" },
          4: { cellWidth: 23, halign: "right" },
          5: { cellWidth: 28, halign: "right" },
        },
      });

      // ==========================================
      // PÁGINA 2: PLANILLA DE DISTRIBUCIÓN (9 UFs)
      // ==========================================
      doc.addPage("portrait");
      drawInstitutionalHeader(`Vencimiento: ${fechaVencStr}`);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text(`2. PLANILLA DE DISTRIBUCIÓN — PERÍODO ${periodoSeleccionado}`, 105, 31, { align: "center" });

      const bodyDist: any[] = distribucion.map((item) => [
        {
          content: `${item.uf} - ${item.pisoDepto} - ${item.propietario}`,
          styles: { fontStyle: "bold", textColor: [15, 23, 42] },
        },
        { content: `${item.porcentual.toFixed(2)}%`, styles: { textColor: [71, 85, 105] } },
        { content: formatMoney(item.deudaAnt), styles: { textColor: [51, 65, 85] } },
        {
          content: item.pagos !== 0 ? `- ${formatMoney(Math.abs(item.pagos))}` : "0,00",
          styles: { textColor: [5, 150, 105], fontStyle: item.pagos !== 0 ? "bold" : "normal" },
        },
        {
          content: formatMoney(item.subtotal),
          styles: {
            fontStyle: item.subtotal > 0.01 ? "bold" : "normal",
            textColor: item.subtotal > 0.01 ? [190, 18, 60] : [51, 65, 85],
          },
        },
        { content: formatMoney(item.ordinarias), styles: { textColor: [51, 65, 85] } },
        { content: formatMoney(item.extraordinarias), styles: { textColor: [51, 65, 85] } },
        {
          content: formatMoney(item.cargos),
          styles: {
            fontStyle: item.cargos !== 0 ? "bold" : "normal",
            textColor:
              item.cargos > 0 ? [190, 18, 60] : item.cargos < 0 ? [3, 105, 161] : [100, 116, 139],
          },
        },
        {
          content:
            item.total < 0
              ? `- $ ${formatMoney(Math.abs(item.total))}`
              : `$ ${formatMoney(item.total)}`,
          styles: {
            fontStyle: "bold",
            fontSize: 7.6,
            fillColor: [241, 245, 249],
            textColor: item.total < 0 ? [5, 150, 105] : [15, 23, 42],
          },
        },
      ]);

      // Fila Totales Generales (fondo oscuro elegante)
      bodyDist.push([
        { content: "TOTALES GENERALES", styles: { fontStyle: "bold", fillColor: [30, 41, 59], textColor: [255, 255, 255] } },
        { content: "100.00%", styles: { fontStyle: "bold", fillColor: [30, 41, 59], textColor: [255, 255, 255] } },
        { content: formatMoney(totalGralDeudaAnt), styles: { fontStyle: "bold", fillColor: [30, 41, 59], textColor: [255, 255, 255] } },
        { content: `- ${formatMoney(totalGralPagos)}`, styles: { fontStyle: "bold", fillColor: [30, 41, 59], textColor: [110, 231, 183] } },
        { content: formatMoney(totalGralSubtotal), styles: { fontStyle: "bold", fillColor: [30, 41, 59], textColor: [255, 255, 255] } },
        { content: formatMoney(totalGralOrdinarias), styles: { fontStyle: "bold", fillColor: [30, 41, 59], textColor: [255, 255, 255] } },
        { content: formatMoney(totalGralExtra), styles: { fontStyle: "bold", fillColor: [30, 41, 59], textColor: [255, 255, 255] } },
        { content: formatMoney(totalGralCargos), styles: { fontStyle: "bold", fillColor: [30, 41, 59], textColor: [255, 255, 255] } },
        { content: `$ ${formatMoney(totalGralTotal)}`, styles: { fontStyle: "bold", fontSize: 7.8, fillColor: [15, 23, 42], textColor: [52, 211, 153] } },
      ]);

      autoTable(doc, {
        startY: 34.5,
        margin: { left: 14, right: 14, bottom: 18 },
        head: [
          [
            "UNIDAD / PROPIETARIO",
            "%",
            "DEUDA ANT.",
            "PAGOS",
            "SUBTOTAL",
            "ORDINARIAS",
            "EXTRAORD.",
            "CARGOS",
            "TOTAL ($)",
          ],
        ],
        body: bodyDist,
        theme: "grid",
        styles: {
          fontSize: 6.9,
          cellPadding: 2,
          lineColor: [226, 232, 240],
          lineWidth: 0.2,
          valign: "middle",
        },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        headStyles: {
          fillColor: [241, 245, 249],
          textColor: [15, 23, 42],
          fontStyle: "bold",
          fontSize: 6.6,
          lineColor: [148, 163, 184],
          lineWidth: 0.25,
          halign: "center",
        },
        columnStyles: {
          0: { cellWidth: 42, halign: "left" },
          1: { cellWidth: 12, halign: "center" },
          2: { cellWidth: 18, halign: "right" },
          3: { cellWidth: 18, halign: "right" },
          4: { cellWidth: 17, halign: "right" },
          5: { cellWidth: 18, halign: "right" },
          6: { cellWidth: 18, halign: "right" },
          7: { cellWidth: 17, halign: "right" },
          8: { cellWidth: 22, halign: "right" },
        },
      });

      let cursorY = (doc as any).lastAutoTable.finalY || 145;

      // Mini-tabla: Detalle de Cargos y Descuentos del Período
      if (detalleCargos.length > 0) {
        cursorY += 7;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8.5);
        doc.setTextColor(15, 23, 42);
        doc.text("DETALLE DE CARGOS Y DESCUENTOS DEL PERÍODO", 14, cursorY);

        autoTable(doc, {
          startY: cursorY + 2.5,
          margin: { left: 14, right: 14, bottom: 18 },
          head: [["UNIDAD / PROPIETARIO", "CONCEPTO", "IMPORTE ($)"]],
          body: detalleCargos.map((c) => {
            const conceptoMostrar = (c.concepto || "").toUpperCase().includes("MORA")
              ? "Intereses por mora"
              : c.concepto;
            return [
              `${c.uf} - ${c.pisoDepto} (${c.propietario})`,
              conceptoMostrar,
              {
                content: `${c.monto < 0 ? "- " : "+ "}$ ${formatMoney(Math.abs(c.monto))}`,
                styles: {
                  fontStyle: "bold",
                  textColor: c.monto < 0 ? [3, 105, 161] : [190, 18, 60],
                },
              },
            ];
          }),
          theme: "grid",
          styles: {
            fontSize: 7.2,
            cellPadding: 1.7,
            lineColor: [226, 232, 240],
            lineWidth: 0.2,
          },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          headStyles: {
            fillColor: [241, 245, 249],
            textColor: [51, 65, 85],
            fontStyle: "bold",
            fontSize: 7,
          },
          columnStyles: {
            0: { cellWidth: 52 },
            1: { cellWidth: 100 },
            2: { cellWidth: 30, halign: "right" },
          },
        });
        cursorY = (doc as any).lastAutoTable.finalY || cursorY + 20;
      }

      // Verificar espacio disponible antes del recuadro de pago y firmas
      if (cursorY > 212) {
        doc.addPage("portrait");
        drawInstitutionalHeader(`Vencimiento: ${fechaVencStr}`);
        cursorY = 30;
      }

      const portalUrl =
        typeof window !== "undefined" &&
          window.location?.origin &&
          !window.location.hostname.includes("localhost")
          ? window.location.origin
          : "";

      // Recuadro destacado de Datos de Pago y Vencimiento
      const payBoxY = cursorY + 7;
      const payBoxH = portalUrl ? 31.5 : 26.5;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.35);
      doc.roundedRect(14, payBoxY, 182, payBoxH, 2, 2, "FD");
      // Barra lateral verde esmeralda
      doc.setFillColor(16, 185, 129);
      doc.rect(14, payBoxY, 2.5, payBoxH, "F");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text("DATOS PARA TRANSFERENCIA BANCARIA", 20, payBoxY + 6);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      doc.text("Alias:", 20, payBoxY + 11.5);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(5, 150, 105);
      doc.text("consorciorpena1454", 30, payBoxY + 11.5);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text("CUIT Consorcio: 33-71167535-9", 20, payBoxY + 16);

      // Lado derecho del recuadro: vencimiento
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(190, 18, 60);
      doc.text(`Vencimiento: ${fechaVencStr}`, 192, payBoxY + 11.5, { align: "right" });

      // Franja informativa para nuevos usuarios del portal web
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(20, payBoxY + 18.5, 192, payBoxY + 18.5);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(67, 56, 202);
      doc.text(
        "Portal Web del Consorcio: Para acceder, pida sus credenciales a la administración para controlar sus expensas desde la web.",
        20,
        payBoxY + 23.2,
        { maxWidth: 172 }
      );
      if (portalUrl) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(71, 85, 105);
        doc.text("Ingresar en:", 20, payBoxY + 28.5);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(37, 99, 235);
        doc.textWithLink(portalUrl, 36.5, payBoxY + 28.5, { url: portalUrl });
        const linkW = doc.getTextWidth(portalUrl);
        doc.setDrawColor(37, 99, 235);
        doc.setLineWidth(0.2);
        doc.line(36.5, payBoxY + 29.3, 36.5 + linkW, payBoxY + 29.3);
      }

      // Firmas
      const firmasY = Math.min(payBoxY + payBoxH + 17, 266);
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.35);
      doc.line(30, firmasY, 85, firmasY);
      doc.line(125, firmasY, 180, firmasY);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(51, 65, 85);
      doc.text("Firma Administración", 57.5, firmasY + 5, { align: "center" });
      doc.text("Sello Consorcio", 152.5, firmasY + 5, { align: "center" });

      // Pie de página consistente en TODAS las hojas
      const totalPages = doc.getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.25);
        doc.line(14, 281, 196, 281);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text(
          `Consorcio de Propietarios Calle 425 • Emitido el ${fechaEmisionStr}`,
          14,
          286
        );
        doc.text(`Página ${i} de ${totalPages}`, 196, 286, { align: "right" });
      }

      // Descargar
      doc.save(`Liquidacion_Consorcio_Calle425_${periodoSeleccionado.replace(/[^a-zA-Z0-9]/g, "_")}.pdf`);
    } catch (err) {
      console.error("Error al exportar liquidación:", err);
    } finally {
      setExportando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 w-full max-w-5xl rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden max-h-[92vh] flex flex-col">

        {/* Loader Overlay */}
        {cargandoDatos && (
          <div className="absolute inset-0 z-10 bg-white/50 dark:bg-slate-900/50 backdrop-blur-sm flex items-center justify-center flex-col gap-3">
            <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
            <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              Calculando Prorrateos Dinámicos...
            </span>
          </div>
        )}

        {/* Header Modal */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-base">
                Liquidación Oficial de Expensas — Consorcio Calle 425
              </h3>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-xs text-slate-500 font-medium">Período:</span>
                <PeriodoSelect
                  value={periodoSeleccionado}
                  onChange={setPeriodoSeleccionado}
                  format="MM / YYYY"
                  className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-lg px-2 py-0.5 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                />
                <span className="text-xs text-slate-400">• {distribucion.length} Unidades Funcionales</span>
                {usandoMock && <span className="ml-1 text-amber-500 font-medium text-xs">(Modo Prueba)</span>}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Selector de Tabs */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 px-6 bg-slate-50/30 dark:bg-slate-950/20">
          <button
            onClick={() => setTabActiva("caja")}
            className={`py-3 px-4 text-xs font-bold border-b-2 transition flex items-center gap-1.5 cursor-pointer ${tabActiva === "caja"
                ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            <span>1. Estado de Caja (Rendición de Cuentas)</span>
          </button>
          <button
            onClick={() => setTabActiva("distribucion")}
            className={`py-3 px-4 text-xs font-bold border-b-2 transition flex items-center gap-1.5 cursor-pointer ${tabActiva === "distribucion"
                ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>2. Planilla de Distribución ({distribucion.length} UFs)</span>
          </button>
        </div>

        {/* Contenido según Tab */}
        <div className="p-6 overflow-y-auto flex-1 text-xs">
          {tabActiva === "caja" ? (
            /* HOJA 1: ESTADO DE CAJA */
            <div className="space-y-4">
              {/* Resumen & Reglas Financieras */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    Saldo Anterior Acumulado:
                  </span>
                  <span className="font-bold text-sm text-slate-900 dark:text-white font-mono">
                    ${formatMoney(totalesCaja.saldoAnteriorAcumulado ?? 0)}
                  </span>
                </div>
                <div className="flex items-center justify-between p-3 bg-emerald-50/50 dark:bg-emerald-950/30 rounded-xl border border-emerald-200 dark:border-emerald-800/50">
                  <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                    Saldo Final Real en Caja:
                  </span>
                  <span className="font-bold text-sm text-emerald-700 dark:text-emerald-300 font-mono">
                    ${totalesCaja.saldoFinal.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              {/* Aclaraciones Contables Clave */}
              <div className="p-3 bg-amber-50/60 dark:bg-amber-950/30 rounded-xl border border-amber-200/80 dark:border-amber-800/50 text-[11px] text-amber-900 dark:text-amber-300 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 text-amber-600" />
                  <span>Aclaración sobre Egresos, Compensaciones y Fondos:</span>
                </div>
                <p>
                  • <strong>Recupero:</strong> Gasto de materiales ya descontado que se recupera de expensas, no descuenta de saldo nuevamente.
                </p>
                <p>
                  • <strong>Multas y Compensaciones (Ej. Limpieza):</strong> Se imputan en los cargos de las UFs. No requieren desembolso de caja directo.
                </p>
                <p>
                  • <strong>Fondo de Reserva:</strong> Cuota para juntar fondos de obras, no representa egreso de caja general.
                </p>
                <p>
                  • <strong>Uso Fondo:</strong> Gasto abonado con el Fondo de Reserva; descuenta del saldo en caja, pero no se cobra en las expensas.
                </p>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto shadow-xs">
                <table className="w-full text-left">
                  <thead className="bg-slate-100 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="p-2.5">Detalle / Movimiento</th>
                      <th className="p-2.5 text-right text-emerald-600">Ingresos</th>
                      <th className="p-2.5 text-right">Ordinarias</th>
                      <th className="p-2.5 text-right">Extraordinaria</th>
                      <th className="p-2.5 text-right text-amber-600 dark:text-amber-400">Uso Fondo</th>
                      <th className="p-2.5 text-right">Saldo en Caja</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-slate-700 dark:text-slate-300">
                    {estadoCajaItems.map((item, idx) => (
                      <tr
                        key={idx}
                        className={`hover:bg-slate-50/50 dark:hover:bg-slate-800/30 ${
                          item.tipo === "recupero" || item.tipo === "fondo" || item.tipo === "uso_fondo"
                            ? "bg-amber-50/30 dark:bg-amber-950/15"
                            : ""
                        }`}
                      >
                        <td className="p-2.5">
                          <div className="flex flex-col">
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              {item.detalle}
                            </span>
                            {item.nota && (
                              <span className="text-[10px] text-amber-700 dark:text-amber-400">
                                ℹ️ {item.nota}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-2.5 text-right text-emerald-600 font-mono font-medium">
                          {item.ingresos ? `$${formatMoney(item.ingresos)}` : "-"}
                        </td>
                        <td className="p-2.5 text-right text-slate-600 dark:text-slate-300 font-mono font-medium">
                          {item.ordinarias ? `$${formatMoney(item.ordinarias)}` : "-"}
                        </td>
                        <td className="p-2.5 text-right text-indigo-600 dark:text-indigo-400 font-mono font-medium">
                          {item.extraordinaria ? `$${formatMoney(item.extraordinaria)}` : "-"}
                        </td>
                        <td className="p-2.5 text-right text-amber-700 dark:text-amber-400 font-mono font-semibold">
                          {item.usoFondo ? `$${formatMoney(item.usoFondo)}` : "-"}
                        </td>
                        <td className="p-2.5 text-right font-mono font-semibold text-slate-900 dark:text-white">
                          {item.saldo !== null ? `$${formatMoney(item.saldo)}` : "-"}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-slate-100 dark:bg-slate-800/80 font-bold text-slate-900 dark:text-white">
                      <td className="p-2.5">TOTALES DEL PERÍODO</td>
                      <td className="p-2.5 text-right text-emerald-600 font-mono">
                        ${formatMoney(totalesCaja.totalIngresos)}
                      </td>
                      <td className="p-2.5 text-right font-mono">
                        ${formatMoney(totalesCaja.totalOrdinarias)}
                      </td>
                      <td className="p-2.5 text-right text-indigo-600 dark:text-indigo-400 font-mono">
                        ${formatMoney(totalesCaja.totalExtraordinarias)}
                      </td>
                      <td className="p-2.5 text-right text-amber-700 dark:text-amber-400 font-mono">
                        ${formatMoney(totalesCaja.totalUsoFondo ?? 0)}
                      </td>
                      <td className="p-2.5 text-right text-emerald-600 dark:text-emerald-400 font-mono font-extrabold text-sm">
                        ${formatMoney(totalesCaja.saldoFinal)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* HOJA 2: PLANILLA DE DISTRIBUCIÓN */
            <div className="space-y-4">
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto shadow-xs">
                <table className="w-full text-left min-w-[700px]">
                  <thead className="bg-slate-100 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="p-2">Unidad</th>
                      <th className="p-2 text-center">%</th>
                      <th className="p-2 text-right">Deuda Ant.</th>
                      <th className="p-2 text-right text-emerald-600">Pagos</th>
                      <th className="p-2 text-right">Subtotal</th>
                      <th className="p-2 text-right">Ordinarias</th>
                      <th className="p-2 text-right">Extraord.</th>
                      <th className="p-2 text-right">Cargos</th>
                      <th className="p-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-slate-700 dark:text-slate-300">
                    {distribucion.map((item) => (
                      <tr key={item.uf} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                        <td className="p-2 font-medium">{item.uf} - {item.pisoDepto}</td>
                        <td className="p-2 text-center text-slate-500">{item.porcentual.toFixed(2)}%</td>
                        <td className="p-2 text-right font-mono">${formatMoney(item.deudaAnt)}</td>
                        <td className="p-2 text-right text-emerald-600 font-mono font-medium">
                          - ${formatMoney(Math.abs(item.pagos))}
                        </td>
                        <td className="p-2 text-right font-mono">${formatMoney(item.subtotal)}</td>
                        <td className="p-2 text-right font-mono">${formatMoney(item.ordinarias)}</td>
                        <td className="p-2 text-right font-mono">${formatMoney(item.extraordinarias)}</td>
                        <td className={`p-2 text-right font-mono ${item.cargos > 0 ? "text-rose-600 font-bold" : ""}`}>
                          ${formatMoney(item.cargos)}
                        </td>
                        <td className="p-2 text-right font-mono font-bold">
                          {item.total < 0 ? (
                            <span className="text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                              -${formatMoney(Math.abs(item.total))}
                              <span className="text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 px-1 py-0.2 rounded border border-emerald-200 dark:border-emerald-800">
                                A favor
                              </span>
                            </span>
                          ) : (
                            <span className="text-slate-900 dark:text-white">
                              ${formatMoney(item.total)}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-slate-100 dark:bg-slate-800/80 font-bold text-slate-900 dark:text-white">
                      <td className="p-2">TOTALES</td>
                      <td className="p-2 text-center">100%</td>
                      <td className="p-2 text-right font-mono">${formatMoney(totalGralDeudaAnt)}</td>
                      <td className="p-2 text-right text-emerald-600 font-mono">- ${formatMoney(totalGralPagos)}</td>
                      <td className="p-2 text-right font-mono">${formatMoney(totalGralSubtotal)}</td>
                      <td className="p-2 text-right font-mono">${formatMoney(totalGralOrdinarias)}</td>
                      <td className="p-2 text-right font-mono">${formatMoney(totalGralExtra)}</td>
                      <td className="p-2 text-right font-mono">${formatMoney(totalGralCargos)}</td>
                      <td className="p-2 text-right text-emerald-600 dark:text-emerald-400 font-extrabold font-mono">
                        ${formatMoney(totalGralTotal)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {detalleCargos.length > 0 && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
                  <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 font-bold text-slate-700 dark:text-slate-200 text-[11px] uppercase tracking-wider">
                    Detalle de Cargos y Descuentos del Período
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100/70 dark:bg-slate-800/50 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="p-2">Unidad / Propietario</th>
                        <th className="p-2">Concepto</th>
                        <th className="p-2 text-right">Importe</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                      {detalleCargos.map((c, idx) => {
                        const conceptoMostrar = (c.concepto || "").toUpperCase().includes("MORA")
                          ? "Intereses por mora"
                          : c.concepto;
                        return (
                          <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                            <td className="p-2 font-medium text-slate-800 dark:text-slate-200">
                              {c.uf} - {c.pisoDepto} ({c.propietario})
                            </td>
                            <td className="p-2 text-slate-600 dark:text-slate-300">{conceptoMostrar}</td>
                            <td
                              className={`p-2 text-right font-mono font-bold ${
                                c.monto < 0
                                  ? "text-sky-600 dark:text-sky-400"
                                  : "text-rose-600 dark:text-rose-400"
                              }`}
                            >
                              {c.monto < 0 ? "- " : "+ "}${formatMoney(Math.abs(c.monto))}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer con Acciones */}
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 flex items-center justify-between">
          <button
            onClick={exportarPdfOficial2Paginas}
            disabled={exportando || cargandoDatos}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-600/25 transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <FileDown className="w-4 h-4" />
            <span>{exportando ? "Generando Liquidación..." : "Descargar Liquidación Oficial (PDF 2 Hojas)"}</span>
          </button>

          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
