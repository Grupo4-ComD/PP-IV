import { NextResponse } from 'next/server';
import { PrismaClient } from '@prisma/client';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

const prisma = new PrismaClient();

export async function POST(request: Request) {
  try {
    // 1. Autenticación y Autorización
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || '',
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
      { cookies: { getAll() { return cookieStore.getAll(); } } }
    );
    const { data: { user } } = await supabase.auth.getUser();
    
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    const userRole = user.user_metadata?.rol || 'vecino';
    const isAdmin = userRole === 'admin' || (user.email && user.email.includes('admin'));
    
    if (!isAdmin) return NextResponse.json({ error: 'Acceso denegado' }, { status: 403 });

    // 2. Obtener parámetros
    const { periodoMes, periodoAnio, fechaVencimiento, forceOverride = false } = await request.json();

    // 2.0 Cargar configuración del consorcio (mora, vencimiento, etc.)
    const config = await prisma.configuracionConsorcio.findFirst({ where: { id: 1 } });
    const tasaMora = config?.tasaInteresMora != null ? Number(config.tasaInteresMora) / 100 : 0.07;

    // 2.0.1 Resolver fecha de vencimiento a mes vencido según configuración si no fue provista manualmente
    let fechaVencFinal = fechaVencimiento;
    if (!fechaVencFinal) {
      const diaConfig = config?.diasVencimientoExpensas ? Number(config.diasVencimientoExpensas) : 15;
      const mesSig = Number(periodoMes) === 12 ? 1 : Number(periodoMes) + 1;
      const anioSig = Number(periodoMes) === 12 ? Number(periodoAnio) + 1 : Number(periodoAnio);
      const diaClamped = Math.min(Math.max(1, diaConfig), 28);
      fechaVencFinal = `${anioSig}-${String(mesSig).padStart(2, '0')}-${String(diaClamped).padStart(2, '0')}`;
    }

    // 2.1 Verificar si el período fue cerrado/bloqueado por seguridad contable (RF-08)
    const periodoExistente = await prisma.periodoFinalizado.findUnique({
      where: {
        uq_periodo_cierre: {
          periodoMes: Number(periodoMes),
          periodoAnio: Number(periodoAnio),
        },
      },
    });

    if (periodoExistente && periodoExistente.estado === 'cerrado_bloqueado') {
      return NextResponse.json(
        {
          error:
            'Este período mensual se encuentra cerrado y bloqueado por seguridad contable (RF-08). No se pueden emitir ni modificar expensas de un ciclo finalizado.',
        },
        { status: 423 }
      );
    }

    // 2.2 Advertencia de sobreescritura si ya se habían generado expensas
    if (!forceOverride) {
      const existingExpensa = await prisma.expensa.findFirst({
        where: {
          periodoMes: Number(periodoMes),
          periodoAnio: Number(periodoAnio),
        },
      });

      if (existingExpensa) {
        return NextResponse.json(
          { error: 'Período ya emitido. Se requiere confirmación para sobrescribir.', requiresOverride: true },
          { status: 409 }
        );
      }
    }

    // 3. Consultar datos de la Base de Datos
    const unidades = await prisma.unidad.findMany();
    
    // Gastos del período indicado
    const startDate = new Date(periodoAnio, periodoMes - 1, 1);
    const endDate = new Date(periodoAnio, periodoMes, 0, 23, 59, 59);
    
    const gastos = await prisma.gasto.findMany({
      where: {
        fechaGasto: {
          gte: startDate,
          lte: endDate,
        },
      },
    });

    // Cargos del período según periodoMes y periodoAnio
    const cargos = await prisma.cargoParticular.findMany({
      where: {
        periodoMes: Number(periodoMes),
        periodoAnio: Number(periodoAnio),
      },
    });

    // 4. Cálculos del Motor de Prorrateo
    // Solo se excluyen del prorrateo los ajustes contables de caja ("AJUSTE").
    // Los gastos con "_SD" (sin descuento de caja) SÍ se prorratean en expensas.
    const gastosProrrateables = gastos.filter(g => {
      const con = (g.concepto || '').toUpperCase();
      const esAjusteCaja = con.includes('AJUSTE');
      return !esAjusteCaja && Number(g.monto) > 0;
    });

    const totalGastosOrdinarios = gastosProrrateables
      .filter((g) => {
        const con = (g.concepto || '').toUpperCase();
        return g.categoria === "ordinario" && !con.includes('FONDO') && !con.includes('RESERVA');
      })
      .reduce((acc, g) => acc + Number(g.monto), 0);

    const totalGastosExtraordinarios = gastosProrrateables
      .filter((g) => {
        const con = (g.concepto || '').toUpperCase();
        return g.categoria === "extraordinario" || g.categoria === "fondo_comun" || con.includes('FONDO') || con.includes('RESERVA');
      })
      .reduce((acc, g) => acc + Number(g.monto), 0);


    // Cargos de Fondo de Reserva (se liquidan como extraordinarias)
    const cargosFondoReserva = cargos.filter(c => {
      const con = (c.concepto || '').toUpperCase();
      return con.includes('FONDO') || con.includes('RESERVA');
    });
    const totalCargosFondoReserva = cargosFondoReserva.reduce((acc, c) => acc + Number(c.monto), 0);

    // Cuotas extraordinarias adicionales (que no sean de fondo de reserva)
    const cuotasExtra = cargos.filter(c => {
      const con = (c.concepto || '').toUpperCase();
      return con.includes('CUOTA') && !con.includes('FONDO') && !con.includes('RESERVA');
    });
    const totalCuotasExtra = cuotasExtra.reduce((acc, c) => acc + Number(c.monto), 0);

    // Cargos particulares individuales (multas, etc.)
    const cargosIndividuales = cargos.filter(c => {
      const con = (c.concepto || '').toUpperCase();
      return !con.includes('CUOTA') && !con.includes('FONDO') && !con.includes('RESERVA');
    });

    const totalProrratearOrdinario = totalGastosOrdinarios;

    // 5. Crear o actualizar el registro oficial de PeriodoFinalizado (RF-08)
    const periodoFinalizado = await prisma.periodoFinalizado.upsert({
      where: {
        uq_periodo_cierre: {
          periodoMes: Number(periodoMes),
          periodoAnio: Number(periodoAnio),
        },
      },
      update: {
        totalOrdinarias: totalGastosOrdinarios,
        totalExtraordinarias: totalGastosExtraordinarios + totalCargosFondoReserva + totalCuotasExtra,
        totalFondoReserva: totalCargosFondoReserva,
      },
      create: {
        periodoMes: Number(periodoMes),
        periodoAnio: Number(periodoAnio),
        totalOrdinarias: totalGastosOrdinarios,
        totalExtraordinarias: totalGastosExtraordinarios + totalCargosFondoReserva + totalCuotasExtra,
        totalFondoReserva: totalCargosFondoReserva,
        estado: 'abierto',
      },
    });

    // 6. Generar lote de expensas con cálculo automático de mora previa (7%)
    // Consistente con generarLiquidacionConsolidada (incluye gastos y cargos de períodos anteriores)
    const gastosPrevios = await prisma.gasto.findMany({
      where: {
        fechaGasto: { lt: startDate },
      },
    });
    const totalGastosPreviosProrrateables = gastosPrevios
      .filter((g) => {
        const con = (g.concepto || '').toUpperCase();
        return !con.includes('AJUSTE') && Number(g.monto) > 0;
      })
      .reduce((acc, g) => acc + Number(g.monto), 0);

    for (const u of unidades) {
      const coef = Number(u.coeficienteProrrateo);
      const cargoFondoUf = cargosFondoReserva
        .filter((c: any) => c.unidadId === u.id)
        .reduce((acc: number, c: any) => acc + Number(c.monto), 0);

      const cuotaExtraUf = cuotasExtra
        .filter((c: any) => c.unidadId === u.id)
        .reduce((acc: number, c: any) => acc + Number(c.monto), 0);

      const cargoIndivUf = cargosIndividuales
        .filter((c: any) => c.unidadId === u.id)
        .reduce((acc: number, c: any) => acc + Number(c.monto), 0);

      const montoUfOrd = Math.round(((totalProrratearOrdinario * coef) / 100) * 100) / 100;
      const montoUfExt = Math.round((((totalGastosExtraordinarios * coef) / 100) + cargoFondoUf + cuotaExtraUf) * 100) / 100;
      const montoUfCargos = Math.round(cargoIndivUf * 100) / 100;

      // Regla de Negocio: Recargo por mora sobre saldos deudores vencidos de períodos anteriores
      // deuda_anterior_real = saldoAnteriorInicial + gastosPreviosProrrateados + cargosPrevios - pagosPreviosYMes
      const [pagosHistoricos, cargosPrevios] = await Promise.all([
        prisma.pagoVecino.aggregate({
          where: {
            unidadId: u.id,
            estado: 'aprobado',
            OR: [
              { periodoAnio: { lt: Number(periodoAnio) } },
              { periodoAnio: Number(periodoAnio), periodoMes: { lte: Number(periodoMes) } },
            ],
          },
          _sum: { monto: true },
        }),
        prisma.cargoParticular.aggregate({
          where: {
            unidadId: u.id,
            OR: [
              { periodoAnio: { lt: Number(periodoAnio) } },
              { periodoAnio: Number(periodoAnio), periodoMes: { lt: Number(periodoMes) } },
            ],
          },
          _sum: { monto: true },
        }),
      ]);

      const dPrevG = (totalGastosPreviosProrrateables * coef) / 100;
      const deudaPreviaAcumulada =
        Number(u.saldoAnteriorInicial || 0) +
        dPrevG +
        Number(cargosPrevios._sum.monto || 0);
      const pagosAprobados = Number(pagosHistoricos._sum.monto || 0);
      const subtotalDeuda = Math.round((deudaPreviaAcumulada - pagosAprobados) * 100) / 100;

      const yaTieneCargoMora = cargosIndividuales.some(
        (c: any) => c.unidadId === u.id && (c.concepto || '').toUpperCase().includes('MORA')
      );

      let moraUf = 0;
      if (!yaTieneCargoMora && subtotalDeuda > 0.01) {
        moraUf = Math.round(subtotalDeuda * tasaMora * 100) / 100;
      }

      const montoUfTotal = Math.round(Math.max(0, subtotalDeuda + montoUfOrd + montoUfExt + montoUfCargos + moraUf) * 100) / 100;

      await prisma.expensa.upsert({
        where: {
          uq_unidad_periodo: {
            unidadId: u.id,
            periodoMes: Number(periodoMes),
            periodoAnio: Number(periodoAnio),
          },
        },
        update: {
          periodoFinalizadoId: periodoFinalizado.id,
          montoOrdinario: montoUfOrd,
          montoExtraordinario: montoUfExt,
          montoCargos: montoUfCargos,
          recargoMora: moraUf,
          totalPagar: montoUfTotal,
          fechaVencimiento: new Date(fechaVencFinal),
        },
        create: {
          unidadId: u.id,
          periodoFinalizadoId: periodoFinalizado.id,
          periodoMes: Number(periodoMes),
          periodoAnio: Number(periodoAnio),
          montoOrdinario: montoUfOrd,
          montoExtraordinario: montoUfExt,
          montoCargos: montoUfCargos,
          recargoMora: moraUf,
          totalPagar: montoUfTotal,
          fechaVencimiento: new Date(fechaVencFinal),
          estado: 'pendiente',
        },
      });
    }

    return NextResponse.json({ success: true, message: 'Liquidación emitida correctamente.' });
  } catch (error) {
    console.error("Emitir error:", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
