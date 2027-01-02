"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  CheckCircle2,
  AlertCircle,
  FileText,
  CreditCard,
  Building2,
  ExternalLink,
  Download,
  Loader2,
  ShieldCheck,
  Percent,
} from "lucide-react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

export interface ConciliarExpensaData {
  id: string | number;
  unidad_id: string | number;
  periodo_mes: number;
  periodo_anio: number;
  total_pagar: number;
  estado: string;
  comprobante_url?: string | null;
  fecha_pago?: string | null;
  unidades?: {
    numero_uf: number;
    piso_depto: string;
    propietario_nombre: string;
  } | null;
}

interface ConciliarPagoModalProps {
  isOpen: boolean;
  onClose: () => void;
  expensa: ConciliarExpensaData | null;
  onConciliado: () => void;
}

export default function ConciliarPagoModal({
  isOpen,
  onClose,
  expensa,
  onConciliado,
}: ConciliarPagoModalProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pagoId, setPagoId] = useState<string | null>(null);
  const [pagoReal, setPagoReal] = useState<any | null>(null);
  const [pagosLista, setPagosLista] = useState<any[]>([]);
  const [montoAjustado, setMontoAjustado] = useState<number | string>("");
  const [reciboDigital, setReciboDigital] = useState<any | null>(null);
  const [imgError, setImgError] = useState(false);
  const [tasaMpPorc, setTasaMpPorc] = useState<number>(0.6);

  const seleccionarPago = (pago: any, currentExp: ConciliarExpensaData) => {
    const bruto = Number(pago.monto_bruto || pago.monto || currentExp.total_pagar);
    const retencion = Number(pago.retencion_mp ?? (bruto * (tasaMpPorc / 100)).toFixed(2));
    const neto = Number(pago.monto_neto ?? (bruto - retencion).toFixed(2));
    setPagoId(pago.id);
    setPagoReal(pago);
    setMontoAjustado(bruto);
    if (pago.estado === "aprobado") {
      setReciboDigital({
        reciboNumero: `REC-${pago.periodo_anio}${String(pago.periodo_mes).padStart(2, "0")}-${String(pago.id).padStart(4, "0")}`,
        fechaEmision: pago.fecha_pago || pago.created_at || new Date().toISOString(),
        unidad: `UF ${currentExp.unidades?.numero_uf || currentExp.unidad_id} - ${currentExp.unidades?.piso_depto || ""}`,
        propietario: currentExp.unidades?.propietario_nombre || "",
        montoBruto: bruto,
        comisionMp: retencion,
        montoNetoAcreditado: neto,
        aliasDestino: "consorciorpena1454",
      });
    } else {
      setReciboDigital(null);
    }
  };

  const seleccionarPagosCombinados = (aprobados: any[], currentExp: ConciliarExpensaData) => {
    const sumaBruto = Math.round(
      aprobados.reduce((acc, p) => acc + Number(p.monto_bruto || p.monto || 0), 0) * 100
    ) / 100;
    const sumaRetencion = Math.round(
      aprobados.reduce((acc, p) => acc + Number(p.retencion_mp ?? (Number(p.monto_bruto || p.monto || 0) * (tasaMpPorc / 100))), 0) * 100
    ) / 100;
    const sumaNeto = Math.round((sumaBruto - sumaRetencion) * 100) / 100;
    const ultimo = aprobados[0];
    setPagoId("__TODOS__");
    setPagoReal(ultimo);
    setMontoAjustado(sumaBruto);
    setReciboDigital({
      reciboNumero: `REC-${ultimo.periodo_anio}${String(ultimo.periodo_mes).padStart(2, "0")}-CONS-${aprobados.length}`,
      fechaEmision: ultimo.fecha_pago || ultimo.created_at || new Date().toISOString(),
      unidad: `UF ${currentExp.unidades?.numero_uf || currentExp.unidad_id} - ${currentExp.unidades?.piso_depto || ""}`,
      propietario: currentExp.unidades?.propietario_nombre || "",
      montoBruto: sumaBruto,
      comisionMp: sumaRetencion,
      montoNetoAcreditado: sumaNeto,
      cantidadPagos: aprobados.length,
      aliasDestino: "consorciorpena1454",
    });
  };

  useEffect(() => {
    fetch("/api/configuracion")
      .then((r) => r.json())
      .then((data) => {
        if (data.comision_pasarela_mp != null) {
          setTasaMpPorc(Number(data.comision_pasarela_mp));
        }
      })
      .catch((err) => console.warn("Error cargando config MP:", err));
  }, []);

  // Buscar si existe un pago registrado en tabla pagos_vecinos
  useEffect(() => {
    if (!isOpen || !expensa) {
      setReciboDigital(null);
      setErrorMsg(null);
      setPagoId(null);
      setPagoReal(null);
      setPagosLista([]);
      setMontoAjustado("");
      setImgError(false);
      return;
    }
    setImgError(false);

    const currentExpensa = expensa;

    async function buscarPago() {
      try {
        const res = await fetch(
          `/api/pagos?unidadId=${currentExpensa.unidad_id}&periodoMes=${currentExpensa.periodo_mes}&periodoAnio=${currentExpensa.periodo_anio}`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const pagos: any[] = await res.json();
          if (pagos && pagos.length > 0) {
            setPagosLista(pagos);
            const aprobados = pagos.filter((p) => p.estado === "aprobado");
            const pagoPrincipal = aprobados.length > 0 ? aprobados[0] : pagos[0];
            seleccionarPago(pagoPrincipal, currentExpensa);
          } else {
            setPagosLista([]);
            setMontoAjustado(Number(currentExpensa.total_pagar));
          }
        } else {
          setPagosLista([]);
          setMontoAjustado(Number(currentExpensa.total_pagar));
        }
      } catch (err) {
        console.warn("Error buscando pago asociado:", err);
        setPagosLista([]);
        setMontoAjustado(Number(currentExpensa.total_pagar));
      }
    }

    buscarPago();
  }, [isOpen, expensa]);

  if (!isOpen || !expensa) return null;

  const totalExpensa = Number(expensa.total_pagar) || 0;
  const montoBruto = Number(
    reciboDigital?.montoBruto ??
    (montoAjustado !== "" && !isNaN(Number(montoAjustado))
      ? Number(montoAjustado)
      : (pagoReal ? (pagoReal.monto_bruto || pagoReal.monto) : totalExpensa))
  );
  const comisionMp = Number(reciboDigital?.comisionMp ?? (montoBruto * (tasaMpPorc / 100)).toFixed(2));
  const montoNeto = Number(reciboDigital?.montoNetoAcreditado ?? (montoBruto - comisionMp).toFixed(2));
  const diferenciaPago = Math.round((montoBruto - totalExpensa) * 100) / 100;
  const comprobanteEfectivo = expensa.comprobante_url || pagoReal?.comprobante_url;
  const mesesNombres = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
  ];
  const nombreMes = mesesNombres[expensa.periodo_mes - 1] || "Mes";

  const handleAccion = async (accion: "aprobar" | "rechazar") => {
    setLoading(true);
    setErrorMsg(null);

    try {
      // 1. Si no hay pagoId específico, registrar primero la persistencia si aún no existía
      let currentPagoId = pagoId;
      if (!currentPagoId) {
        const resCrear = await fetch("/api/pagos", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            unidadId: expensa.unidad_id,
            expensaId: expensa.id,
            monto: montoBruto,
            montoBruto,
            periodoMes: expensa.periodo_mes,
            periodoAnio: expensa.periodo_anio,
            comprobanteUrl: expensa.comprobante_url,
            origen: "vecino",
          }),
        });

        if (!resCrear.ok) {
          throw new Error("No se pudo inicializar el registro del pago");
        }
        const dataCrear = await resCrear.json();
        currentPagoId = dataCrear.id;
        setPagoId(dataCrear.id);
      }

      // 2. Conciliar a través del endpoint PATCH /api/pagos
      const res = await fetch("/api/pagos", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pagoId: currentPagoId,
          expensaId: expensa.id,
          montoAjustado: montoBruto,
          accion,
        }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "Error al procesar la conciliación");
      }

      const resData = await res.json();

      if (accion === "aprobar") {
        setReciboDigital(resData.reciboDigital);
        onConciliado();
      } else {
        onConciliado();
        onClose();
      }
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || "Ocurrió un error al procesar el pago");
    } finally {
      setLoading(false);
    }
  };

  // Descarga del Recibo Oficial en PDF
  const descargarReciboPdf = () => {
    try {
      const doc = new jsPDF();

      // Marco
      doc.setDrawColor(30, 41, 59);
      doc.setLineWidth(0.8);
      doc.rect(14, 14, 182, 250);

      // Encabezado
      doc.setFont("helvetica", "bold");
      doc.setFontSize(16);
      doc.setTextColor(15, 23, 42);
      doc.text("CONSORCIO DE PROPIETARIOS CALLE 425", 20, 26);

      doc.setFontSize(9);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(100, 116, 139);
      doc.text("Rodriguez Peña 1454, Santos Lugares • CUIT: 33-71167535-9", 20, 32);

      doc.setDrawColor(226, 232, 240);
      doc.line(20, 36, 190, 36);

      // Título del Recibo
      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      doc.setTextColor(5, 150, 105);
      doc.text("RECIBO OFICIAL DE COBRANZA", 20, 46);

      const fechaReciboStr = (() => {
        const raw = reciboDigital?.fechaEmision;
        if (!raw) return new Date().toLocaleDateString("es-AR");
        if (typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
          const [y, m, d] = raw.split("-");
          return `${d}/${m}/${y}`;
        }
        return new Date(raw).toLocaleDateString("es-AR");
      })();

      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(`N°: ${reciboDigital?.reciboNumero || `REC-${expensa.periodo_anio}${String(expensa.periodo_mes).padStart(2, "0")}-0001`}`, 140, 46);
      doc.text(`Fecha: ${fechaReciboStr}`, 140, 52);

      // Datos de la Unidad
      autoTable(doc, {
        startY: 58,
        theme: "plain",
        styles: { fontSize: 9, cellPadding: 2 },
        body: [
          ["Unidad Funcional:", `UF ${expensa.unidades?.numero_uf || expensa.unidad_id} (${expensa.unidades?.piso_depto || "—"})`],
          ["Propietario / Residente:", `${expensa.unidades?.propietario_nombre || "—"}`],
          ["Período Liquidado:", `${nombreMes} ${expensa.periodo_anio}`],
          ["Alias de Pago:", "consorciorpena1454 (Mercado Pago / CVU)"],
          ["Estado de Cobranza:", diferenciaPago < -0.01 ? "PAGO PARCIAL ACREDITADO" : "CONCILIADO Y ACREDITADO"],
        ],
      });

      // Desglose Financiero
      autoTable(doc, {
        startY: (doc as any).lastAutoTable.finalY + 8,
        head: [["Concepto", "Monto"]],
        theme: "striped",
        headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 9, fontStyle: "bold" },
        styles: { fontSize: 9, cellPadding: 3 },
        columnStyles: {
          0: { cellWidth: 120 },
          1: { cellWidth: 50, halign: "right", fontStyle: "bold" },
        },
        body: (() => {
          const fmt = (n: number) => n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
          const labelBruto =
            reciboDigital?.cantidadPagos && reciboDigital.cantidadPagos > 1
              ? `Monto Bruto Transferido (${reciboDigital.cantidadPagos} pagos consolidados)`
              : "Monto Bruto Transferido por el Vecino";
          const rows: (string | number)[][] = [
            [`Total Expensa del Período (${nombreMes} ${expensa.periodo_anio})`, `$ ${fmt(totalExpensa)}`],
            [labelBruto, `$ ${fmt(montoBruto)}`],
            [`Deducción Pasarela Mercado Pago (${tasaMpPorc}%)`, `- $ ${fmt(comisionMp)}`],
            ["Monto Neto Acreditado a la Cuenta del Consorcio", `$ ${fmt(montoNeto)}`],
          ];
          if (diferenciaPago > 0.01) {
            rows.push(
              ["  • Imputado a Expensa del Período", `$ ${fmt(totalExpensa)}`],
              ["  • Saldo a Favor Acreditado para Próximo Período", `$ ${fmt(diferenciaPago)}`]
            );
          } else if (diferenciaPago < -0.01) {
            rows.push(
              ["  • Imputado a Cuenta de Expensa del Período", `$ ${fmt(montoBruto)}`],
              ["  • Saldo Pendiente Restante", `$ ${fmt(Math.abs(diferenciaPago))}`]
            );
          } else {
            rows.push(["  • Saldo Pendiente Restante", "$ 0,00 (Cancelado)"]);
          }
          return rows;
        })(),
      });

      // Leyenda legal y firma
      const finalY = (doc as any).lastAutoTable.finalY + 25;
      doc.setFont("helvetica", "italic");
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        "Constancia emitida digitalmente por el Sistema Inteligente de Autogestión Consorcial Calle 425.",
        20,
        finalY
      );
      doc.text("Válido como comprobante formal de cancelación de expensas comunes.", 20, finalY + 5);

      // Firma digital
      doc.setDrawColor(148, 163, 184);
      doc.line(130, finalY + 25, 185, finalY + 25);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text("Administración Consorcio", 133, finalY + 30);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.text("Firma y Sello Digital", 143, finalY + 35);

      doc.save(`Recibo_UF${expensa.unidades?.numero_uf}_${nombreMes}_${expensa.periodo_anio}.pdf`);
    } catch (e) {
      console.error("Error generando PDF del recibo:", e);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4 animate-fade-in">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-xl w-full p-6 sm:p-7 shadow-2xl relative">
        {/* Botón Cerrar */}
        <button
          onClick={onClose}
          disabled={loading}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 dark:hover:text-white p-1 rounded-lg transition"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Encabezado */}
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold border border-emerald-100 dark:border-emerald-800/40">
            <ShieldCheck className="w-5 h-5 stroke-[2]" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Conciliación de Comprobante Digital
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              UF {expensa.unidades?.numero_uf} ({expensa.unidades?.piso_depto}) • {expensa.unidades?.propietario_nombre}
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Si ya se aprobó y emitió el recibo digital */}
        {reciboDigital ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Recibo Digital Oficial Emitido
                </span>
                <span className="font-mono font-bold text-xs bg-white dark:bg-slate-900 px-2 py-0.5 rounded-md border border-emerald-300 dark:border-emerald-800">
                  {reciboDigital.reciboNumero}
                </span>
              </div>
              <p className="text-xs text-emerald-700 dark:text-emerald-300">
                El cobro fue verificado y acreditado en la cuenta del consorcio con la deducción del {tasaMpPorc}% de Mercado Pago.
              </p>
            </div>

            {/* Selector cuando hay más de un pago en el mismo período */}
            {pagosLista.length > 1 && (() => {
              const aprobadosLista = pagosLista.filter((p) => p.estado === "aprobado");
              const totalCombinado = Math.round(
                aprobadosLista.reduce((acc, p) => acc + Number(p.monto_bruto || p.monto || 0), 0) * 100
              ) / 100;
              return (
                <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs space-y-1.5">
                  <label className="block font-semibold text-amber-800 dark:text-amber-300">
                    Este período tiene {pagosLista.length} pagos registrados. Elegí el recibo a emitir:
                  </label>
                  <select
                    value={pagoId || ""}
                    onChange={(e) => {
                      if (!expensa) return;
                      if (e.target.value === "__TODOS__") {
                        seleccionarPagosCombinados(aprobadosLista, expensa);
                      } else {
                        const elegido = pagosLista.find((p) => String(p.id) === e.target.value);
                        if (elegido) seleccionarPago(elegido, expensa);
                      }
                    }}
                    className="w-full p-2 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-xs font-mono text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    {pagosLista.map((p) => {
                      const f = p.fecha_pago
                        ? p.fecha_pago.split("-").reverse().join("/")
                        : new Date(p.created_at).toLocaleDateString("es-AR");
                      return (
                        <option key={p.id} value={p.id}>
                          {f} — ${Number(p.monto_bruto || p.monto).toLocaleString("es-AR", { minimumFractionDigits: 2 })} ({p.estado})
                        </option>
                      );
                    })}
                    {aprobadosLista.length > 1 && (
                      <option value="__TODOS__">
                        ★ Todos los pagos aprobados combinados ({aprobadosLista.length} pagos) — ${totalCombinado.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                      </option>
                    )}
                  </select>
                </div>
              );
            })()}

            {/* Desglose */}
            <div className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">Total Expensa ({nombreMes} {expensa.periodo_anio}):</span>
                <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                  ${totalExpensa.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Monto Bruto Transferido:</span>
                <span className="font-mono font-bold">${montoBruto.toLocaleString("es-AR", { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between text-amber-600">
                <span>Comisión Mercado Pago ({tasaMpPorc}%):</span>
                <span className="font-mono font-bold">-${comisionMp.toLocaleString("es-AR", { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-2 font-semibold text-emerald-600">
                <span>Neto Acreditado en Caja:</span>
                <span className="font-mono font-bold text-sm">${montoNeto.toLocaleString("es-AR", { minimumFractionDigits: 2 })}</span>
              </div>
              {diferenciaPago > 0.01 && (
                <div className="mt-2.5 pt-2 border-t border-dashed border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                  <div className="flex justify-between">
                    <span>Imputado a Expensa del Período:</span>
                    <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                      ${totalExpensa.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-emerald-600 dark:text-emerald-400 pt-0.5">
                    <span>Saldo a favor para próx. período:</span>
                    <span className="font-mono">
                      ${diferenciaPago.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              )}
              {diferenciaPago < -0.01 && (
                <div className="mt-2.5 pt-2 border-t border-dashed border-slate-200 dark:border-slate-800 text-[11px] text-amber-700 dark:text-amber-400 space-y-1">
                  <div className="flex justify-between">
                    <span>Imputado a Cuenta de Expensa:</span>
                    <span className="font-mono font-medium">
                      ${montoBruto.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold pt-0.5">
                    <span>Saldo pendiente restante:</span>
                    <span className="font-mono">
                      ${Math.abs(diferenciaPago).toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Comprobante original adjunto si existe */}
            {comprobanteEfectivo && (
              <div className="p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">Comprobante Original de Pago</p>
                    <p className="text-[11px] text-slate-400">Archivo transferido o comprobante digital</p>
                  </div>
                </div>
                <a
                  href={comprobanteEfectivo}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 rounded-lg text-xs font-semibold border border-indigo-200 dark:border-indigo-800 transition cursor-pointer shrink-0"
                >
                  <span>Ver Comprobante</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}

            <div className="flex gap-3 pt-2">
              <button
                onClick={descargarReciboPdf}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl text-xs shadow-md shadow-emerald-600/20 transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Descargar Recibo Digital en PDF</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Tarjeta de Cálculo Mercado Pago (0,6%) */}
            <div className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl text-xs space-y-2.5">
              <div className="flex justify-between items-center text-slate-500">
                <span>Alias destino acreditado:</span>
                <span className="font-mono font-bold text-indigo-600 bg-indigo-50 dark:bg-indigo-950 px-2 py-0.5 rounded border border-indigo-200 dark:border-indigo-900">
                  consorciorpena1454
                </span>
              </div>
              {/* Campo editable de monto transferido s/ comprobante */}
              <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5 shadow-xs">
                <div className="flex justify-between items-center">
                  <label className="text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center gap-1.5">
                    <span>Monto Real Transferido s/ Comprobante:</span>
                  </label>
                  <span className="text-[11px] text-slate-400">
                    Expensa original: ${Number(expensa.total_pagar).toLocaleString("es-AR")}
                  </span>
                </div>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-slate-400 font-bold text-xs">$</span>
                  <input
                    type="number"
                    step="any"
                    value={montoAjustado}
                    onChange={(e) => setMontoAjustado(e.target.value === "" ? "" : Number(e.target.value))}
                    disabled={loading}
                    placeholder="Monto según comprobante"
                    className="w-full pl-6 pr-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg font-mono font-bold text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="flex justify-between items-center text-amber-600 dark:text-amber-400">
                <span>Deducción Mercado Pago ({tasaMpPorc}%):</span>
                <span className="font-mono font-bold">
                  -${comisionMp.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between items-center border-t border-slate-200 dark:border-slate-800 pt-2 text-emerald-600 dark:text-emerald-400 font-semibold">
                <span>Neto a Acreditar en Caja Consorcio:</span>
                <span className="font-mono font-bold text-sm">
                  ${montoNeto.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                </span>
              </div>

              {/* Indicadores de pago de más o pago parcial */}
              {montoBruto > Number(expensa.total_pagar) && (
                <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
                  <span>✓ Pagó de más (Saldo a favor próx. período):</span>
                  <span className="font-mono font-bold">
                    +${(montoBruto - Number(expensa.total_pagar)).toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                  </span>
                </div>
              )}

              {montoBruto < Number(expensa.total_pagar) && montoBruto > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-300 flex items-center justify-between">
                  <span>⚠️ Pago parcial (Resta abonar):</span>
                  <span className="font-mono font-bold">
                    ${(Number(expensa.total_pagar) - montoBruto).toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                  </span>
                </div>
              )}
            </div>

            {/* Vista Previa del Comprobante */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                Comprobante Adjuntado por el Vecino:
              </label>
              {comprobanteEfectivo ? (
                comprobanteEfectivo.startsWith("blob:") ? (
                  <div className="border border-amber-200 dark:border-amber-900/60 rounded-2xl p-4 bg-amber-50/50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs flex flex-col items-center gap-2 text-center">
                    <AlertCircle className="w-6 h-6 text-amber-600 dark:text-amber-400" />
                    <p className="font-semibold">Comprobante temporal local no sincronizado</p>
                    <p className="text-[11px] text-amber-700 dark:text-amber-400 max-w-sm">
                      Este pago se subió previamente con un identificador de sesión local temporal (blob). Ahora que el almacenamiento en la nube está activo, el vecino puede volver a adjuntarlo desde su panel, o bien puedes conciliarlo directamente si ya constataste la transferencia.
                    </p>
                  </div>
                ) : (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-2xl p-3 bg-slate-50 dark:bg-slate-950 flex flex-col items-center gap-3">
                    {comprobanteEfectivo.toLowerCase().includes(".pdf") ? (
                      <div className="flex items-center gap-2 p-4 text-xs font-semibold text-indigo-600">
                        <FileText className="w-8 h-8" />
                        <span>Documento PDF de transferencia</span>
                      </div>
                    ) : imgError ? (
                      <div className="flex flex-col items-center gap-1.5 p-4 text-xs text-slate-500">
                        <FileText className="w-8 h-8 text-slate-400" />
                        <span>No se pudo previsualizar la imagen</span>
                      </div>
                    ) : (
                      <img
                        src={comprobanteEfectivo}
                        alt="Comprobante"
                        onError={() => setImgError(true)}
                        className="max-h-48 object-contain rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm"
                      />
                    )}
                    <a
                      href={comprobanteEfectivo}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold hover:underline flex items-center gap-1"
                    >
                      <span>Abrir comprobante en nueva pestaña</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                )
              ) : (
                <div className="p-4 border border-dashed border-amber-300 dark:border-amber-800 rounded-2xl bg-amber-50/50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 text-xs text-center">
                  El vecino aún no ha adjuntado un archivo digital para esta liquidación.
                </div>
              )}
            </div>

            {/* Botones de Aprobación / Rechazo */}
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => handleAccion("rechazar")}
                disabled={loading}
                className="w-1/3 py-2.5 border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 font-semibold rounded-xl text-xs hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer disabled:opacity-50"
              >
                Rechazar
              </button>
              <button
                type="button"
                onClick={() => handleAccion("aprobar")}
                disabled={loading}
                className="w-2/3 py-2.5 bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-semibold rounded-xl text-xs shadow-lg shadow-emerald-600/25 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Conciliando...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Aprobar Pago y Emitir Recibo</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
