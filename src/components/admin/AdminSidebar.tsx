"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  LayoutDashboard,
  Receipt,
  FileSpreadsheet,
  Wrench,
  Settings,
  LogOut,
  Building2,
  ShieldCheck,
  PlusCircle,
  Menu,
  X,
  KeyRound,
  Sparkles,
  ArrowLeftRight,
} from "lucide-react";
import CambiarPasswordModal from "@/components/common/CambiarPasswordModal";
import ThemeToggle from "@/components/common/ThemeToggle";

export default function AdminSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [adminProfile, setAdminProfile] = useState<{ nombre: string; email: string; iniciales: string }>({
    nombre: "Administración",
    email: "paula.admin@calle425.com",
    iniciales: "AD",
  });
  const [miUnidadProp, setMiUnidadProp] = useState<{ numero_uf: number; piso_depto: string } | null>(null);
  const supabase = createClient();

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return;
      const email = user.email || "";
      const nombre =
        user.user_metadata?.nombre ||
        (email.toLowerCase().includes("sciulli") ? "Guillermo Sciulli" : "Paula Svampa");
      const partes = nombre.trim().split(/\s+/);
      const iniciales =
        partes.length >= 2
          ? `${partes[0][0]}${partes[1][0]}`.toUpperCase()
          : nombre.slice(0, 2).toUpperCase();
      setAdminProfile({ nombre, email, iniciales });
    });

    fetch("/api/vecino/dashboard")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.unidad?.numero_uf) {
          setMiUnidadProp({
            numero_uf: Number(data.unidad.numero_uf),
            piso_depto: data.unidad.piso_depto || "",
          });
        }
      })
      .catch(() => {});
  }, [supabase]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push("/login");
  };

  // Cerrar el menú automáticamente si se navega a otra ruta en móvil
  useEffect(() => {
    setIsOpen(false);
  }, [pathname]);

  const navItems = [
    {
      label: "Panel Central",
      href: "/admin/dashboard",
      icon: LayoutDashboard,
      active: pathname === "/admin/dashboard",
    },
    {
      label: "Generar Expensas",
      href: "/admin/expensas/generar",
      icon: PlusCircle,
      active: pathname.startsWith("/admin/expensas/generar"),
    },
    {
      label: "Liquidación Expensas",
      href: "/admin/expensas/liquidacion",
      icon: Receipt,
      active: pathname.startsWith("/admin/expensas/liquidacion"),
    },
    {
      label: "Cronograma Limpieza",
      href: "/admin/limpieza",
      icon: Sparkles,
      active: pathname.startsWith("/admin/limpieza"),
    },
    {
      label: "Mesa ITIL & Proveedores",
      href: "/admin/mesa-ayuda",
      icon: Wrench,
      active: pathname.startsWith("/admin/mesa-ayuda"),
    },
    {
      label: "Configuración Consorcio",
      href: "/admin/configuracion",
      icon: Settings,
      active: pathname.startsWith("/admin/configuracion"),
    },
  ];

  return (
    <>
      {/* Botón flotante para móviles (Hamburger Menu) */}
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className="md:hidden fixed bottom-6 right-6 z-50 w-12 h-12 bg-emerald-600 text-white rounded-full flex items-center justify-center shadow-xl cursor-pointer hover:bg-emerald-500 transition-colors active:scale-95"
        aria-label="Abrir menú"
      >
        {isOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
      </button>

      {/* Overlay o telón de fondo oscuro al abrir en móviles */}
      {isOpen && (
        <div 
          className="md:hidden fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-40 transition-opacity" 
          onClick={() => setIsOpen(false)}
        />
      )}

      {/* Menú Lateral */}
      <aside 
        className={`fixed inset-y-0 left-0 transform ${isOpen ? "translate-x-0" : "-translate-x-full"} md:relative md:translate-x-0 transition duration-300 ease-in-out w-72 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 flex flex-col justify-between p-6 shrink-0 border-r border-slate-200 dark:border-slate-800/80 shadow-xl z-50 h-[100dvh] overflow-y-auto`}
      >
        <div className="flex flex-col gap-6">
          {/* Header Administración con Logo Oficial */}
          <div className="flex items-center gap-3 px-1">
            <div className="relative w-11 h-11 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-md bg-white shrink-0">
              <Image
                src="/logo-icon.png"
                alt="Logo Consorcio 425"
                fill
                sizes="44px"
                className="object-contain p-1"
                priority
              />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-900 dark:text-white text-sm tracking-tight">Consorcio 425</span>
                <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-emerald-50 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60">
                  ADMIN
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Gestión Central</p>
            </div>
          </div>

          {/* Selector de Vista: Cambiar a Portal Propietario (solo si el admin tiene UF asignada) */}
          {miUnidadProp && (
            <Link
              href="/vecino/dashboard"
              className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-800/60 text-indigo-700 dark:text-indigo-300 transition shadow-xs"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <Building2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-bold block leading-tight truncate">
                    Vista Propietario
                  </span>
                  <span className="text-[10px] text-indigo-600/80 dark:text-indigo-400 font-medium block truncate">
                    UF {String(miUnidadProp.numero_uf).padStart(2, "0")} • {miUnidadProp.piso_depto}
                  </span>
                </div>
              </div>
              <ArrowLeftRight className="w-3.5 h-3.5 shrink-0 text-indigo-500" />
            </Link>
          )}

          {/* Menú de Navegación con Active State */}
          <nav className="space-y-1.5" aria-label="Navegación del Administrador">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all group ${
                    item.active
                      ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/25 ring-1 ring-emerald-500"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-900"
                  }`}
                >
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                      item.active
                        ? "bg-white/20 text-white"
                        : "bg-slate-100 dark:bg-slate-900 text-slate-500 dark:text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 group-hover:bg-emerald-50 dark:group-hover:bg-emerald-950/50"
                    }`}
                  >
                    <Icon className="w-4 h-4 stroke-[2]" />
                  </div>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Footer de Usuario Admin */}
        <div className="pt-4 mt-4 border-t border-slate-200 dark:border-slate-800/80 flex flex-col gap-3">
          {/* Fila 1: Perfil de Usuario */}
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">
              {adminProfile.iniciales}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="font-bold text-slate-900 dark:text-white text-xs truncate">{adminProfile.nombre}</p>
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              </div>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">{adminProfile.email}</p>
            </div>
          </div>

          {/* Fila 2: Barra de Acciones y Tema */}
          <div className="grid grid-cols-3 gap-1.5">
            <ThemeToggle className="w-full justify-center" />
            <button
              type="button"
              onClick={() => setShowPasswordModal(true)}
              className="w-full flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-medium transition cursor-pointer"
              title="Cambiar Mi Contraseña"
            >
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              <span className="text-[11px]">Clave</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl border border-rose-200/60 dark:border-rose-900/40 bg-rose-50/60 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 text-xs font-medium transition cursor-pointer"
              title="Cerrar Sesión"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="text-[11px]">Salir</span>
            </button>
          </div>
        </div>

        {/* Sello de Desarrollo DeveloPET */}
        <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800/80 flex flex-col items-center gap-1.5 text-center">
          <span className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500 font-semibold">
            Equipo de Desarrollo
          </span>
          <div className="w-full bg-[#FAF8F3] dark:bg-white py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700/80 shadow-xs flex items-center justify-center hover:opacity-95 transition">
            <Image
              src="/logodev.jpeg"
              alt="Logo DeveloPET Friendly"
              width={160}
              height={45}
              className="h-8 w-auto object-contain"
            />
          </div>
        </div>
      </aside>

      <CambiarPasswordModal
        isOpen={showPasswordModal}
        onClose={() => setShowPasswordModal(false)}
      />
    </>
  );
}
