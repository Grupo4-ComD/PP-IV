import { PrismaClient, CategoriaGasto } from '@prisma/client';

const prisma = new PrismaClient();

export interface LiquidacionParams {
  periodoMes: number;
  periodoAnio: number;
}

export async function generarLiquidacionConsolidada({ periodoMes, periodoAnio }: LiquidacionParams) {
  // 1. Obtener todas las unidades
  const unidades = await prisma.unidad.findMany({
    orderBy: { numeroUf: 'asc' },
  });

  const fechaInicio = new Date(periodoAnio, periodoMes - 1, 1);
  const fechaFin = new Date(periodoAnio, periodoMes, 0, 23, 59, 59);

  // 2. Obtener gastos del período actual
  const gastosMes = await prisma.gasto.findMany({
    where: { 
      fechaGasto: {
        gte: fechaInicio,
        lte: fechaFin
      }
    },
    orderBy: [
      { fechaGasto: 'asc' },
      { id: 'asc' }
    ]
  });

  // 3. Separar gastos del mes por tipo de prorrateo
  // La reserva de fondo y cuotas especiales se liquidan como EXTRAORDINARIAS
  let totalOrdinarias = 0;
  let totalExtraordinarias = 0;
  let totalUsoFondo = 0;

  gastosMes.forEach(gasto => {
    const con = (gasto.concepto || '').toUpperCase();
    // - "AJUSTE": ajuste contable de caja (impacta caja, no se prorratea).
    // - "[FONDO]": gasto abonado con Fondo de Reserva (descuenta de caja, NO se cobra/prorratea en expensas).
    // - "_SD": gasto sin descuento de caja (SÍ se prorratea en expensas, no descuenta de caja).
    const esAjusteCaja = con.includes('AJUSTE');
    const esUsoFondo = con.includes('[FONDO]');
    if (!esAjusteCaja && esUsoFondo && Number(gasto.monto) > 0) {
      totalUsoFondo += Number(gasto.monto);
    } else if (!esAjusteCaja && !esUsoFondo && Number(gasto.monto) > 0) {
      if (gasto.categoria === CategoriaGasto.ordinario && !con.includes('FONDO') && !con.includes('RESERVA')) {
        totalOrdinarias += Number(gasto.monto);
      } else if (gasto.categoria === CategoriaGasto.extraordinario || gasto.categoria === CategoriaGasto.fondo_comun || con.includes('FONDO') || con.includes('RESERVA')) {
        totalExtraordinarias += Number(gasto.monto);
      }
    }
  });

  // 4. Obtener cargos particulares del mes
  const cargosMes = await prisma.cargoParticular.findMany({
    where: { periodoMes, periodoAnio },
  });

  // Total de cargos de Fondo de Reserva (es cuota extraordinaria)
  const totalFondoReservaCargos = cargosMes
    .filter(c => {
      const con = (c.concepto || '').toUpperCase();
      return con.includes('FONDO') || con.includes('RESERVA');
    })
    .reduce((s, c) => s + Number(c.monto), 0);

  // Total de otras cuotas extraordinarias
  const totalCuotasExtraCargos = cargosMes
    .filter(c => {
      const con = (c.concepto || '').toUpperCase();
      return con.includes('CUOTA') && !con.includes('FONDO') && !con.includes('RESERVA');
    })
    .reduce((s, c) => s + Number(c.monto), 0);

  // 5. Obtener pagos que ingresan en esta liquidación
  // El período de cada pago representa la expensa que cancela, por lo que en la liquidación
  // del mes M (ej. Diciembre 2026) se muestran los cobros imputados a M - 1 (ej. Noviembre 2026).
  const pagoMesActual = periodoMes === 1 ? 12 : periodoMes - 1;
  const pagoAnioActual = periodoMes === 1 ? periodoAnio - 1 : periodoAnio;

  const pagosMes = await prisma.pagoVecino.findMany({
    where: { periodoMes: pagoMesActual, periodoAnio: pagoAnioActual, estado: 'aprobado' },
    orderBy: [
      { unidadId: 'asc' },
      { id: 'asc' }
    ]
  });

  // 6. Obtener movimientos históricos para Deuda Anterior y Saldo de Caja Acumulado
  const pagosPreviosTotal = await prisma.pagoVecino.aggregate({
    where: {
      estado: 'aprobado',
      OR: [
        { periodoAnio: { lt: pagoAnioActual } },
        { periodoAnio: pagoAnioActual, periodoMes: { lt: pagoMesActual } }
      ]
    },
    _sum: { monto: true }
  });

  const gastosPrevios = await prisma.gasto.findMany({
    where: {
      fechaGasto: { lt: fechaInicio }
    }
  });

  let egresosPreviosCaja = 0;
  let totalGastosPreviosProrrateables = 0;

  gastosPrevios.forEach(g => {
    const con = (g.concepto || '').toUpperCase();
    const esAjusteCaja = con.includes('AJUSTE');
    const esUsoFondo = con.includes('[FONDO]');
    if (!esAjusteCaja && !esUsoFondo && Number(g.monto) > 0) {
      totalGastosPreviosProrrateables += Number(g.monto);
    }
    if (g.categoria !== CategoriaGasto.comision_pasarela) {
      if (esAjusteCaja) {
        egresosPreviosCaja += Number(g.monto);
      } else if (!con.includes('_SD')) {
        egresosPreviosCaja += Number(g.monto);
      }
    }
  });

  // Saldo inicial acumulado de la caja
  const saldoInicialCaja = Number(pagosPreviosTotal._sum.monto || 0) - egresosPreviosCaja;

  // --- CÁLCULO DE DISTRIBUCIÓN POR UNIDAD ---
  const distribucion = await Promise.all(unidades.map(async (unidad) => {
    const porcentual = Number(unidad.coeficienteProrrateo);
    
    // a) Deuda Histórica acumulada
    const pagosAnt = await prisma.pagoVecino.aggregate({
      where: {
        unidadId: unidad.id,
        estado: 'aprobado',
        OR: [
          { periodoAnio: { lt: pagoAnioActual } },
          { periodoAnio: pagoAnioActual, periodoMes: { lt: pagoMesActual } }
        ]
      },
      _sum: { monto: true }
    });

    const cargosAnt = await prisma.cargoParticular.aggregate({
      where: {
        unidadId: unidad.id,
        OR: [
          { periodoAnio: { lt: periodoAnio } },
          { periodoAnio: periodoAnio, periodoMes: { lt: periodoMes } }
        ]
      },
      _sum: { monto: true }
    });
    
    const dPrevG = (totalGastosPreviosProrrateables * porcentual) / 100;
    const calcDeudaAnt = Number(unidad.saldoAnteriorInicial) + dPrevG + Number(cargosAnt._sum.monto || 0) - Number(pagosAnt._sum.monto || 0);
    const deudaAnt = Math.round(calcDeudaAnt * 100) / 100;

    // b) Pagos del mes actual para esta unidad
    const pagosUnidad = Math.round(pagosMes.filter(p => p.unidadId === unidad.id).reduce((sum, p) => sum + Number(p.monto), 0) * 100) / 100;

    // c) Subtotal (Deuda Ant - Pagos del período)
    const subtotal = Math.round((deudaAnt - pagosUnidad) * 100) / 100;

    // d) Prorrateos
    const cargosEspeciales = cargosMes.filter(c => c.unidadId === unidad.id);

    // Fondo de Reserva y Cuotas Especiales se liquidan en EXTRAORDINARIAS
    const fondoReservaUnidad = cargosEspeciales
      .filter(c => {
        const con = (c.concepto || '').toUpperCase();
        return con.includes('FONDO') || con.includes('RESERVA');
      })
      .reduce((s, c) => s + Number(c.monto), 0);

    const cuotasExtraUnidad = cargosEspeciales
      .filter(c => {
        const con = (c.concepto || '').toUpperCase();
        return con.includes('CUOTA') && !con.includes('FONDO') && !con.includes('RESERVA');
      })
      .reduce((s, c) => s + Number(c.monto), 0);

    const otrosCargosUnidad = cargosEspeciales
      .filter(c => {
        const con = (c.concepto || '').toUpperCase();
        return !con.includes('CUOTA') && !con.includes('FONDO') && !con.includes('RESERVA');
      })
      .reduce((s, c) => s + Number(c.monto), 0);

    const ordinariasUnidad = Math.round(((totalOrdinarias * porcentual) / 100) * 100) / 100;
    const extraordinariasUnidad = Math.round((((totalExtraordinarias * porcentual) / 100) + fondoReservaUnidad + cuotasExtraUnidad) * 100) / 100;
    const cargosUnidad = Math.round(otrosCargosUnidad * 100) / 100;
    
    // Total de la línea = Subtotal + Ordinarias + Extraordinarias + Cargos
    const total = Math.round((subtotal + ordinariasUnidad + extraordinariasUnidad + cargosUnidad) * 100) / 100;

    return {
      uf: unidad.numeroUf,
      pisoDepto: unidad.pisoDepto,
      propietario: unidad.propietarioNombre,
      porcentual: porcentual,
      deudaAnt: deudaAnt,
      pagos: -pagosUnidad,
      subtotal: subtotal,
      ordinarias: ordinariasUnidad,
      extraordinarias: extraordinariasUnidad,
      cargos: cargosUnidad,
      total: total
    };
  }));

  // --- CÁLCULO ESTADO DE CAJA ---
  let saldoCajaActual = saldoInicialCaja;
   
  const estadoCaja: any[] = []; 

  if (saldoCajaActual !== 0) {
    estadoCaja.push({
      tipo: "saldo_anterior",
      detalle: "SALDO ANTERIOR ACUMULADO",
      ingresos: null,
      ordinarias: null,
      extraordinaria: null,
      usoFondo: null,
      saldo: saldoCajaActual,
      nota: null
    });
  }

  pagosMes.forEach(pago => {
    const u = unidades.find(u => u.id === pago.unidadId);
    saldoCajaActual += Number(pago.monto);
    estadoCaja.push({
      tipo: "ingreso",
      detalle: `Cobro Unidad ${u?.numeroUf} - ${u?.pisoDepto}`,
      ingresos: Number(pago.monto),
      ordinarias: null,
      extraordinaria: null,
      usoFondo: null,
      saldo: saldoCajaActual,
      nota: null
    });
  });

  gastosMes.forEach(gasto => {
    const con = (gasto.concepto || '').toUpperCase();
    const esAjuste = con.includes('AJUSTE');
    const esUsoFondo = !esAjuste && con.includes('[FONDO]') && Number(gasto.monto) > 0;
    const seProrratea = !esAjuste && !esUsoFondo && Number(gasto.monto) > 0;

    if (gasto.categoria !== CategoriaGasto.comision_pasarela) {
      if (esAjuste) {
        saldoCajaActual -= Number(gasto.monto);
      } else if (!con.includes('_SD')) {
        saldoCajaActual -= Number(gasto.monto);
      }
    }
    
    const conceptoLimpio = gasto.concepto
      .replace(/\s*_sd\b/gi, '')
      .replace(/\s*\[FONDO\]/gi, '')
      .trim();

    const esOrd = gasto.categoria === CategoriaGasto.ordinario && !con.includes('FONDO') && !con.includes('RESERVA');
    const esExt = (gasto.categoria === CategoriaGasto.extraordinario || gasto.categoria === CategoriaGasto.fondo_comun || con.includes('FONDO') || con.includes('RESERVA'));

    let detalleFinal = conceptoLimpio;
    if (esAjuste && Number(gasto.monto) > 0) {
      detalleFinal = `${conceptoLimpio} ($ ${Number(gasto.monto).toLocaleString('es-AR', { minimumFractionDigits: 2 })}) [AJUSTE CONTABLE]`;
    }

    estadoCaja.push({
      tipo: esUsoFondo
        ? "uso_fondo"
        : gasto.categoria === CategoriaGasto.comision_pasarela
        ? "fondo"
        : Number(gasto.monto) < 0
        ? "ingreso"
        : "egreso",
      detalle: detalleFinal,
      ingresos: Number(gasto.monto) < 0 ? Math.abs(Number(gasto.monto)) : null,
      ordinarias: (esOrd && seProrratea) ? Number(gasto.monto) : null,
      extraordinaria: (esExt && seProrratea) ? Number(gasto.monto) : null,
      usoFondo: esUsoFondo ? Number(gasto.monto) : null,
      saldo: gasto.categoria !== CategoriaGasto.comision_pasarela ? Math.round(saldoCajaActual * 100) / 100 : null,
      nota: esUsoFondo ? "Abonado con Fondo de Reserva: descuenta de caja, no se cobra en expensas." : null
    });
  });

  // Cuotas de Fondo de Reserva y Cuotas Especiales (se recaudan como extraordinarias, no restan de caja)
  if (totalFondoReservaCargos > 0) {
    estadoCaja.push({
      tipo: "fondo",
      detalle: "Cuota Extra: Fondo de reserva (Fondo)",
      ingresos: null,
      ordinarias: null,
      extraordinaria: totalFondoReservaCargos,
      usoFondo: null,
      saldo: null,
      nota: "Cuota para junta de fondos de reserva y obras, no representa egreso de caja general.",
    });
  }

  if (totalCuotasExtraCargos > 0) {
    estadoCaja.push({
      tipo: "fondo",
      detalle: "Cuota Extraordinaria Especial",
      ingresos: null,
      ordinarias: null,
      extraordinaria: totalCuotasExtraCargos,
      usoFondo: null,
      saldo: null,
      nota: "Cuota recaudada para obras extraordinarias.",
    });
  }

  // Detalle individual de cargos y descuentos del período (para desglose al pie del PDF)
  const detalleCargos = cargosMes
    .filter((c) => {
      const con = (c.concepto || '').toUpperCase();
      return !con.includes('CUOTA') && !con.includes('FONDO') && !con.includes('RESERVA');
    })
    .map((c) => {
      const u = unidades.find((un) => un.id === c.unidadId);
      return {
        uf: u?.numeroUf || 0,
        pisoDepto: u?.pisoDepto || '',
        propietario: u?.propietarioNombre || '',
        concepto: c.concepto,
        monto: Math.round(Number(c.monto) * 100) / 100,
      };
    })
    .sort((a, b) => a.uf - b.uf);

  // Parámetros de configuración para vencimiento y tasa de mora
  const config = await prisma.configuracionConsorcio.findFirst({ where: { id: 1 } });
  const diaVenc = Math.min(Math.max(1, config?.diasVencimientoExpensas ? Number(config.diasVencimientoExpensas) : 15), 28);
  const tasaMora = config?.tasaInteresMora != null ? Number(config.tasaInteresMora) : 7;
  const mesSig = periodoMes === 12 ? 1 : periodoMes + 1;
  const anioSig = periodoMes === 12 ? periodoAnio + 1 : periodoAnio;
  const fechaVencimiento = `${String(diaVenc).padStart(2, '0')}/${String(mesSig).padStart(2, '0')}/${anioSig}`;

  return {
    distribucion,
    estadoCaja,
    detalleCargos,
    meta: {
      fechaVencimiento,
      tasaMora,
    },
    totalesCaja: {
      saldoAnteriorAcumulado: saldoInicialCaja,
      totalIngresos: pagosMes.reduce((s, p) => s + Number(p.monto), 0),
      totalOrdinarias: totalOrdinarias,
      totalExtraordinarias: totalExtraordinarias + totalFondoReservaCargos + totalCuotasExtraCargos,
      totalUsoFondo: Math.round(totalUsoFondo * 100) / 100,
      saldoFinal: saldoCajaActual,
    }
  };
}
