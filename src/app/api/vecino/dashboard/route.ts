import { NextResponse } from 'next/server';
import { PrismaClient } from '@prisma/client';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

const prisma = new PrismaClient();
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || '',
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
      {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          }
        }
      }
    );

    const { data: { user } } = await supabase.auth.getUser();

    if (!user || !user.email) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const usuario = await prisma.usuario.findUnique({
      where: { email: user.email },
      include: { unidad: true }
    });

    if (!usuario || !usuario.unidad) {
      return NextResponse.json(
        { error: 'No se encontró una unidad asociada al usuario' },
        { status: 404 }
      );
    }

    const unidad = usuario.unidad;

    // Si unidad sigue siendo null (caso extremo), retornamos error
    if (!unidad) {
      return NextResponse.json({ error: 'Unidad no encontrada' }, { status: 404 });
    }

    // Traer la última expensa emitida para mostrar el "Mes Actual" (ya incluye saldo arrastrado)
    const ultimaExpensa = await prisma.expensa.findFirst({
      where: { unidadId: unidad.id },
      orderBy: [
        { periodoAnio: 'desc' },
        { periodoMes: 'desc' }
      ]
    });

    const saldoPendiente =
      ultimaExpensa && ultimaExpensa.estado !== 'pagado' ? Number(ultimaExpensa.totalPagar) : 0;

    let expensaRes = null;
    if (ultimaExpensa) {
      // En liquidación a mes vencido, la expensa del período M se cancela con pagos ingresados
      // en el período siguiente (M + 1) o posteriores a la emisión.
      const mesCobro = ultimaExpensa.periodoMes === 12 ? 1 : ultimaExpensa.periodoMes + 1;
      const anioCobro = ultimaExpensa.periodoMes === 12 ? ultimaExpensa.periodoAnio + 1 : ultimaExpensa.periodoAnio;

      const pagosPosterior = await prisma.pagoVecino.findMany({
        where: {
          unidadId: unidad.id,
          estado: 'aprobado',
          OR: [
            { periodoAnio: { gt: anioCobro } },
            { periodoAnio: anioCobro, periodoMes: { gte: mesCobro } },
          ],
        },
      });
      const pagoRegistrado = pagosPosterior.reduce((sum, p) => sum + Number(p.monto), 0);

      const totalOriginal = Number(ultimaExpensa.totalPagar);
      const saldoNetoPeriodo =
        ultimaExpensa.estado === 'pagado'
          ? 0
          : Math.round((totalOriginal - pagoRegistrado) * 100) / 100;

      // Deuda anterior implícita ya contemplada en el total de esta liquidación
      const cargosPropiosMes =
        Number(ultimaExpensa.montoOrdinario) +
        Number(ultimaExpensa.montoExtraordinario) +
        Number(ultimaExpensa.montoCargos) +
        Number(ultimaExpensa.recargoMora);
      const deudaAnterior = Math.round(Math.max(0, totalOriginal - cargosPropiosMes) * 100) / 100;

      expensaRes = {
        id: ultimaExpensa.id.toString(),
        unidad_id: ultimaExpensa.unidadId.toString(),
        periodo_mes: ultimaExpensa.periodoMes,
        periodo_anio: ultimaExpensa.periodoAnio,
        monto_ordinario: Number(ultimaExpensa.montoOrdinario),
        monto_extraordinario: Number(ultimaExpensa.montoExtraordinario),
        monto_cargos: Number(ultimaExpensa.montoCargos),
        recargo_mora: Number(ultimaExpensa.recargoMora),
        total_pagar: pagoRegistrado > 0 || ultimaExpensa.estado === 'pagado' ? saldoNetoPeriodo : totalOriginal,
        deuda_anterior: deudaAnterior,
        pago_registrado: pagoRegistrado,
        fecha_vencimiento: ultimaExpensa.fechaVencimiento.toISOString().split('T')[0],
        estado: ultimaExpensa.estado,
        comprobante_url: ultimaExpensa.comprobanteUrl,
      };
    }

    // Calcular tickets activos del vecino
    const ticketsActivos = await prisma.ticketReclamo.count({
      where: { unidadId: unidad.id, estado: { notIn: ['resuelto', 'cerrado'] } }
    });

    // Calcular votaciones activas en todo el consorcio
    const votacionesActivas = await prisma.presupuestoVotacion.count({
      where: { estado: 'en_votacion' }
    });

    // Verificar si el vecino tiene turno de limpieza esta semana
    const hoy = new Date();
    const limpieza = await prisma.limpiezaRotativa.findFirst({
      where: {
        unidadIdAsignada: unidad.id,
        semanaInicio: { lte: hoy },
        semanaFin: { gte: hoy }
      }
    });

    let limpiezaProxima = null;
    if (!limpieza) {
      limpiezaProxima = await prisma.limpiezaRotativa.findFirst({
        where: {
          unidadIdAsignada: unidad.id,
          semanaInicio: { gt: hoy }
        },
        orderBy: { semanaInicio: 'asc' }
      });
    }

    // Obtener mantenimientos (Tanque, Matafuegos)
    const mantenimientos = await prisma.mantenimiento.findMany();

    return NextResponse.json({
      usuario: {
        nombre: usuario?.nombreCompleto || unidad.propietarioNombre,
        email: usuario?.email || unidad.email,
        rol: usuario?.rol || 'vecino'
      },
      unidad: {
        id: unidad.id.toString(),
        numero_uf: unidad.numeroUf,
        piso_depto: unidad.pisoDepto,
        propietario_nombre: unidad.propietarioNombre,
        email: unidad.email,
        coeficiente_prorrateo: Number(unidad.coeficienteProrrateo),
        saldo_pendiente: saldoPendiente
      },
      expensa: expensaRes,
      metricas: {
        ticketsActivos,
        votacionesActivas
      },
      limpiezaTurno: limpieza ? {
        id: limpieza.id.toString(),
        semana_inicio: limpieza.semanaInicio.toISOString().split('T')[0],
        semana_fin: limpieza.semanaFin.toISOString().split('T')[0],
        estado: limpieza.estado
      } : null,
      limpiezaProxima: limpiezaProxima ? {
        semana_inicio: limpiezaProxima.semanaInicio.toISOString().split('T')[0],
        semana_fin: limpiezaProxima.semanaFin.toISOString().split('T')[0]
      } : null,
      mantenimientos: mantenimientos.map(m => ({
        tipo: m.tipo,
        fecha_ultimo: m.fechaUltimo.toISOString().split('T')[0],
        frecuencia_meses: m.frecuenciaMeses
      }))
    });

  } catch (error) {
    console.error('Error fetching vecino dashboard:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}
