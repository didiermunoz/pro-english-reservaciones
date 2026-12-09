-- Perfil "monitor" (solo lectura en recepción) y estado de reserva "No asistió".
-- Ejecútala UNA vez con un usuario administrador de MySQL (o usa database/actualizar-base.sql, que la incluye).
ALTER TABLE recepcion
    ADD COLUMN rol ENUM('recepcion', 'monitor') NOT NULL DEFAULT 'recepcion';

ALTER TABLE reservas
    MODIFY estado ENUM('Confirmada', 'Cancelada', 'Completada', 'No asistio') DEFAULT 'Confirmada';
