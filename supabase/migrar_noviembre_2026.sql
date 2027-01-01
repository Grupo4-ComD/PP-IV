-- ==============================================================================
-- MIGRACIÓN DE DATOS REALES — CONSORCIO CALLE 425 (CORTE NOVIEMBRE 2026)
-- ==============================================================================
-- Reemplaza los datos de ejemplo por la Liquidación oficial de Noviembre 2026
-- y el Cronograma de Limpieza vigente al 01/01/2027, listo para cargar 12/2026.
--
-- Incluye:
--   1. Configuración real ($30.000 multa limpieza, $300.000 fondo de reserva).
--   2. Padrón de 9 UFs con propietarios reales (conservando emails ficticios actuales).
--   3. Limpieza en cero de Mesa de Ayuda / Votaciones (conservando mantenimientos).
--   4. Estado de Caja Noviembre 2026 exacto (Saldo inicial $1.788.425,48 -> Final $2.339.855,48).
--   5. Cobros reales ($847.360,25), Gastos ($201.369,45 ord / $227.560,80 ext),
--      Fondo de Reserva ($300.000) y Cargos/Bonificaciones (-$69.585,81).
--   6. Período 11/2026 cerrado_bloqueado (RF-08) y Expensas 11/2026 ($810.916,24).
--   7. Cronograma de limpieza con rotación real [1B, 2C, 2A, PBC, 1A, 1C, 2B, PBB, PBA]
--      hasta fin de enero 2028, turno 1C en curso, y multa PB C (+$30.000) con
--      suplencia 2A (-$21.000) ya imputados en 12/2026.
--
-- Uso: Ejecutar completo en Supabase SQL Editor (corre en una transacción atómica).
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 0. AJUSTES DEFENSIVOS DE CONSTRAINTS / TRIGGERS LEGACY
-- ------------------------------------------------------------------------------
-- Permitir montos negativos en gastos para asientos de "Ajuste de caja" (ingresos)
ALTER TABLE public.gastos DROP CONSTRAINT IF EXISTS gastos_monto_check;

-- Evitar que el trigger legacy sobrescriba total_pagar cuando ya viene calculado con deuda anterior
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

-- Actualizar valor por defecto en función SQL legacy de multa
CREATE OR REPLACE FUNCTION public.aplicar_multa_limpieza(
    p_unidad_infractora BIGINT,
    p_unidad_sustituta BIGINT,
    p_limpieza_id BIGINT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_multa_id BIGINT;
    v_monto_multa NUMERIC(12, 2);
BEGIN
    IF p_unidad_infractora = p_unidad_sustituta THEN
        RAISE EXCEPTION 'La unidad infractora y sustituta no pueden ser la misma UF.';
    END IF;

    SELECT COALESCE(monto_multa_limpieza, 30000.00) INTO v_monto_multa
    FROM public.configuracion_consorcio
    WHERE id = 1;
    v_monto_multa := COALESCE(v_monto_multa, 30000.00);

    INSERT INTO public.multas (
        unidad_id_infractora, monto, acreditado_a_unidad_id, fecha_imputacion, motivo, pagada
    )
    VALUES (
        p_unidad_infractora,
        v_monto_multa,
        p_unidad_sustituta,
        NOW(),
        'Multa por incumplimiento de guardia de limpieza — Acreditada a UF sustituta',
        FALSE
    )
    RETURNING id INTO v_multa_id;

    IF p_limpieza_id IS NOT NULL THEN
        UPDATE public.limpieza_rotativa
        SET estado = 'multado',
            unidad_id_sustituta = p_unidad_sustituta
        WHERE id = p_limpieza_id;
    END IF;

    RETURN jsonb_build_object(
        'success', TRUE,
        'multa_id', v_multa_id,
        'monto_multa', v_monto_multa,
        'unidad_infractora', p_unidad_infractora,
        'unidad_acreditada', p_unidad_sustituta
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ------------------------------------------------------------------------------
-- 1. CONFIGURACIÓN DEL CONSORCIO (ID = 1)
-- ------------------------------------------------------------------------------
INSERT INTO public.configuracion_consorcio (
    id, tasa_interes_mora, comision_pasarela_mp, monto_multa_limpieza,
    umbral_consenso_porcentaje, dias_vencimiento_expensas, monto_fondo_reserva, updated_at
)
VALUES (1, 7.00, 0.60, 30000.00, 33.33, 15, 300000.00, NOW())
ON CONFLICT (id) DO UPDATE SET
    tasa_interes_mora = 7.00,
    comision_pasarela_mp = 0.60,
    monto_multa_limpieza = 30000.00,
    umbral_consenso_porcentaje = 33.33,
    dias_vencimiento_expensas = 15,
    monto_fondo_reserva = 300000.00,
    updated_at = NOW();

-- ------------------------------------------------------------------------------
-- 2. LIMPIEZA DE DATOS DE EJEMPLO (SE CONSERVAN: unidades, usuarios, mantenimientos)
-- ------------------------------------------------------------------------------
-- Mesa de Ayuda y Votaciones en cero (según definición)
DELETE FROM public.votos_vecinos;
DELETE FROM public.presupuestos_votacion;
DELETE FROM public.tickets_historial;
DELETE FROM public.tickets_reclamos;

-- Limpieza rotativa y multas
DELETE FROM public.multas;
DELETE FROM public.limpieza_rotativa;

-- Contabilidad y expensas de ejemplo
DELETE FROM public.expensas;
DELETE FROM public.periodos_finalizados;
DELETE FROM public.pagos_vecinos;
DELETE FROM public.cargos_particulares;
DELETE FROM public.gastos;

-- ------------------------------------------------------------------------------
-- 3. ACTUALIZAR LAS 9 UNIDADES CON PROPIETARIOS REALES Y DEUDA ANTERIOR (OCT->NOV)
--    (Se conservan los emails ficticios ya existentes para no romper accesos)
-- ------------------------------------------------------------------------------
INSERT INTO public.unidades (
    numero_uf, piso_depto, propietario_nombre, email, coeficiente_prorrateo, saldo_anterior_inicial
)
VALUES
    (1, 'PB A', 'Maria Arce',         'paula.admin@calle425.com',    7.60,   62676.20),
    (2, 'PB B', 'Ana Accorint',       'mario.gonzalez@calle425.com', 7.60,   88267.24),
    (3, 'PB C', 'Hector Rodriguez',   'laura.martinez@calle425.com', 11.20, 204751.60),
    (4, '1° A', 'Yanina Candiota',    'carlos.rodriguez@calle425.com', 9.20, 149153.81),
    (5, '1° B', 'Daniel Duarte',      'lucia.fernandez@calle425.com', 9.20,  85550.78),
    (6, '1° C', 'Eduardo Casco',      'diego.lopez@calle425.com',    9.50,   88345.25),
    (7, '2° A', 'Claudio Gianesin',   'gsciulli@calle425.com',       15.70, 129202.15),
    (8, '2° B', 'Guillermo Sciulli',  'veronica.greco@calle425.com', 15.70,  34002.15),
    (9, '2° C', 'Paula Svampa',       'braian.perea@calle425.com',   14.30, 156982.85)
ON CONFLICT (numero_uf) DO UPDATE SET
    piso_depto = EXCLUDED.piso_depto,
    propietario_nombre = EXCLUDED.propietario_nombre,
    coeficiente_prorrateo = EXCLUDED.coeficiente_prorrateo,
    saldo_anterior_inicial = EXCLUDED.saldo_anterior_inicial,
    updated_at = NOW();

-- Sincronizar nombres en tabla usuarios manteniendo emails, roles y claves actuales
UPDATE public.usuarios usr
SET nombre_completo = u.propietario_nombre
FROM public.unidades u
WHERE usr.unidad_id = u.id
  AND usr.rol <> 'admin';

-- ------------------------------------------------------------------------------
-- 4. SALDO DE CAJA ANTERIOR (31/10/2026) Y GASTOS REALES DE NOVIEMBRE 2026
-- ------------------------------------------------------------------------------
-- 4.1 Saldo anterior acumulado al 31/10/2026: $1.788.425,48
INSERT INTO public.gastos (concepto, monto, categoria, periodo_mes, periodo_anio, fecha_gasto)
VALUES (
    'Ajuste de caja (2026-10): Saldo anterior acumulado al 31/10/2026 _sd',
    -1788425.48,
    'fondo_comun'::categoria_gasto_enum,
    10,
    2026,
    DATE '2026-10-31'
);

-- 4.2 Gastos reales de Noviembre 2026 (en orden oficial del Estado de Caja)
-- Nota: Los gastos terminados en "_sd" se prorratean en expensas pero NO restan de caja
INSERT INTO public.gastos (concepto, monto, categoria, periodo_mes, periodo_anio, fecha_gasto)
VALUES
    ('Limpieza 26-10 al 01-11 (Norma) - Dif. Aumento Nov _sd',  4200.00,  'ordinario'::categoria_gasto_enum,      11, 2026, DATE '2026-11-05'),
    ('Internet _sd',                                            12000.00, 'ordinario'::categoria_gasto_enum,      11, 2026, DATE '2026-11-06'),
    ('Limpieza 26-10 al 01-11 (Norma) _sd',                     16800.00, 'ordinario'::categoria_gasto_enum,      11, 2026, DATE '2026-11-07'),
    ('Aysa',                                                   145427.83, 'ordinario'::categoria_gasto_enum,      11, 2026, DATE '2026-11-10'),
    ('Edenor',                                                  11927.44, 'ordinario'::categoria_gasto_enum,      11, 2026, DATE '2026-11-12'),
    ('Seguro',                                                   5930.02, 'ordinario'::categoria_gasto_enum,      11, 2026, DATE '2026-11-15'),
    ('Mario arreglo caño cisterna',                            127560.80, 'extraordinario'::categoria_gasto_enum, 11, 2026, DATE '2026-11-18'),
    ('Impuestos MP',                                             5084.16, 'ordinario'::categoria_gasto_enum,      11, 2026, DATE '2026-11-25'),
    ('Colocación Membrana 2B-2/3 _sd',                         100000.00, 'extraordinario'::categoria_gasto_enum, 11, 2026, DATE '2026-11-28');

-- ------------------------------------------------------------------------------
-- 5. PAGOS COBRADOS EN NOVIEMBRE 2026 (TOTAL: $847.360,25)
-- ------------------------------------------------------------------------------
INSERT INTO public.pagos_vecinos (
    unidad_id, monto, monto_bruto, retencion_mp, monto_neto,
    fecha_pago, periodo_mes, periodo_anio, estado
)
SELECT
    u.id,
    v.monto,
    v.monto,
    ROUND(v.monto * 0.006, 2),
    ROUND(v.monto - ROUND(v.monto * 0.006, 2), 2),
    v.fecha_pago,
    11,
    2026,
    'aprobado'::estado_pago_enum
FROM public.unidades u
JOIN (VALUES
    (1,  62676.20::NUMERIC(12,2), DATE '2026-11-10'),
    (2,  25626.19::NUMERIC(12,2), DATE '2026-11-12'),
    (3, 204752.00::NUMERIC(12,2), DATE '2026-11-12'),
    (4,  60000.00::NUMERIC(12,2), DATE '2026-11-14'),
    (5,  85550.78::NUMERIC(12,2), DATE '2026-11-18'),
    (6,  88550.78::NUMERIC(12,2), DATE '2026-11-14'),
    (7, 129202.15::NUMERIC(12,2), DATE '2026-11-10'),
    (8,  34002.15::NUMERIC(12,2), DATE '2026-11-10'),
    (9, 157000.00::NUMERIC(12,2), DATE '2026-11-12')
) AS v(numero_uf, monto, fecha_pago) ON v.numero_uf = u.numero_uf;

-- ------------------------------------------------------------------------------
-- 6. CARGOS PARTICULARES DE NOVIEMBRE 2026 (FONDO RESERVA + CARGOS INDIVIDUALES)
-- ------------------------------------------------------------------------------
-- 6.1 Cuota Extra: Fondo de Reserva $300.000 prorrateado por coeficiente
INSERT INTO public.cargos_particulares (unidad_id, concepto, monto, periodo_mes, periodo_anio)
SELECT
    u.id,
    'Cuota Extra: Fondo de reserva (Fondo)',
    ROUND(300000.00 * (u.coeficiente_prorrateo / 100.0), 2),
    11,
    2026
FROM public.unidades u;

-- 6.2 Cargos y bonificaciones individuales de Noviembre 2026 (Total: -$69.585,81)
INSERT INTO public.cargos_particulares (unidad_id, concepto, monto, periodo_mes, periodo_anio)
SELECT u.id, v.concepto, v.monto, 11, 2026
FROM public.unidades u
JOIN (VALUES
    (2, 'Interés por mora 7% sobre saldo impago',                              4384.87::NUMERIC(12,2)),
    (4, 'Interés por mora 7% sobre saldo impago',                              6240.77::NUMERIC(12,2)),
    (5, 'Interés por mora 7% por pago fuera de término',                       5988.55::NUMERIC(12,2)),
    (6, 'Multa por incumplimiento de limpieza rotativa',                      30000.00::NUMERIC(12,2)),
    (7, 'Reintegro Dif. Aumento Limpieza Norma',                              -4200.00::NUMERIC(12,2)),
    (8, 'Reintegro Internet (-$12.000) y Colocación Membrana 2B-2/3 (-$100.000)', -112000.00::NUMERIC(12,2))
) AS v(numero_uf, concepto, monto) ON v.numero_uf = u.numero_uf;

-- ------------------------------------------------------------------------------
-- 7. PERÍODO FINALIZADO 11/2026 (BLOQUEADO RF-08) Y EXPENSAS EMITIDAS 11/2026
-- ------------------------------------------------------------------------------
WITH pf AS (
    INSERT INTO public.periodos_finalizados (
        periodo_mes, periodo_anio, total_ordinarias, total_extraordinarias,
        total_fondo_reserva, total_retencion_mp, estado, fecha_cierre, cerrado_por
    )
    VALUES (
        11, 2026, 201369.45, 527560.80, 300000.00, 5084.16,
        'cerrado_bloqueado'::estado_periodo_enum,
        TIMESTAMPTZ '2026-12-01 12:00:00-03',
        'paula.admin@calle425.com'
    )
    RETURNING id
)
INSERT INTO public.expensas (
    unidad_id, periodo_finalizado_id, periodo_mes, periodo_anio,
    monto_ordinario, monto_extraordinario, monto_cargos, recargo_mora,
    total_pagar, fecha_vencimiento, estado
)
SELECT
    u.id,
    pf.id,
    11,
    2026,
    v.ord,
    v.ext,
    v.cargos,
    v.mora,
    v.total,
    DATE '2026-12-15',
    'pendiente'::estado_expensa_enum
FROM public.unidades u
CROSS JOIN pf
JOIN (VALUES
    (1, 15304.08::NUMERIC(12,2), 40094.62::NUMERIC(12,2),      0.00::NUMERIC(12,2),    0.00::NUMERIC(12,2),  55398.70::NUMERIC(12,2)),
    (2, 15304.08::NUMERIC(12,2), 40094.62::NUMERIC(12,2),      0.00::NUMERIC(12,2), 4384.87::NUMERIC(12,2), 122424.62::NUMERIC(12,2)),
    (3, 22553.38::NUMERIC(12,2), 59086.81::NUMERIC(12,2),      0.00::NUMERIC(12,2),    0.00::NUMERIC(12,2),  81639.79::NUMERIC(12,2)),
    (4, 18525.99::NUMERIC(12,2), 48535.59::NUMERIC(12,2),      0.00::NUMERIC(12,2), 6240.77::NUMERIC(12,2), 162456.17::NUMERIC(12,2)),
    (5, 18525.99::NUMERIC(12,2), 48535.59::NUMERIC(12,2),      0.00::NUMERIC(12,2), 5988.55::NUMERIC(12,2),  73050.14::NUMERIC(12,2)),
    (6, 19130.10::NUMERIC(12,2), 50118.28::NUMERIC(12,2),  30000.00::NUMERIC(12,2),    0.00::NUMERIC(12,2),  99042.84::NUMERIC(12,2)),
    (7, 31615.00::NUMERIC(12,2), 82827.05::NUMERIC(12,2),  -4200.00::NUMERIC(12,2),    0.00::NUMERIC(12,2), 110242.05::NUMERIC(12,2)),
    (8, 31615.00::NUMERIC(12,2), 82827.05::NUMERIC(12,2), -112000.00::NUMERIC(12,2),   0.00::NUMERIC(12,2),   2442.05::NUMERIC(12,2)),
    (9, 28795.83::NUMERIC(12,2), 75441.19::NUMERIC(12,2),      0.00::NUMERIC(12,2),    0.00::NUMERIC(12,2), 104219.88::NUMERIC(12,2))
) AS v(numero_uf, ord, ext, cargos, mora, total) ON v.numero_uf = u.numero_uf;

-- ------------------------------------------------------------------------------
-- 8. CRONOGRAMA DE LIMPIEZA ROTATIVA (ROTACIÓN REAL) + MULTA PB C / SUPLENCIA 2A
-- ------------------------------------------------------------------------------
-- Secuencia oficial (9 semanas): 1B(5), 2C(9), 2A(7), PBC(3), 1A(4), 1C(6), 2B(8), PBB(2), PBA(1)
-- Cubre desde 23/11/2026 hasta 06/02/2028 (63 semanas = 7 ciclos completos).
DO $$
DECLARE
    v_rotacion INT[] := ARRAY[5, 9, 7, 3, 4, 6, 8, 2, 1];
    v_fecha_inicio DATE := DATE '2026-11-23';
    v_fecha_fin DATE;
    v_uf INT;
    v_unidad_id BIGINT;
    v_uf7_id BIGINT;
    v_uf3_id BIGINT;
    v_estado estado_limpieza_enum;
    v_sustituta BIGINT;
    v_obs TEXT;
    i INT;
BEGIN
    SELECT id INTO v_uf3_id FROM public.unidades WHERE numero_uf = 3;
    SELECT id INTO v_uf7_id FROM public.unidades WHERE numero_uf = 7;

    FOR i IN 0..62 LOOP
        v_uf := v_rotacion[(i % 9) + 1];
        SELECT id INTO v_unidad_id FROM public.unidades WHERE numero_uf = v_uf;

        v_fecha_fin := v_fecha_inicio + 6;
        v_sustituta := NULL;
        v_obs := NULL;

        IF i IN (0, 1, 2, 4) THEN
            -- 23/11 (1B), 30/11 (2C), 07/12 (2A), 21/12 (1A): cumplidos
            v_estado := 'cumplido'::estado_limpieza_enum;
            v_obs := 'Turno cumplido en tiempo y forma.';
        ELSIF i = 3 THEN
            -- 14/12 al 20/12 (PB C): incumplido/multado, cubierto por 2A (UF 7)
            v_estado := 'multado'::estado_limpieza_enum;
            v_sustituta := v_uf7_id;
            v_obs := 'Incumplimiento de turno (14/12 al 20/12). Cubierto por UF 7 (2° A - Claudio Gianesin). Multa $30.000 / bonificación $21.000.';
        ELSE
            -- 28/12 al 03/01 (1C - queda En Curso el 01/01/2027) y todas las semanas futuras
            v_estado := 'programado'::estado_limpieza_enum;
        END IF;

        INSERT INTO public.limpieza_rotativa (
            unidad_id_asignada, semana_inicio, semana_fin, estado, unidad_id_sustituta, observaciones
        )
        VALUES (
            v_unidad_id, v_fecha_inicio, v_fecha_fin, v_estado, v_sustituta, v_obs
        );

        v_fecha_inicio := v_fecha_inicio + 7;
    END LOOP;

    -- Multa en tabla multas: PB C (UF 3) $30.000, suplencia 2A (UF 7)
    INSERT INTO public.multas (
        unidad_id_infractora, monto, acreditado_a_unidad_id, fecha_imputacion, motivo, pagada
    )
    VALUES (
        v_uf3_id,
        30000.00,
        v_uf7_id,
        TIMESTAMPTZ '2026-12-21 09:00:00-03',
        'Incumplimiento de turno de limpieza rotativa (14/12/2026 al 20/12/2026) — Suplencia UF 7 (2° A), bonificación $21.000',
        FALSE
    );

    -- Cargos particulares imputados a DICIEMBRE 2026 (12/2026)
    -- 1) Multa +$30.000 a PB C (UF 3)
    INSERT INTO public.cargos_particulares (unidad_id, concepto, monto, periodo_mes, periodo_anio)
    VALUES (
        v_uf3_id,
        'Multa por incumplimiento limpieza rotativa (14/12 al 20/12)',
        30000.00,
        12,
        2026
    );

    -- 2) Bonificación -$21.000 a 2° A (UF 7) por cubrir la limpieza (menor a la multa)
    INSERT INTO public.cargos_particulares (unidad_id, concepto, monto, periodo_mes, periodo_anio)
    VALUES (
        v_uf7_id,
        'Bonificación por suplencia de limpieza (14/12 al 20/12)',
        -21000.00,
        12,
        2026
    );
END $$;

COMMIT;

-- ==============================================================================
-- CONSULTA DE VERIFICACIÓN POST-MIGRACIÓN
-- ==============================================================================
SELECT
    (SELECT COUNT(*) FROM public.unidades) AS total_unidades,
    (SELECT SUM(monto) FROM public.pagos_vecinos WHERE periodo_mes = 11 AND periodo_anio = 2026) AS pagos_nov,
    (SELECT SUM(total_pagar) FROM public.expensas WHERE periodo_mes = 11 AND periodo_anio = 2026) AS deuda_nov_total,
    (
        (SELECT COALESCE(SUM(monto), 0) FROM public.pagos_vecinos WHERE estado = 'aprobado')
        - (
            SELECT COALESCE(SUM(
                CASE
                    WHEN POSITION('AJUSTE' IN UPPER(concepto)) > 0 THEN monto
                    WHEN POSITION('_SD' IN UPPER(concepto)) = 0 THEN monto
                    ELSE 0
                END
            ), 0)
            FROM public.gastos
        )
    ) AS saldo_caja_verificado,
    (SELECT COUNT(*) FROM public.tickets_reclamos) AS tickets_mesa_ayuda,
    (SELECT COUNT(*) FROM public.mantenimientos) AS mantenimientos_conservados,
    (SELECT COUNT(*) FROM public.limpieza_rotativa) AS turnos_limpieza,
    (SELECT COUNT(*) FROM public.cargos_particulares WHERE periodo_mes = 12 AND periodo_anio = 2026) AS cargos_precargados_dic;
