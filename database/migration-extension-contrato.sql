-- Extensiones de contrato: se registran aparte para distinguirlas de una renovación normal.
-- Ejecútala UNA vez con un usuario administrador de MySQL (o usa database/actualizar-base.sql, que la incluye).
CREATE TABLE IF NOT EXISTS extensiones_contrato (
    id INT AUTO_INCREMENT PRIMARY KEY,
    contrato_id INT NOT NULL,
    meses INT NOT NULL,
    fecha_fin_anterior DATE NOT NULL,
    fecha_fin_nueva DATE NOT NULL,
    recepcion_id INT NULL,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    KEY idx_extensiones_contrato (contrato_id),
    CONSTRAINT fk_extension_contrato FOREIGN KEY (contrato_id) REFERENCES contratos(id) ON DELETE CASCADE
);
