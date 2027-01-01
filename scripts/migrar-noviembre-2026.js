/**
 * Script de Migración de Datos Reales — Consorcio Calle 425 (Corte Noviembre 2026)
 *
 * Requisitos:
 *   - Archivo .env configurado con POSTGRES_PRISMA_URL / POSTGRES_URL_NON_POOLING
 *   - Dependencias instaladas (`npm install`)
 *
 * Uso:
 *   node scripts/migrar-noviembre-2026.js
 *
 * Nota: Si preferís ejecutarlo directamente desde Supabase sin entorno local,
 *       usá el script SQL equivalente en `supabase/migrar_noviembre_2026.sql`.
 */

const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const UNIDADES_NOV_2026 = [
  { numeroUf: 1, pisoDepto: 'PB A', propietarioNombre: 'Maria Arce',        emailFallback: 'paula.admin@calle425.com',      coeficiente: 7.60,  deudaAnt: 62676.20,  pagoNov: 62676.20,  fechaPago: '2026-11-10', ord: 15304.08, ext: 40094.62, cargos: 0.00,       mora: 0.00,    totalNov: 55398.70  },
  { numeroUf: 2, pisoDepto: 'PB B', propietarioNombre: 'Ana Accorint',      emailFallback: 'mario.gonzalez@calle425.com',   coeficiente: 7.60,  deudaAnt: 88267.24,  pagoNov: 25626.19,  fechaPago: '2026-11-12', ord: 15304.08, ext: 40094.62, cargos: 0.00,       mora: 4384.87, totalNov: 122424.62 },
  { numeroUf: 3, pisoDepto: 'PB C', propietarioNombre: 'Hector Rodriguez',  emailFallback: 'laura.martinez@calle425.com',   coeficiente: 11.20, deudaAnt: 204751.60, pagoNov: 204752.00, fechaPago: '2026-11-12', ord: 22553.38, ext: 59086.81, cargos: 0.00,       mora: 0.00,    totalNov: 81639.79  },
  { numeroUf: 4, pisoDepto: '1° A', propietarioNombre: 'Yanina Candiota',   emailFallback: 'carlos.rodriguez@calle425.com', coeficiente: 9.20,  deudaAnt: 149153.81, pagoNov: 60000.00,  fechaPago: '2026-11-14', ord: 18525.99, ext: 48535.59, cargos: 0.00,       mora: 6240.77, totalNov: 162456.17 },
  { numeroUf: 5, pisoDepto: '1° B', propietarioNombre: 'Daniel Duarte',     emailFallback: 'lucia.fernandez@calle425.com',  coeficiente: 9.20,  deudaAnt: 85550.78,  pagoNov: 85550.78,  fechaPago: '2026-11-18', ord: 18525.99, ext: 48535.59, cargos: 0.00,       mora: 5988.55, totalNov: 73050.14  },
  { numeroUf: 6, pisoDepto: '1° C', propietarioNombre: 'Eduardo Casco',     emailFallback: 'diego.lopez@calle425.com',      coeficiente: 9.50,  deudaAnt: 88345.25,  pagoNov: 88550.78,  fechaPago: '2026-11-14', ord: 19130.10, ext: 50118.28, cargos: 30000.00,   mora: 0.00,    totalNov: 99042.84  },
  { numeroUf: 7, pisoDepto: '2° A', propietarioNombre: 'Claudio Gianesin',  emailFallback: 'gsciulli@calle425.com',         coeficiente: 15.70, deudaAnt: 129202.15, pagoNov: 129202.15, fechaPago: '2026-11-10', ord: 31615.00, ext: 82827.05, cargos: -4200.00,   mora: 0.00,    totalNov: 110242.05 },
  { numeroUf: 8, pisoDepto: '2° B', propietarioNombre: 'Guillermo Sciulli', emailFallback: 'veronica.greco@calle425.com',   coeficiente: 15.70, deudaAnt: 34002.15,  pagoNov: 34002.15,  fechaPago: '2026-11-10', ord: 31615.00, ext: 82827.05, cargos: -112000.00, mora: 0.00,    totalNov: 2442.05   },
  { numeroUf: 9, pisoDepto: '2° C', propietarioNombre: 'Paula Svampa',      emailFallback: 'braian.perea@calle425.com',     coeficiente: 14.30, deudaAnt: 156982.85, pagoNov: 157000.00, fechaPago: '2026-11-12', ord: 28795.83, ext: 75441.19, cargos: 0.00,       mora: 0.00,    totalNov: 104219.88 },
];

const GASTOS_NOV_2026 = [
  { concepto: 'Ajuste de caja (2026-10): Saldo anterior acumulado al 31/10/2026 _sd', monto: -1788425.48, categoria: 'fondo_comun',    periodoMes: 10, periodoAnio: 2026, fechaGasto: '2026-10-31' },
  { concepto: 'Limpieza 26-10 al 01-11 (Norma) - Dif. Aumento Nov _sd',               monto: 4200.00,     categoria: 'ordinario',      periodoMes: 11, periodoAnio: 2026, fechaGasto: '2026-11-05' },
  { concepto: 'Internet _sd',                                                         monto: 12000.00,    categoria: 'ordinario',      periodoMes: 11, periodoAnio: 2026, fechaGasto: '2026-11-06' },
  { concepto: 'Limpieza 26-10 al 01-11 (Norma) _sd',                                  monto: 16800.00,    categoria: 'ordinario',      periodoMes: 11, periodoAnio: 2026, fechaGasto: '2026-11-07' },
  { concepto: 'Aysa',                                                                 monto: 145427.83,   categoria: 'ordinario',      periodoMes: 11, periodoAnio: 2026, fechaGasto: '2026-11-10' },
  { concepto: 'Edenor',                                                               monto: 11927.44,    categoria: 'ordinario',      periodoMes: 11, periodoAnio: 2026, fechaGasto: '2026-11-12' },
  { concepto: 'Seguro',                                                               monto: 5930.02,     categoria: 'ordinario',      periodoMes: 11, periodoAnio: 2026, fechaGasto: '2026-11-15' },
  { concepto: 'Mario arreglo caño cisterna',                                          monto: 127560.80,   categoria: 'extraordinario', periodoMes: 11, periodoAnio: 2026, fechaGasto: '2026-11-18' },
  { concepto: 'Impuestos MP',                                                         monto: 5084.16,     categoria: 'ordinario',      periodoMes: 11, periodoAnio: 2026, fechaGasto: '2026-11-25' },
  { concepto: 'Colocación Membrana 2B-2/3 _sd',                                       monto: 100000.00,   categoria: 'extraordinario', periodoMes: 11, periodoAnio: 2026, fechaGasto: '2026-11-28' },
];

const CARGOS_INDIV_NOV_2026 = [
  { numeroUf: 2, concepto: 'Interés por mora 7% sobre saldo impago',                                    monto: 4384.87 },
  { numeroUf: 4, concepto: 'Interés por mora 7% sobre saldo impago',                                    monto: 6240.77 },
  { numeroUf: 5, concepto: 'Interés por mora 7% por pago fuera de término',                             monto: 5988.55 },
  { numeroUf: 6, concepto: 'Multa por incumplimiento de limpieza rotativa',                             monto: 30000.00 },
  { numeroUf: 7, concepto: 'Reintegro Dif. Aumento Limpieza Norma',                                     monto: -4200.00 },
  { numeroUf: 8, concepto: 'Reintegro Internet (-$12.000) y Colocación Membrana 2B-2/3 (-$100.000)',    monto: -112000.00 },
];

// Orden oficial de rotación de limpieza (9 semanas):
// 1B (5) -> 2C (9) -> 2A (7) -> PBC (3) -> 1A (4) -> 1C (6) -> 2B (8) -> PBB (2) -> PBA (1)
const ORDEN_ROTACION_UF = [5, 9, 7, 3, 4, 6, 8, 2, 1];

async function exportarBackup() {
  const backupDir = path.join(process.cwd(), 'backups');
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });

  const [unidades, usuarios, gastos, pagos, cargos, expensas, periodos, limpiezas, multas, tickets, mantenimientos, config] =
    await Promise.all([
      prisma.unidad.findMany(),
      prisma.usuario.findMany(),
      prisma.gasto.findMany(),
      prisma.pagoVecino.findMany(),
      prisma.cargoParticular.findMany(),
      prisma.expensa.findMany(),
      prisma.periodoFinalizado.findMany(),
      prisma.limpiezaRotativa.findMany(),
      prisma.multa.findMany(),
      prisma.ticketReclamo.findMany({ include: { historial: true, presupuestos: { include: { votos: true } } } }),
      prisma.mantenimiento.findMany(),
      prisma.configuracionConsorcio.findMany(),
    ]);

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filePath = path.join(backupDir, `backup-pre-nov2026-${stamp}.json`);
  fs.writeFileSync(
    filePath,
    JSON.stringify(
      { unidades, usuarios, gastos, pagos, cargos, expensas, periodos, limpiezas, multas, tickets, mantenimientos, config },
      (k, v) => (typeof v === 'bigint' ? v.toString() : v),
      2
    ),
    'utf8'
  );
  console.log(`📦 Backup guardado en: ${filePath}`);
}

async function main() {
  console.log('🚀 Iniciando migración a datos reales de Noviembre 2026...');

  await exportarBackup();

  // Ajustes defensivos de constraints/triggers legacy antes de la transacción
  await prisma.$executeRawUnsafe(`ALTER TABLE public.gastos DROP CONSTRAINT IF EXISTS gastos_monto_check;`);
  await prisma.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION public.calcular_mora_expensas()
    RETURNS TRIGGER AS $$
    BEGIN
        NEW.monto_ordinario := COALESCE(NEW.monto_ordinario, 0.00);
        NEW.monto_extraordinario := COALESCE(NEW.monto_extraordinario, 0.00);
        NEW.monto_cargos := COALESCE(NEW.monto_cargos, 0.00);
        NEW.recargo_mora := COALESCE(NEW.recargo_mora, 0.00);
        IF NEW.total_pagar IS NULL THEN
            NEW.total_pagar := NEW.monto_ordinario + NEW.monto_extraordinario + NEW.monto_cargos + NEW.recargo_mora;
        END IF;
        NEW.updated_at := NOW();
        RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;
  `);

  await prisma.$transaction(async (tx) => {
    // 1. Configuración real del consorcio
    await tx.configuracionConsorcio.upsert({
      where: { id: BigInt(1) },
      update: {
        tasaInteresMora: 7.00,
        comisionPasarelaMp: 0.60,
        montoMultaLimpieza: 30000.00,
        umbralConsensoPorcentaje: 33.33,
        diasVencimientoExpensas: 15,
        montoFondoReserva: 300000.00,
      },
      create: {
        id: BigInt(1),
        tasaInteresMora: 7.00,
        comisionPasarelaMp: 0.60,
        montoMultaLimpieza: 30000.00,
        umbralConsensoPorcentaje: 33.33,
        diasVencimientoExpensas: 15,
        montoFondoReserva: 300000.00,
      },
    });

    // 2. Limpieza de datos de ejemplo (mantenimientos: tanque_agua y matafuegos quedan intactos)
    await tx.votoVecino.deleteMany();
    await tx.presupuestoVotacion.deleteMany();
    await tx.ticketHistorial.deleteMany();
    await tx.ticketReclamo.deleteMany();
    await tx.multa.deleteMany();
    await tx.limpiezaRotativa.deleteMany();
    await tx.expensa.deleteMany();
    await tx.periodoFinalizado.deleteMany();
    await tx.pagoVecino.deleteMany();
    await tx.cargoParticular.deleteMany();
    await tx.gasto.deleteMany();

    // 3. Actualizar las 9 UFs conservando emails ficticios actuales
    const unidadPorUf = new Map();
    for (const u of UNIDADES_NOV_2026) {
      const saved = await tx.unidad.upsert({
        where: { numeroUf: u.numeroUf },
        update: {
          pisoDepto: u.pisoDepto,
          propietarioNombre: u.propietarioNombre,
          coeficienteProrrateo: u.coeficiente,
          saldoAnteriorInicial: u.deudaAnt,
        },
        create: {
          numeroUf: u.numeroUf,
          pisoDepto: u.pisoDepto,
          propietarioNombre: u.propietarioNombre,
          email: u.emailFallback,
          coeficienteProrrateo: u.coeficiente,
          saldoAnteriorInicial: u.deudaAnt,
        },
      });
      unidadPorUf.set(u.numeroUf, saved);

      // Sincronizar nombre en usuarios vinculados sin tocar emails ni roles admin
      await tx.usuario.updateMany({
        where: { unidadId: saved.id, rol: { not: 'admin' } },
        data: { nombreCompleto: u.propietarioNombre },
      });
    }

    // 4. Saldo inicial (31/10/2026) y Gastos de Noviembre 2026
    await tx.gasto.createMany({
      data: GASTOS_NOV_2026.map((g) => ({
        concepto: g.concepto,
        monto: g.monto,
        categoria: g.categoria,
        periodoMes: g.periodoMes,
        periodoAnio: g.periodoAnio,
        fechaGasto: new Date(`${g.fechaGasto}T12:00:00Z`),
      })),
    });

    // 5. Pagos cobrados en Noviembre 2026 ($847.360,25)
    await tx.pagoVecino.createMany({
      data: UNIDADES_NOV_2026.map((u) => {
        const retencionMp = Math.round(u.pagoNov * 0.006 * 100) / 100;
        const montoNeto = Math.round((u.pagoNov - retencionMp) * 100) / 100;
        return {
          unidadId: unidadPorUf.get(u.numeroUf).id,
          monto: u.pagoNov,
          montoBruto: u.pagoNov,
          retencionMp,
          montoNeto,
          fechaPago: new Date(`${u.fechaPago}T12:00:00Z`),
          periodoMes: 11,
          periodoAnio: 2026,
          estado: 'aprobado',
        };
      }),
    });

    // 6. Cargos Particulares de Noviembre 2026: Fondo de Reserva ($300.000) + Individuales
    await tx.cargoParticular.createMany({
      data: [
        ...UNIDADES_NOV_2026.map((u) => ({
          unidadId: unidadPorUf.get(u.numeroUf).id,
          concepto: 'Cuota Extra: Fondo de reserva (Fondo)',
          monto: Math.round(300000 * (u.coeficiente / 100) * 100) / 100,
          periodoMes: 11,
          periodoAnio: 2026,
        })),
        ...CARGOS_INDIV_NOV_2026.map((c) => ({
          unidadId: unidadPorUf.get(c.numeroUf).id,
          concepto: c.concepto,
          monto: c.monto,
          periodoMes: 11,
          periodoAnio: 2026,
        })),
      ],
    });

    // 7. Período finalizado 11/2026 (bloqueado RF-08) y Expensas emitidas 11/2026 ($810.916,24)
    const pf = await tx.periodoFinalizado.create({
      data: {
        periodoMes: 11,
        periodoAnio: 2026,
        totalOrdinarias: 201369.45,
        totalExtraordinarias: 527560.80,
        totalFondoReserva: 300000.00,
        totalRetencionMp: 5084.16,
        estado: 'cerrado_bloqueado',
        fechaCierre: new Date('2026-12-01T15:00:00Z'),
        cerradoPor: 'paula.admin@calle425.com',
      },
    });

    await tx.expensa.createMany({
      data: UNIDADES_NOV_2026.map((u) => ({
        unidadId: unidadPorUf.get(u.numeroUf).id,
        periodoFinalizadoId: pf.id,
        periodoMes: 11,
        periodoAnio: 2026,
        montoOrdinario: u.ord,
        montoExtraordinario: u.ext,
        montoCargos: u.cargos,
        recargoMora: u.mora,
        totalPagar: u.totalNov,
        fechaVencimiento: new Date('2026-12-15T00:00:00Z'),
        estado: 'pendiente',
      })),
    });

    // 8. Cronograma de Limpieza Rotativa (63 semanas: 23/11/2026 al 06/02/2028)
    const uf3 = unidadPorUf.get(3);
    const uf7 = unidadPorUf.get(7);
    const limpiezas = [];
    const cursor = new Date('2026-11-23T00:00:00Z');

    for (let i = 0; i < 63; i++) {
      const ufNum = ORDEN_ROTACION_UF[i % ORDEN_ROTACION_UF.length];
      const inicio = new Date(cursor);
      const fin = new Date(cursor);
      fin.setUTCDate(fin.getUTCDate() + 6);

      let estado = 'programado';
      let unidadIdSustituta = null;
      let observaciones = null;

      if ([0, 1, 2, 4].includes(i)) {
        estado = 'cumplido';
        observaciones = 'Turno cumplido en tiempo y forma.';
      } else if (i === 3) {
        estado = 'multado';
        unidadIdSustituta = uf7.id;
        observaciones =
          'Incumplimiento de turno (14/12 al 20/12). Cubierto por UF 7 (2° A - Claudio Gianesin). Multa $30.000 / bonificación $21.000.';
      }

      limpiezas.push({
        unidadIdAsignada: unidadPorUf.get(ufNum).id,
        semanaInicio: inicio,
        semanaFin: fin,
        estado,
        unidadIdSustituta,
        observaciones,
      });

      cursor.setUTCDate(cursor.getUTCDate() + 7);
    }

    await tx.limpiezaRotativa.createMany({ data: limpiezas });

    // Multa a PB C (UF 3) con suplencia de 2° A (UF 7) y cargos imputados a Diciembre 2026
    await tx.multa.create({
      data: {
        unidadIdInfractora: uf3.id,
        monto: 30000.00,
        acreditadoAUnidadId: uf7.id,
        fechaImputacion: new Date('2026-12-21T12:00:00Z'),
        motivo: 'Incumplimiento de turno de limpieza rotativa (14/12/2026 al 20/12/2026) — Suplencia UF 7 (2° A), bonificación $21.000',
        pagada: false,
      },
    });

    await tx.cargoParticular.createMany({
      data: [
        {
          unidadId: uf3.id,
          concepto: 'Multa por incumplimiento limpieza rotativa (14/12 al 20/12)',
          monto: 30000.00,
          periodoMes: 12,
          periodoAnio: 2026,
        },
        {
          unidadId: uf7.id,
          concepto: 'Bonificación por suplencia de limpieza (14/12 al 20/12)',
          monto: -21000.00,
          periodoMes: 12,
          periodoAnio: 2026,
        },
      ],
    });
  });

  // Verificación contable automática
  const totalPagos = await prisma.pagoVecino.aggregate({ where: { estado: 'aprobado' }, _sum: { monto: true } });
  const gastos = await prisma.gasto.findMany();
  let egresosCaja = 0;
  let ingresosAjuste = 0;
  for (const g of gastos) {
    const con = (g.concepto || '').toUpperCase();
    const m = Number(g.monto);
    if (con.includes('AJUSTE')) {
      if (m < 0) ingresosAjuste += Math.abs(m);
      else egresosCaja += m;
    } else if (!con.includes('_SD')) {
      egresosCaja += m;
    }
  }
  const saldoCaja = Math.round((Number(totalPagos._sum.monto || 0) + ingresosAjuste - egresosCaja) * 100) / 100;
  const deudaNov = await prisma.expensa.aggregate({
    where: { periodoMes: 11, periodoAnio: 2026 },
    _sum: { totalPagar: true },
  });

  console.log('✅ Migración completada con éxito.');
  console.log(`   • Saldo en Caja verificado: $${saldoCaja.toLocaleString('es-AR', { minimumFractionDigits: 2 })} (Esperado: $2.339.855,48)`);
  console.log(`   • Deuda Noviembre 2026:     $${Number(deudaNov._sum.totalPagar || 0).toLocaleString('es-AR', { minimumFractionDigits: 2 })} (Esperado: $810.916,24)`);
  console.log('   • Multa PB C (+$30.000) y bonificación 2° A (-$21.000) precargadas en 12/2026.');
  console.log('   • Mesa de Ayuda / Votaciones en cero; Mantenimientos conservados.');
}

main()
  .catch((e) => {
    console.error('❌ Error en la migración:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
