"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import AdminSidebar from "@/components/admin/AdminSidebar";
import { createClient } from "@/lib/supabase/client";
import {
  PlusCircle,
  Receipt,
  Calendar,
  DollarSign,
  Building2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  FileText,
  Send,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  Info,
  Layers,
  Percent,
  Plus,
  Trash2,
  FileSpreadsheet,
} from "lucide-react";

interface Unidad {
  id: number;
  numero_uf: number;
  piso_depto: string;
  propietario_nombre: string;
  email: string;
  porcentual_m2: number;
}

export default function GenerarExpensasPage() {
  const supabase = createClient();

  const [unidades, setUnidades] = useState<Unidad[]>([]);
  const [periodoMes, setPeriodoMes] = useState<number>(new Date().getMonth() + 1);
  const [periodoAnio, setPeriodoAnio] = useState<number>(new Date().getFullYear());
  const [diaVencimientoConfig, setDiaVencimientoConfig] = useState<number>(15);

  // Regla contable: Las expensas se liquidan a mes vencido.
  // El período M vence en el mes subsiguiente (M + 1) en el día parametrizado en Configuración.
  const calcularVencimientoMesVencido = (mes: number, anio: number, dia = diaVencimientoConfig) => {
    const mesSig = mes === 12 ? 1 : mes + 1;
    const anioSig = mes === 12 ? anio + 1 : anio;
    const diaClamped = Math.min(Math.max(1, dia), 28);
    return `${anioSig}-${String(mesSig).padStart(2, "0")}-${String(diaClamped).padStart(2, "0")}`;
  };

  const [fechaVencimiento, setFechaVencimiento] = useState<string>(
    calcularVencimientoMesVencido(new Date().getMonth() + 1, new Date().getFullYear(), 15)
  );

  // Cargar parámetro dinámico de vencimiento desde el panel de Configuración
  useEffect(() => {
    async function fetchConfiguracion() {
      try {
        const res = await fetch("/api/configuracion");
        if (res.ok) {
          const cfg = await res.json();
          if (cfg.dias_vencimiento_expensas) {
            const dia = Number(cfg.dias_vencimiento_expensas);
            setDiaVencimientoConfig(dia);
            setFechaVencimiento(calcularVencimientoMesVencido(periodoMes, periodoAnio, dia));
          }
        }
      } catch (err) {
        console.error("Error al cargar configuración de vencimiento:", err);
      }
    }
    fetchConfiguracion();
  }, []);

  // Sincronizar fecha de vencimiento automáticamente al cambiar el período o la configuración
  useEffect(() => {
    setFechaVencimiento(calcularVencimientoMesVencido(periodoMes, periodoAnio, diaVencimientoConfig));
  }, [periodoMes, periodoAnio, diaVencimientoConfig]);

  // Gastos y cargos cargados para el período desde la BD
  const [gastos, setGastos] = useState<any[]>([]);
  const [cargos, setCargos] = useState<any[]>([]);
  const [nuevoConcepto, setNuevoConcepto] = useState("");
  const [nuevoMonto, setNuevoMonto] = useState("");
  const [nuevoRubro, setNuevoRubro] = useState("Servicios Públicos");


  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showOverrideModal, setShowOverrideModal] = useState(false);

  // Cargar las UFs de Supabase
  useEffect(() => {
    async function fetchUnidades() {
      setLoading(true);
      try {
        const res = await fetch("/api/unidades");
        if (res.ok) {
          const data = await res.json();
          const mapped = data.map((d: any) => ({
            id: Number(d.id),
            numero_uf: d.numero_uf,
            piso_depto: d.piso_depto,
            propietario_nombre: d.propietario_nombre,
            email: d.email,
            porcentual_m2: Number(d.coeficiente_prorrateo)
          }));
          setUnidades(mapped);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    fetchUnidades();
  }, [supabase]);

  // Cargar los Gastos del Mes desde la API Real
  useEffect(() => {
    async function fetchGastos() {
      try {
        const res = await fetch(`/api/gastos?mes=${periodoMes}&anio=${periodoAnio}`);
        if (res.ok) {
          const data = await res.json();
          setGastos(data);
        }
      } catch (error) {
        console.error("Error cargando gastos:", error);
      }
    }
    fetchGastos();

    async function fetchCargos() {
      try {
        const res = await fetch(`/api/cargos?mes=${periodoMes}&anio=${periodoAnio}`);
        if (res.ok) {
          const data = await res.json();
          setCargos(data);
        }
      } catch (error) {
        console.error("Error cargando cargos:", error);
      }
    }
    fetchCargos();
  }, [periodoMes, periodoAnio]);

  // Cálculos contables de la liquidación
  // Se excluyen del prorrateo los ajustes de caja ("AJUSTE") y los gastos pagados con Fondo de Reserva ("[FONDO]").
  // Los gastos con "_sd" SÍ se prorratean.
  const gastosProrrateables = gastos.filter(g => {
    const con = (g.concepto || '').toUpperCase();
    const esAjusteCaja = con.includes('AJUSTE');
    const esUsoFondo = con.includes('[FONDO]');
    return !esAjusteCaja && !esUsoFondo && Number(g.monto) > 0;
  });

  const totalGastosOrdinarios = gastosProrrateables
    .filter(g => {
      const con = (g.concepto || '').toUpperCase();
      return g.categoria === "ordinario" && !con.includes('FONDO') && !con.includes('RESERVA');
    })
    .reduce((acc, g) => acc + Number(g.monto), 0);

  const totalGastosExtraordinarios = gastosProrrateables
    .filter(g => {
      const con = (g.concepto || '').toUpperCase();
      return (g.categoria === "extraordinario" || g.categoria === "fondo_comun" || con.includes('FONDO') || con.includes('RESERVA'));
    })
    .reduce((acc, g) => acc + Number(g.monto), 0);

  // Cargos de Fondo de Reserva (ES EXTRAORDINARIA)
  const cargosFondoReserva = cargos.filter(c => {
    const con = (c.concepto || '').toUpperCase();
    return con.includes('FONDO') || con.includes('RESERVA');
  });
  const totalCargosFondoReserva = cargosFondoReserva.reduce((acc, c) => acc + Number(c.monto), 0);

  // Cuotas Extraordinarias adicionales
  const cuotasExtra = cargos.filter(c => {
    const con = (c.concepto || '').toUpperCase();
    return con.includes('CUOTA') && !con.includes('FONDO') && !con.includes('RESERVA');
  });
  const totalCuotasExtra = cuotasExtra.reduce((acc, c) => acc + Number(c.monto), 0);

  // Cargos particulares individuales exclusivos (multas, etc.)
  const cargosIndividuales = cargos.filter(c => {
    const con = (c.concepto || '').toUpperCase();
    return !con.includes('CUOTA') && !con.includes('FONDO') && !con.includes('RESERVA');
  });
  const totalCargosParticulares = cargosIndividuales.reduce((acc, c) => acc + Number(c.monto), 0);

  const totalProrratearOrdinario = totalGastosOrdinarios;
  const totalProrratearExtraordinario = totalGastosExtraordinarios + totalCargosFondoReserva + totalCuotasExtra;
  const totalGeneralProrratear = totalProrratearOrdinario + totalProrratearExtraordinario;

  // Agregar gasto a la base de datos
  const handleAgregarGasto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevoConcepto || !nuevoMonto) return;

    try {
      // Forzamos fecha al periodo activo seleccionado para el ejemplo
      const diaAleatorio = Math.floor(Math.random() * 28) + 1;
      const fechaGasto = new Date(periodoAnio, periodoMes - 1, diaAleatorio).toISOString();
      
      const res = await fetch("/api/gastos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          concepto: nuevoConcepto,
          monto: nuevoMonto,
          categoria: "ordinario",
          fechaGasto
        })
      });

      if (res.ok) {
        const data = await res.json();
        setGastos((prev) => [data, ...prev]);
        setNuevoConcepto("");
        setNuevoMonto("");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleEliminarGasto = async (id: string) => {
    try {
      const res = await fetch(`/api/gastos?id=${id}`, { method: "DELETE" });
      if (res.ok) {
        setGastos((prev) => prev.filter((g) => g.id !== id));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const mesesNombres = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
  ];

  // Emisión en Supabase
  const handleEmitirExpensas = async (e?: React.FormEvent, forceOverride: boolean = false) => {
    if (e) e.preventDefault();
    setSubmitting(true);
    setSuccessMsg(null);
    setErrorMsg(null);
    setShowOverrideModal(false);

    try {
      const res = await fetch("/api/expensas/emitir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          periodoMes, 
          periodoAnio, 
          fechaVencimiento,
          forceOverride
        })
      });

      if (res.status === 409) {
        setShowOverrideModal(true);
        setSubmitting(false);
        return;
      }

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Error en la API al emitir.");
      }

      const resultData = await res.json().catch(() => ({}));

      // Recargar gastos y cargos para reflejar automáticamente "Impuestos MP" e "Interés por mora" generados
      const [gRes, cRes] = await Promise.all([
        fetch(`/api/gastos?mes=${periodoMes}&anio=${periodoAnio}`),
        fetch(`/api/cargos?mes=${periodoMes}&anio=${periodoAnio}`),
      ]);
      if (gRes.ok) setGastos(await gRes.json());
      if (cRes.ok) setCargos(await cRes.json());

      setSuccessMsg(
        resultData.message ||
          `¡Expensas de ${mesesNombres[periodoMes - 1]} ${periodoAnio} emitidas con éxito!`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || "Ocurrió un error al emitir la liquidación.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Sidebar Admin */}
      <AdminSidebar />

      {/* Contenido Principal */}
      <div className="flex-1 min-w-0 overflow-y-auto flex flex-col">
        <main className="flex-1 p-6 sm:p-8 lg:p-10 w-full max-w-[1600px] mx-auto">
        {/* Header Pantalla 07 */}
        <header className="mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-400 text-xs font-semibold">
                <Sparkles className="w-3.5 h-3.5" />
                Motor de Prorrateo Automatizado
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 text-xs font-semibold">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Borrador Activo
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Motor de Liquidación & Prorrateo Mensual
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Período {mesesNombres[periodoMes - 1]} {periodoAnio} • Consorcio Calle 425 • 9 Unidades Funcionales
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href="/admin/expensas/liquidacion"
              className="px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition flex items-center gap-2"
            >
              <Receipt className="w-4 h-4 text-indigo-500" />
              <span>Historial Períodos</span>
            </Link>
          </div>
        </header>

        {/* Barra de Filtro de Período */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 mb-6 shadow-sm flex flex-col sm:flex-row sm:items-center gap-6">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-emerald-500" />
            <span className="text-sm font-bold text-slate-900 dark:text-white">Período a Liquidar:</span>
          </div>
          
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label className="text-[10px] text-slate-400 font-semibold block mb-1">Mes</label>
              <select
                value={periodoMes}
                onChange={(e) => setPeriodoMes(parseInt(e.target.value))}
                className="w-32 h-9 px-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              >
                {mesesNombres.map((m, idx) => (
                  <option key={idx + 1} value={idx + 1}>{m}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] text-slate-400 font-semibold block mb-1">Año</label>
              <select
                value={periodoAnio}
                onChange={(e) => setPeriodoAnio(parseInt(e.target.value))}
                className="w-24 h-9 px-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold focus:ring-2 focus:ring-emerald-500 focus:outline-none cursor-pointer"
              >
                {[new Date().getFullYear() - 1, new Date().getFullYear(), new Date().getFullYear() + 1].map((anioOpt) => (
                  <option key={anioOpt} value={anioOpt}>{anioOpt}</option>
                ))}
              </select>
            </div>
            <div className="ml-2 pl-4 border-l border-slate-200 dark:border-slate-800">
              <label className="text-[10px] text-slate-400 font-semibold block mb-1">
                Vencimiento (Día {diaVencimientoConfig} - A mes vencido)
              </label>
              <input
                type="date"
                value={fechaVencimiento}
                onChange={(e) => setFechaVencimiento(e.target.value)}
                className="w-36 h-9 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Stepper de Proceso Contable en 3 Pasos */}
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm mb-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="flex items-center gap-3 p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/60 dark:border-indigo-900/60">
              <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-sm">
                1
              </div>
              <div className="min-w-0">
                <span className="text-xs font-bold text-indigo-900 dark:text-indigo-200 block truncate">
                  1. Carga de Gastos del Mes
                </span>
                <span className="text-[11px] text-indigo-700 dark:text-indigo-300 font-medium">
                  Total: <strong className="font-mono">${totalGastosOrdinarios.toLocaleString("es-AR")}</strong>
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800">
              <div className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center font-bold text-sm shrink-0">
                2
              </div>
              <div className="min-w-0">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block truncate">
                  2. Coeficientes m2 (100%)
                </span>
                <span className="text-[11px] text-slate-500 truncate block">
                  Prorrateo 9 UFs según Coeficiente m2
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800 opacity-90">
              <div className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center font-bold text-sm shrink-0">
                3
              </div>
              <div className="min-w-0">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block truncate">
                  3. Emisión & Notificación
                </span>
                <span className="text-[11px] text-slate-500 truncate block">
                  Vencimiento: {fechaVencimiento}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Bento Grid Contable: Subtotales y Métricas */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Total Ordinarias</span>
              <Receipt className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="mt-2">
              <span className="text-2xl font-bold text-slate-900 dark:text-white font-mono">
                ${totalProrratearOrdinario.toLocaleString("es-AR")}
              </span>
              <span className="text-[11px] text-slate-400 block mt-0.5">
                Gastos corrientes de administración y servicios
              </span>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Extraordinarias</span>
              <Building2 className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="mt-2">
              <span className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                ${totalProrratearExtraordinario.toLocaleString("es-AR")}
              </span>
              <span className="text-[11px] text-slate-400 block mt-0.5">
                {totalCargosFondoReserva > 0 ? `Incluye Fondo de Reserva ($${totalCargosFondoReserva.toLocaleString("es-AR")})` : "Obras y cuotas extraordinarias"}
              </span>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Cargos Particulares</span>
              <AlertCircle className="w-4 h-4 text-rose-500" />
            </div>
            <div className="mt-2">
              <span className="text-2xl font-bold text-rose-600 dark:text-rose-400 font-mono">
                ${totalCargosParticulares.toLocaleString("es-AR")}
              </span>
              <span className="text-[11px] text-rose-600 font-semibold block mt-0.5">Multas y cargos exclusivos (No prorrateable)</span>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-600/20 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-indigo-200 uppercase tracking-wider">Suma General</span>
              <DollarSign className="w-4 h-4 text-white" />
            </div>
            <div className="mt-2">
              <span className="text-3xl font-bold font-mono">
                ${(totalGeneralProrratear + totalCargosParticulares).toLocaleString("es-AR")}
              </span>
              <span className="text-[11px] text-indigo-200 block mt-0.5">Balance General 100% Cuadrado</span>
            </div>
          </div>
        </div>

        {/* Feedback de éxito / error */}
        {successMsg && (
          <div className="mb-6 p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-300 text-xs flex items-center justify-between shadow-sm animate-fade-in">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="font-semibold">{successMsg}</span>
            </div>
            <Link
              href="/admin/expensas/liquidacion"
              className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-medium transition"
            >
              Ver en Liquidaciones →
            </Link>
          </div>
        )}

        {errorMsg && (
          <div className="mb-6 p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-300 text-xs flex items-center gap-2.5 shadow-sm">
            <AlertCircle className="w-5 h-5 shrink-0 text-rose-600 dark:text-rose-400" />
            <span className="font-semibold">{errorMsg}</span>
          </div>
        )}

        {/* Layout Principal: Carga de Gastos + Previsualización de Prorrateo */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start mb-8">
          
          {/* Columna Izquierda: Tabla de Gastos del Mes (5 Columnas) */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-2">
                <Receipt className="w-4 h-4 text-indigo-500" />
                <span>Comprobantes & Gastos del Mes</span>
              </h2>

              <div className="space-y-2 mb-4 max-h-72 overflow-y-auto pr-1">
                {gastos.map((g) => (
                  <div
                    key={g.id}
                    className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white truncate">{g.concepto}</p>
                      <span className="text-[10px] text-slate-400">
                        {g.categoria.toUpperCase()} • {new Date(g.fechaGasto).toLocaleDateString("es-AR")}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        ${g.monto.toLocaleString("es-AR")}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleEliminarGasto(g.id)}
                        className="text-slate-400 hover:text-rose-500 p-1 transition"
                        title="Eliminar gasto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* CTA en lugar del formulario rápido para forzar Opción A */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="p-3 bg-indigo-50 dark:bg-indigo-950/30 rounded-xl border border-indigo-100 dark:border-indigo-900/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
                  <p className="text-indigo-800 dark:text-indigo-300 font-medium">
                    <Info className="inline w-4 h-4 mr-1 mb-0.5" />
                    Los comprobantes de gastos se administran desde el panel principal.
                  </p>
                  <Link href="/admin/dashboard" className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-bold shadow-sm transition whitespace-nowrap">
                    Ir al Dashboard
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {/* Columna Derecha: Matriz de Prorrateo según m2 oficial (7 Columnas) */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                  <span>Matriz de Prorrateo por Superficie (m2)</span>
                </h2>
                <p className="text-xs text-slate-400">
                  Distribución porcentual exacta del Consorcio Calle 425 sobre las 9 Unidades Funcionales.
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 text-xs font-bold font-mono">
                Σ 100.00%
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-3 py-2.5">UF</th>
                    <th className="px-3 py-2.5">Depto</th>
                    <th className="px-3 py-2.5 text-center">Coef. m2</th>
                    <th className="px-3 py-2.5 text-right">Ordinarias</th>
                    <th className="px-3 py-2.5 text-right">Extraordinarias</th>
                    <th className="px-3 py-2.5 text-right">Cargos Indiv.</th>
                    <th className="px-3 py-2.5 text-right">Total a Liquidar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {unidades.map((u) => {
                    const cargoFondoUf = cargosFondoReserva
                      .filter(c => Number(c.unidadId) === u.id)
                      .reduce((acc, c) => acc + Number(c.monto), 0);
                    const cuotaExtraUf = cuotasExtra
                      .filter(c => Number(c.unidadId) === u.id)
                      .reduce((acc, c) => acc + Number(c.monto), 0);
                    const cargoIndivUf = cargosIndividuales
                      .filter(c => Number(c.unidadId) === u.id)
                      .reduce((acc, c) => acc + Number(c.monto), 0);

                    const montoUfOrd = Math.round(((totalProrratearOrdinario * u.porcentual_m2) / 100) * 100) / 100;
                    const montoUfExt = Math.round((((totalGastosExtraordinarios * u.porcentual_m2) / 100) + cargoFondoUf + cuotaExtraUf) * 100) / 100;
                    const cargoIndivRounded = Math.round(cargoIndivUf * 100) / 100;
                    const montoUfTotal = Math.round((montoUfOrd + montoUfExt + cargoIndivRounded) * 100) / 100;

                    return (
                      <tr key={u.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-950/60 transition">
                        <td className="px-3 py-3 font-bold text-slate-900 dark:text-white">
                          UF {u.numero_uf}
                        </td>
                        <td className="px-3 py-3 text-slate-700 dark:text-slate-300">
                          {u.piso_depto}
                        </td>
                        <td className="px-3 py-3 text-center">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 font-mono font-bold text-slate-700 dark:text-slate-300">
                            {u.porcentual_m2.toFixed(2)}%
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-slate-600 dark:text-slate-400">
                          ${montoUfOrd.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-slate-600 dark:text-slate-400">
                          ${montoUfExt.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                        </td>
                        <td className={`px-3 py-3 text-right font-mono font-semibold ${
                          cargoIndivRounded < 0
                            ? "text-sky-600 dark:text-sky-400"
                            : cargoIndivRounded > 0
                            ? "text-rose-500"
                            : "text-slate-400"
                        }`}>
                          {cargoIndivRounded !== 0
                            ? `${cargoIndivRounded < 0 ? "-" : ""}$${Math.abs(cargoIndivRounded).toLocaleString("es-AR", { minimumFractionDigits: 2 })}`
                            : "-"}
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          ${montoUfTotal.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="border-t-2 border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 font-bold">
                  <tr>
                    <td colSpan={2} className="px-3 py-3 text-slate-900 dark:text-white">
                      TOTAL CONDOMINIO (9 UFs)
                    </td>
                    <td className="px-3 py-3 text-center font-mono text-emerald-600">
                      100.00%
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-slate-900 dark:text-white">
                      ${totalProrratearOrdinario.toLocaleString("es-AR")}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-slate-900 dark:text-white">
                      ${totalProrratearExtraordinario.toLocaleString("es-AR")}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-rose-500">
                      ${totalCargosParticulares.toLocaleString("es-AR")}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-emerald-600 text-sm">
                      ${(totalGeneralProrratear + totalCargosParticulares).toLocaleString("es-AR")}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Botón de Emisión Oficial */}
            <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                <span>Liquidación conforme a coeficientes de copropiedad legal.</span>
              </div>

              <button
                type="button"
                onClick={handleEmitirExpensas}
                disabled={submitting || loading}
                className="w-full sm:w-auto px-6 py-3 bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-bold text-xs rounded-xl shadow-lg shadow-emerald-600/25 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Emitiendo liquidación...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>Emitir y Notificar Expensas ({mesesNombres[periodoMes - 1]} {periodoAnio})</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>

      {/* MODAL DE ADVERTENCIA SOBREESCRITURA */}
      {showOverrideModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-md w-full p-6 border border-red-100 dark:border-red-900/30">
            <div className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-500" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  Período ya finalizado
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                  Ya se han emitido expensas para el mes de {mesesNombres[periodoMes - 1]} {periodoAnio}. Si continúas, los saldos adeudados y los cupones de todos los vecinos se recalcularán y sobrescribirán.
                </p>
                <p className="mt-2 text-sm font-semibold text-red-600 dark:text-red-400">
                  ¿Estás seguro de que deseas forzar la re-emisión?
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-col-reverse sm:flex-row justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowOverrideModal(false)}
                className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleEmitirExpensas(undefined, true)}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold shadow-lg shadow-red-600/20 transition flex items-center justify-center gap-2"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <AlertCircle className="w-4 h-4" />}
                Sí, Forzar Re-emisión
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
