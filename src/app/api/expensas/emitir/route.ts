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

    // 2.0 Cargar configuración del consorcio (mora, comisión MP, fondo de reserva, vencimiento, etc.)
    const config = await prisma.configuracionConsorcio.findFirst({ where: { id: 1 } });
    const tasaMoraPorc = config?.tasaInteresMora != null ? Number(config.tasaInteresMora) : 7;
    const tasaMora = tasaMoraPorc / 100;
    const tasaMp = config?.comisionPasarelaMp != null ? Number(config.comisionPasarelaMp) / 100 : 0.006;
    const montoFondoReservaConfig = config?.montoFondoReserva != null ? Number(config.montoFondoReserva) : 300000;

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
    const mesNum = Number(periodoMes);
    const anioNum = Number(periodoAnio);
    const unidades = await prisma.unidad.findMany();
    
    // Gastos del período indicado
    const startDate = new Date(anioNum, mesNum - 1, 1);
    const endDate = new Date(anioNum, mesNum, 0, 23, 59, 59);
    const fechaCierrePeriodoUtc = new Date(Date.UTC(anioNum, mesNum, 0, 12, 0, 0));

    // 3.1 Generar o actualizar automáticamente el gasto ordinario "Impuestos MP" (0,6% sobre cobros aprobados de esta liquidación)
    // El período de cada pago indica la expensa que cancela, por lo que en la liquidación
    // del mes M (ej. Diciembre 2026) entran los cobros imputados a M - 1 (ej. Noviembre 2026).
    const pagoMesActual = mesNum === 1 ? 12 : mesNum - 1;
    const pagoAnioActual = mesNum === 1 ? anioNum - 1 : anioNum;

    const pagosDelPeriodo = await prisma.pagoVecino.findMany({
      where: {
        periodoMes: pagoMesActual,
        periodoAnio: pagoAnioActual,
        estado: 'aprobado',
      },
    });
    const totalCobradoPeriodo = pagosDelPeriodo.reduce((acc, p) => acc + Number(p.monto), 0);
    const totalRetencionMp = Math.round(totalCobradoPeriodo * tasaMp * 100) / 100;

    let gastos = await prisma.gasto.findMany({
      where: {
        fechaGasto: {
          gte: startDate,
          lte: endDate,
        },
      },
    });

    const gastoMpExistente = gastos.find((g) => {
      const con = (g.concepto || '').trim().toUpperCase();
      return con === 'IMPUESTOS MP' || con.includes('IMPUESTOS MP') || con.includes('IMPUESTO MP');
    });

    if (totalRetencionMp > 0) {
      if (gastoMpExistente) {
        await prisma.gasto.update({
          where: { id: gastoMpExistente.id },
          data: {
            monto: totalRetencionMp,
            categoria: 'ordinario',
            periodoMes: mesNum,
            periodoAnio: anioNum,
          },
        });
      } else {
        await prisma.gasto.create({
          data: {
            concepto: 'Impuestos MP',
            monto: totalRetencionMp,
            categoria: 'ordinario',
            periodoMes: mesNum,
            periodoAnio: anioNum,
            fechaGasto: fechaCierrePeriodoUtc,
          },
        });
      }
      // Recargar gastos con Impuestos MP actualizado para que entre en el prorrateo y en Estado de Caja
      gastos = await prisma.gasto.findMany({
        where: {
          fechaGasto: {
            gte: startDate,
            lte: endDate,
          },
        },
      });
    } else if (gastoMpExistente) {
      await prisma.gasto.delete({ where: { id: gastoMpExistente.id } });
      gastos = gastos.filter((g) => g.id !== gastoMpExistente.id);
    }

    // Cargos del período según periodoMes y periodoAnio
    let cargos = await prisma.cargoParticular.findMany({
      where: {
        periodoMes: mesNum,
        periodoAnio: anioNum,
      },
    });

    // 3.2 Generar o actualizar automáticamente la Cuota Extra de Fondo de Reserva (según Configuración, ej. $300.000)
    const CONCEPTO_FONDO_RESERVA = 'Cuota Extra: Fondo de reserva (Fondo)';
    const cargosFondoExistentes = cargos.filter((c) => {
      const con = (c.concepto || '').toUpperCase();
      return con.includes('FONDO') || con.includes('RESERVA');
    });

    if (montoFondoReservaConfig > 0) {
      if (cargosFondoExistentes.length === 0) {
        // No estaba cargado aún: distribuirlo automáticamente entre todas las UFs por coeficiente
        await prisma.cargoParticular.createMany({
          data: unidades.map((u) => ({
            unidadId: u.id,
            concepto: CONCEPTO_FONDO_RESERVA,
            monto: Math.round(montoFondoReservaConfig * (Number(u.coeficienteProrrateo) / 100) * 100) / 100,
            periodoMes: mesNum,
            periodoAnio: anioNum,
          })),
        });
        cargos = await prisma.cargoParticular.findMany({
          where: { periodoMes: mesNum, periodoAnio: anioNum },
        });
      } else if (
        cargosFondoExistentes.every((c) => c.concepto === CONCEPTO_FONDO_RESERVA) &&
        cargosFondoExistentes.length === unidades.length
      ) {
        // Si ya existía el generado automáticamente, sincronizar sus importes con el valor actual de Configuración
        await Promise.all(
          cargosFondoExistentes.map((c) => {
            const u = unidades.find((un) => un.id === c.unidadId);
            if (!u) return Promise.resolve();
            const nuevoMonto =
              Math.round(montoFondoReservaConfig * (Number(u.coeficienteProrrateo) / 100) * 100) / 100;
            if (Number(c.monto) === nuevoMonto) return Promise.resolve();
            return prisma.cargoParticular.update({
              where: { id: c.id },
              data: { monto: nuevoMonto },
            });
          })
        );
        cargos = await prisma.cargoParticular.findMany({
          where: { periodoMes: mesNum, periodoAnio: anioNum },
        });
      }
    }

    // 4. Cálculos del Motor de Prorrateo
    // Se excluyen del prorrateo:
    // - "AJUSTE": ajustes contables de caja
    // - "[FONDO]": gastos abonados con Fondo de Reserva (descuentan de caja pero NO se cobran a los vecinos)
    // Los gastos con "_SD" (sin descuento de caja) SÍ se prorratean en expensas.
    const gastosProrrateables = gastos.filter(g => {
      const con = (g.concepto || '').toUpperCase();
      const esAjusteCaja = con.includes('AJUSTE');
      const esUsoFondo = con.includes('[FONDO]');
      return !esAjusteCaja && !esUsoFondo && Number(g.monto) > 0;
    });

    const totalGastosOrdinarios = Math.round(
      gastosProrrateables
        .filter((g) => {
          const con = (g.concepto || '').toUpperCase();
          return g.categoria === "ordinario" && !con.includes('FONDO') && !con.includes('RESERVA');
        })
        .reduce((acc, g) => acc + Number(g.monto), 0) * 100
    ) / 100;

    const totalGastosExtraordinarios = Math.round(
      gastosProrrateables
        .filter((g) => {
          const con = (g.concepto || '').toUpperCase();
          return g.categoria === "extraordinario" || g.categoria === "fondo_comun" || con.includes('FONDO') || con.includes('RESERVA');
        })
        .reduce((acc, g) => acc + Number(g.monto), 0) * 100
    ) / 100;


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

    // Cargos particulares individuales (multas, moras, descuentos, etc.)
    const cargosIndividuales = cargos.filter(c => {
      const con = (c.concepto || '').toUpperCase();
      return !con.includes('CUOTA') && !con.includes('FONDO') && !con.includes('RESERVA');
    });

    const totalProrratearOrdinario = totalGastosOrdinarios;

    // 5. Crear o actualizar el registro oficial de PeriodoFinalizado (RF-08)
    const periodoFinalizado = await prisma.periodoFinalizado.upsert({
      where: {
        uq_periodo_cierre: {
          periodoMes: mesNum,
          periodoAnio: anioNum,
        },
      },
      update: {
        totalOrdinarias: totalGastosOrdinarios,
        totalExtraordinarias: totalGastosExtraordinarios + totalCargosFondoReserva + totalCuotasExtra,
        totalFondoReserva: totalCargosFondoReserva,
        totalRetencionMp: totalRetencionMp,
      },
      create: {
        periodoMes: mesNum,
        periodoAnio: anioNum,
        totalOrdinarias: totalGastosOrdinarios,
        totalExtraordinarias: totalGastosExtraordinarios + totalCargosFondoReserva + totalCuotasExtra,
        totalFondoReserva: totalCargosFondoReserva,
        totalRetencionMp: totalRetencionMp,
        estado: 'abierto',
      },
    });

    // 6. Generar lote de expensas + cargos automáticos de mora (7%) en cargos_particulares
    // Así la Planilla de Distribución (liquidaciones.ts) y Expensas coinciden al centavo.
    const gastosPrevios = await prisma.gasto.findMany({
      where: {
        fechaGasto: { lt: startDate },
      },
    });
    const totalGastosPreviosProrrateables = gastosPrevios
      .filter((g) => {
        const con = (g.concepto || '').toUpperCase();
        return !con.includes('AJUSTE') && !con.includes('[FONDO]') && Number(g.monto) > 0;
      })
      .reduce((acc, g) => acc + Number(g.monto), 0);

    const conceptoMoraAuto = `Interés por mora ${tasaMoraPorc}% sobre saldo impago`;
    let morasGeneradas = 0;

    for (const u of unidades) {
      const coef = Number(u.coeficienteProrrateo);
      const cargoFondoUf = cargosFondoReserva
        .filter((c: any) => c.unidadId === u.id)
        .reduce((acc: number, c: any) => acc + Number(c.monto), 0);

      const cuotaExtraUf = cuotasExtra
        .filter((c: any) => c.unidadId === u.id)
        .reduce((acc: number, c: any) => acc + Number(c.monto), 0);

      const cargosUnidadIndiv = cargosIndividuales.filter((c: any) => c.unidadId === u.id);

      const montoUfOrd = Math.round(((totalProrratearOrdinario * coef) / 100) * 100) / 100;
      const montoUfExt = Math.round((((totalGastosExtraordinarios * coef) / 100) + cargoFondoUf + cuotaExtraUf) * 100) / 100;

      // Regla de Negocio: Recargo por mora sobre saldos deudores vencidos de períodos anteriores
      // deuda_anterior_real = saldoAnteriorInicial + gastosPreviosProrrateados + cargosPrevios - pagosPreviosYMes
      const [pagosHistoricos, cargosPrevios] = await Promise.all([
        prisma.pagoVecino.aggregate({
          where: {
            unidadId: u.id,
            estado: 'aprobado',
            OR: [
              { periodoAnio: { lt: pagoAnioActual } },
              { periodoAnio: pagoAnioActual, periodoMes: { lte: pagoMesActual } },
            ],
          },
          _sum: { monto: true },
        }),
        prisma.cargoParticular.aggregate({
          where: {
            unidadId: u.id,
            OR: [
              { periodoAnio: { lt: anioNum } },
              { periodoAnio: anioNum, periodoMes: { lt: mesNum } },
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

      // Separar cargo de mora automático (si ya existe por re-emisión) de moras manuales (ej. pago fuera de término)
      const cargoMoraAutoExistente = cargosUnidadIndiv.find((c: any) => {
        const con = (c.concepto || '').toUpperCase();
        return con.includes('MORA') && con.includes('SALDO IMPAGO');
      });
      const cargosMoraManual = cargosUnidadIndiv.filter((c: any) => {
        const con = (c.concepto || '').toUpperCase();
        return con.includes('MORA') && c.id !== cargoMoraAutoExistente?.id;
      });
      const otrosCargosSinMora = cargosUnidadIndiv
        .filter((c: any) => !(c.concepto || '').toUpperCase().includes('MORA'))
        .reduce((acc: number, c: any) => acc + Number(c.monto), 0);

      let moraUf = cargosMoraManual.reduce((acc: number, c: any) => acc + Number(c.monto), 0);

      if (cargosMoraManual.length === 0 && subtotalDeuda > 0.01) {
        const moraCalculada = Math.round(subtotalDeuda * tasaMora * 100) / 100;
        moraUf = moraCalculada;
        morasGeneradas++;

        if (cargoMoraAutoExistente) {
          await prisma.cargoParticular.update({
            where: { id: cargoMoraAutoExistente.id },
            data: { concepto: conceptoMoraAuto, monto: moraCalculada },
          });
        } else {
          await prisma.cargoParticular.create({
            data: {
              unidadId: u.id,
              concepto: conceptoMoraAuto,
              monto: moraCalculada,
              periodoMes: mesNum,
              periodoAnio: anioNum,
            },
          });
        }
      } else if (cargoMoraAutoExistente) {
        // Si ya canceló su deuda o tiene mora manual, limpiar el cargo automático previo
        await prisma.cargoParticular.delete({ where: { id: cargoMoraAutoExistente.id } });
      }

      const montoUfCargos = Math.round(otrosCargosSinMora * 100) / 100;
      const moraUfRounded = Math.round(moraUf * 100) / 100;
      const montoUfTotal = Math.round(Math.max(0, subtotalDeuda + montoUfOrd + montoUfExt + montoUfCargos + moraUfRounded) * 100) / 100;

      await prisma.expensa.upsert({
        where: {
          uq_unidad_periodo: {
            unidadId: u.id,
            periodoMes: mesNum,
            periodoAnio: anioNum,
          },
        },
        update: {
          periodoFinalizadoId: periodoFinalizado.id,
          montoOrdinario: montoUfOrd,
          montoExtraordinario: montoUfExt,
          montoCargos: montoUfCargos,
          recargoMora: moraUfRounded,
          totalPagar: montoUfTotal,
          fechaVencimiento: new Date(fechaVencFinal),
        },
        create: {
          unidadId: u.id,
          periodoFinalizadoId: periodoFinalizado.id,
          periodoMes: mesNum,
          periodoAnio: anioNum,
          montoOrdinario: montoUfOrd,
          montoExtraordinario: montoUfExt,
          montoCargos: montoUfCargos,
          recargoMora: moraUfRounded,
          totalPagar: montoUfTotal,
          fechaVencimiento: new Date(fechaVencFinal),
          estado: 'pendiente',
        },
      });
    }

    return NextResponse.json({
      success: true,
      impuestosMp: totalRetencionMp,
      fondoReserva: totalCargosFondoReserva,
      morasGeneradas,
      message: `Liquidación emitida correctamente. Fondo de Reserva: $${totalCargosFondoReserva.toLocaleString('es-AR', { minimumFractionDigits: 2 })} • Impuestos MP: $${totalRetencionMp.toLocaleString('es-AR', { minimumFractionDigits: 2 })} • Intereses por mora: ${morasGeneradas} UF(s).`,
    });
  } catch (error) {
    console.error("Emitir error:", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
