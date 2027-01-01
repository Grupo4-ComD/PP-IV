import { NextResponse } from 'next/server';
import { PrismaClient } from '@prisma/client';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

export const dynamic = 'force-dynamic';

const prisma = new PrismaClient();

export async function GET() {
  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || '',
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
      {
        cookies: {
          getAll() { return cookieStore.getAll(); }
        }
      }
    );

    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const userRole = user.user_metadata?.rol || 'vecino';
    const isAdmin = userRole === 'admin' || (user.email && user.email.includes('admin'));

    if (!isAdmin) {
      return NextResponse.json({ error: 'Acceso denegado. Se requiere rol de Administrador.' }, { status: 403 });
    }

    const unidades = await prisma.unidad.findMany({
      orderBy: { numeroUf: 'asc' },
    });

    // Tomamos el mes y año actual dinámicamente
    const hoy = new Date();
    const periodoMes = hoy.getMonth() + 1;
    const periodoAnio = hoy.getFullYear();

    const fechaInicioMes = new Date(periodoAnio, periodoMes - 1, 1);
    const fechaFinMes = new Date(periodoAnio, periodoMes, 0, 23, 59, 59);

    const pagos = await prisma.pagoVecino.findMany({
      where: {
        estado: 'aprobado',
        OR: [
          { periodoMes, periodoAnio },
          { fechaPago: { gte: fechaInicioMes, lte: fechaFinMes } }
        ]
      }
    });
    
    const recaudacionMes = pagos.reduce((sum, p) => sum + Number(p.monto), 0);

    const tickets = await prisma.ticketReclamo.count({
      where: { estado: { notIn: ['resuelto', 'cerrado'] } }
    });

    // Calcular estado de deuda usando la última expensa emitida por unidad (cada período ya arrastra saldo anterior)
    const todasLasExpensas = await prisma.expensa.findMany({
      orderBy: [{ periodoAnio: 'desc' }, { periodoMes: 'desc' }],
    });

    let ufsAlDia = 0;
    let ufsMora = 0;
    let totalMoraPendiente = 0;

    const unidadesConEstado = unidades.map((u) => {
      const ultimaExpensa = todasLasExpensas.find((e) => e.unidadId === u.id);
      const estaImpaga = Boolean(ultimaExpensa && ultimaExpensa.estado !== 'pagado');
      const deudaUnidad = estaImpaga && ultimaExpensa ? Number(ultimaExpensa.totalPagar) : 0;
      const enMora = Boolean(
        estaImpaga &&
          ultimaExpensa &&
          (Number(ultimaExpensa.recargoMora) > 0 ||
            (ultimaExpensa.fechaVencimiento && new Date(ultimaExpensa.fechaVencimiento) < hoy))
      );
      const tieneDeuda = deudaUnidad > 0;

      if (tieneDeuda) {
        totalMoraPendiente += deudaUnidad;
      }

      if (enMora) {
        ufsMora++;
      } else if (!tieneDeuda) {
        ufsAlDia++;
      }

      return {
        id: u.id.toString(),
        numero_uf: u.numeroUf,
        piso_depto: u.pisoDepto,
        propietario_nombre: u.propietarioNombre,
        email: u.email,
        porcentual_m2: Number(u.coeficienteProrrateo),
        estado_expensa: tieneDeuda ? (enMora ? "mora" : "pendiente") : "pagado",
        saldo_pendiente: deudaUnidad
      };
    });

    totalMoraPendiente = Math.round(totalMoraPendiente * 100) / 100;

    // --- CÁLCULO DE SALDO DE CAJA Y MOVIMIENTOS ---
    const gastosData = await prisma.gasto.findMany({
      orderBy: [
        { fechaGasto: 'desc' },
        { createdAt: 'desc' },
        { id: 'desc' }
      ],
      take: 100
    });
    
    const pagosData = await prisma.pagoVecino.findMany({
      where: { estado: 'aprobado' },
      include: { unidad: true },
      orderBy: [
        { fechaPago: 'desc' },
        { createdAt: 'desc' },
        { id: 'desc' }
      ],
      take: 100
    });

    const cargosData = await prisma.cargoParticular.findMany({
      include: { unidad: true },
      orderBy: [
        { periodoAnio: 'desc' },
        { periodoMes: 'desc' },
        { createdAt: 'desc' },
        { id: 'desc' }
      ],
      take: 100
    });

    const cargosIndividualesData = cargosData.filter((c) => {
      const con = (c.concepto || '').toUpperCase();
      return !con.startsWith('CUOTA EXTRA:');
    });

    const movimientos = [
      ...gastosData.map(g => {
        const con = (g.concepto || '').toUpperCase();
        const esAjuste = con.includes('AJUSTE');
        const esIngreso = Number(g.monto) < 0;
        const conceptoLimpio = g.concepto.replace(/\s*_sd\b/gi, '').trim();

        let tipo: 'GASTO' | 'INGRESO' | 'EGRESO' = 'GASTO';
        if (esAjuste) {
          tipo = esIngreso ? 'INGRESO' : 'EGRESO';
        } else if (esIngreso) {
          tipo = 'INGRESO';
        }

        const dateRaw = g.fechaGasto || g.createdAt || new Date();
        const dateIso = new Date(dateRaw).toISOString().split('T')[0];
        const [anioStr, mesStr, diaStr] = dateIso.split('-');
        const fechaFormateada = `${diaStr}/${mesStr}/${anioStr}`;
        const createdTimestamp = g.createdAt ? new Date(g.createdAt).getTime() : new Date(dateRaw).getTime();
        const dateTimestamp = new Date(`${anioStr}-${mesStr}-${diaStr}T00:00:00Z`).getTime();

        return {
          id: `g-${g.id}`,
          periodo: g.periodoMes && g.periodoAnio ? `${String(g.periodoMes).padStart(2, '0')}/${g.periodoAnio}` : `${mesStr}/${anioStr}`,
          detalle: conceptoLimpio,
          monto: Math.abs(Number(g.monto)),
          tipo,
          fecha: dateTimestamp,
          createdAtTime: createdTimestamp,
          idNum: Number(g.id),
          fecha_movimiento: fechaFormateada
        };
      }),
      ...pagosData.map(p => {
        const dateRaw = p.fechaPago || p.createdAt || new Date();
        const dateIso = new Date(dateRaw).toISOString().split('T')[0];
        const [anioStr, mesStr, diaStr] = dateIso.split('-');
        const fechaFormateada = `${diaStr}/${mesStr}/${anioStr}`;
        const createdTimestamp = p.createdAt ? new Date(p.createdAt).getTime() : new Date(dateRaw).getTime();
        const dateTimestamp = new Date(`${anioStr}-${mesStr}-${diaStr}T00:00:00Z`).getTime();

        return {
          id: `p-${p.id}`,
          periodo: `${p.periodoMes.toString().padStart(2, '0')}/${p.periodoAnio}`,
          detalle: `Cobro (U. ${p.unidad.pisoDepto})`,
          monto: Number(p.monto),
          tipo: 'PAGO' as const,
          fecha: dateTimestamp,
          createdAtTime: createdTimestamp,
          idNum: Number(p.id),
          fecha_movimiento: fechaFormateada
        };
      }),
      ...cargosIndividualesData.map(c => {
        const dateRaw = c.createdAt || new Date(c.periodoAnio, c.periodoMes - 1, 1);
        const dateIso = new Date(dateRaw).toISOString().split('T')[0];
        const [anioStr, mesStr, diaStr] = dateIso.split('-');
        const fechaFormateada = `${diaStr}/${mesStr}/${anioStr}`;
        const createdTimestamp = c.createdAt ? new Date(c.createdAt).getTime() : new Date(dateRaw).getTime();
        const dateTimestamp = new Date(`${anioStr}-${mesStr}-${diaStr}T00:00:00Z`).getTime();
        const montoNum = Number(c.monto);

        return {
          id: `c-${c.id}`,
          periodo: `${String(c.periodoMes).padStart(2, '0')}/${c.periodoAnio}`,
          detalle: `${c.concepto} (U. ${c.unidad.pisoDepto})`,
          monto: Math.abs(montoNum),
          tipo: (montoNum < 0 ? 'DESCUENTO' : 'CARGO') as 'DESCUENTO' | 'CARGO',
          fecha: dateTimestamp,
          createdAtTime: createdTimestamp,
          idNum: Number(c.id),
          fecha_movimiento: fechaFormateada
        };
      })
    ].sort((a, b) => {
      // 1. Fecha de movimiento más reciente primero (ej. 03/11 antes de 02/11)
      if (b.fecha !== a.fecha) {
        return b.fecha - a.fecha;
      }
      // 2. Si son del mismo día, el registrado más recientemente (createdAt)
      if (b.createdAtTime !== a.createdAtTime) {
        return b.createdAtTime - a.createdAtTime;
      }
      // 3. Desempate por ID descendente
      return b.idNum - a.idNum;
    }).slice(0, 100);

    const totalPagos = await prisma.pagoVecino.aggregate({ where: { estado: 'aprobado' }, _sum: { monto: true } });
    const todosLosGastos = await prisma.gasto.findMany();

    let egresosCaja = 0;
    let ingresosAjusteCaja = 0;

    for (const g of todosLosGastos) {
      const con = (g.concepto || '').toUpperCase();
      const monto = Number(g.monto);
      const esAjuste = con.includes('AJUSTE');

      if (esAjuste) {
        if (monto < 0) {
          ingresosAjusteCaja += Math.abs(monto);
        } else {
          egresosCaja += monto;
        }
      } else if (!con.includes('_SD')) {
        egresosCaja += monto;
      }
    }

    // Saldo real de Caja Bancaria (Total cobrado histórico + Ajustes ingreso - Total egresos reales)
    const saldoCaja = Number(totalPagos._sum.monto || 0) + ingresosAjusteCaja - egresosCaja;

    const limpiezasEnVerificacion = await prisma.limpiezaRotativa.findMany({
      where: { estado: 'en_verificacion' },
      include: { unidadAsignada: true, unidadSustituta: true }
    });

    const limpiezasVencidas = await prisma.limpiezaRotativa.findMany({
      where: { 
        estado: 'programado',
        semanaFin: { lt: new Date() }
      },
      include: { unidadAsignada: true }
    });

    const config = await prisma.configuracionConsorcio.findFirst({ where: { id: 1 } });
    const montoMulta = config?.montoMultaLimpieza ? Number(config.montoMultaLimpieza) : 30000;

    return NextResponse.json({
      saldoCaja,
      movimientos,
      recaudacionMes,
      ufsAlDia,
      ufsMora,
      totalMoraPendiente,
      ticketsActivos: tickets,
      unidades: unidadesConEstado,
      montoMulta,
      limpiezasEnVerificacion: limpiezasEnVerificacion.map(l => ({
        id: l.id.toString(),
        numero_uf: l.unidadAsignada.numeroUf,
        piso_depto: l.unidadAsignada.pisoDepto,
        residente: l.unidadAsignada.propietarioNombre,
        semana_inicio: l.semanaInicio.toISOString().split('T')[0],
        tipo: l.unidadIdSustituta ? 'denuncia' : 'verificacion',
        denunciante_uf: l.unidadSustituta?.numeroUf || null,
        denunciante_nombre: l.unidadSustituta?.propietarioNombre || null,
      })),
      limpiezasVencidas: limpiezasVencidas.map(l => ({
        id: l.id.toString(),
        numero_uf: l.unidadAsignada.numeroUf,
        piso_depto: l.unidadAsignada.pisoDepto,
        residente: l.unidadAsignada.propietarioNombre,
        semana_inicio: l.semanaInicio.toISOString().split('T')[0],
        tipo: 'vencida'
      }))
    });
  } catch (error) {
    console.error('Error fetching dashboard:', error);
    return NextResponse.json({ error: 'Error fetching dashboard metrics' }, { status: 500 });
  }
}
