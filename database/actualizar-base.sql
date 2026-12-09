-- ============================================================================
-- ACTUALIZAR LA BASE DE DATOS A LA ÚLTIMA VERSIÓN
-- Aplica todas las migraciones que falten (Rosetta, asignación por hora, tipo de
-- clase, días cerrados, salones inactivos, perfil monitor, estado "No asistió" y extensiones de contrato). Se puede ejecutar las veces que sea:
-- lo que ya existe no se toca ni se duplica.
--
-- Cómo usarlo en MySQL Workbench (con root):
--   1. Cambia "escuela_ingles" en la línea USE si tu base se llama distinto.
--   2. File > Open SQL Script, elige este archivo y ejecútalo completo con el rayo.
--   3. Al final aparece "Base de datos actualizada".
-- ============================================================================
USE escuela_ingles;

-- Tablas de asignación diaria (si no existen se crean ya con la versión final)
CREATE TABLE IF NOT EXISTS asignaciones_diarias_salon (
    id INT AUTO_INCREMENT PRIMARY KEY,
    fecha DATE NOT NULL,
    salon_id INT NOT NULL,
    profesor_manana VARCHAR(100) NOT NULL DEFAULT '',
    profesor_tarde VARCHAR(100) NOT NULL DEFAULT '',
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_asignacion_diaria_salon (fecha, salon_id),
    CONSTRAINT fk_asignacion_diaria_salon FOREIGN KEY (salon_id) REFERENCES salones(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bloques_diarios_salon (
    id INT AUTO_INCREMENT PRIMARY KEY,
    fecha DATE NOT NULL,
    salon_id INT NOT NULL,
    leccion_id INT NULL,
    hora_inicio TIME NOT NULL,
    hora_fin TIME NOT NULL,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    KEY idx_bloques_diarios_fecha_salon_hora (fecha, salon_id, hora_inicio),
    CONSTRAINT fk_bloque_diario_salon FOREIGN KEY (salon_id) REFERENCES salones(id) ON DELETE CASCADE,
    CONSTRAINT fk_bloque_diario_leccion FOREIGN KEY (leccion_id) REFERENCES lecciones(id)
);

CREATE TABLE IF NOT EXISTS alumnos_bloque_diario (
    id INT AUTO_INCREMENT PRIMARY KEY,
    bloque_id INT NOT NULL,
    estudiante_id INT NOT NULL,
    UNIQUE KEY uq_alumno_bloque_diario (bloque_id, estudiante_id),
    KEY idx_alumnos_bloque_diario_estudiante (estudiante_id),
    CONSTRAINT fk_alumno_bloque_diario_bloque FOREIGN KEY (bloque_id) REFERENCES bloques_diarios_salon(id) ON DELETE CASCADE,
    CONSTRAINT fk_alumno_bloque_diario_estudiante FOREIGN KEY (estudiante_id) REFERENCES estudiantes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS dias_cerrados (
    fecha DATE PRIMARY KEY,
    tipo ENUM('Cerrado', 'Cierre temprano') NOT NULL,
    hora_cierre TINYINT NULL,
    motivo VARCHAR(120) NOT NULL DEFAULT '',
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Historial de extensiones de contrato (para diferenciarlas de una renovación normal)
CREATE TABLE IF NOT EXISTS extensiones_contrato (
    id INT AUTO_INCREMENT PRIMARY KEY,
    contrato_id INT NOT NULL,
    meses INT NOT NULL,
    fecha_fin_anterior DATE NOT NULL,
    fecha_fin_nueva DATE NOT NULL,
    recepcion_id INT NULL,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    KEY idx_extensiones_contrato (contrato_id),
    CONSTRAINT fk_extension_contrato FOREIGN KEY (contrato_id)
        REFERENCES contratos(id) ON DELETE CASCADE
);

DROP PROCEDURE IF EXISTS pro_english_actualizar;
DELIMITER $$
CREATE PROCEDURE pro_english_actualizar()
BEGIN
    -- Rosetta: plan por estudiante (solo la primera vez se marcan como ilimitados los de matrícula < 8882)
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'estudiantes' AND column_name = 'rosetta_plan') THEN
        ALTER TABLE estudiantes
            ADD COLUMN rosetta_plan ENUM('ilimitado', 'paquete', 'ninguno') NOT NULL DEFAULT 'ninguno',
            ADD COLUMN rosetta_horas_total INT NOT NULL DEFAULT 24;
        UPDATE estudiantes SET rosetta_plan = 'ilimitado'
        WHERE matricula REGEXP '^[0-9]+$' AND CAST(matricula AS UNSIGNED) < 8882;
    END IF;

    -- Salón de Rosetta
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'salones' AND column_name = 'es_rosetta') THEN
        ALTER TABLE salones ADD COLUMN es_rosetta BOOLEAN NOT NULL DEFAULT FALSE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM salones WHERE es_rosetta = TRUE) THEN
        INSERT INTO salones (nombre_salon, profesor_manana, profesor_tarde, capacidad_maxima, es_rosetta)
        VALUES ('Rosetta', 'Rosetta', 'Rosetta', 10, TRUE);
    END IF;

    -- Salones que se ocultan en lugar de borrarse
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'salones' AND column_name = 'activo') THEN
        ALTER TABLE salones ADD COLUMN activo BOOLEAN NOT NULL DEFAULT TRUE;
    END IF;

    -- Tipo de reserva (Clase / Rosetta); la lección ya no es obligatoria
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'reservas' AND column_name = 'tipo') THEN
        ALTER TABLE reservas ADD COLUMN tipo ENUM('Clase', 'Rosetta') NOT NULL DEFAULT 'Clase';
    END IF;
    ALTER TABLE reservas MODIFY leccion_id INT NULL;

    -- Asignación por hora: lección opcional y tipo de clase (Lesson / Chat / Club)
    ALTER TABLE bloques_diarios_salon MODIFY leccion_id INT NULL;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'bloques_diarios_salon' AND column_name = 'tipo_clase') THEN
        ALTER TABLE bloques_diarios_salon
            ADD COLUMN tipo_clase ENUM('Lesson', 'Chat', 'Club') NULL,
            ADD COLUMN numero_leccion INT NULL;
    END IF;

    -- Perfil monitor (solo lectura) para cuentas de recepción
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'recepcion' AND column_name = 'rol') THEN
        ALTER TABLE recepcion ADD COLUMN rol ENUM('recepcion', 'monitor') NOT NULL DEFAULT 'recepcion';
    END IF;

    -- Estado de reserva "No asistió"
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'reservas' AND column_name = 'estado' AND column_type LIKE '%No asistio%') THEN
        ALTER TABLE reservas MODIFY estado ENUM('Confirmada', 'Cancelada', 'Completada', 'No asistio') DEFAULT 'Confirmada';
    END IF;
END$$
DELIMITER ;

CALL pro_english_actualizar();
DROP PROCEDURE IF EXISTS pro_english_actualizar;

SELECT 'Base de datos actualizada' AS resultado;
