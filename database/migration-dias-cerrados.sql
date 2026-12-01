-- Días cerrados (festivos o cierre temprano) y salones que se ocultan en lugar de borrarse.
-- Ejecútala UNA vez con un usuario administrador de MySQL (o usa database/actualizar-base.sql, que la incluye).
CREATE TABLE IF NOT EXISTS dias_cerrados (
    fecha DATE PRIMARY KEY,
    tipo ENUM('Cerrado', 'Cierre temprano') NOT NULL,
    hora_cierre TINYINT NULL,
    motivo VARCHAR(120) NOT NULL DEFAULT '',
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Un salón con historial de reservas no se puede borrar: se marca como inactivo y deja de aparecer.
ALTER TABLE salones
    ADD COLUMN activo BOOLEAN NOT NULL DEFAULT TRUE;
