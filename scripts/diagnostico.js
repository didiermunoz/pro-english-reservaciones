// Diagnóstico de la instalación local: .env, conexión a MySQL, migraciones, API y (opcional) un alumno.
// Uso:  npm run diagnostico            o   npm run diagnostico -- 8982
// No muestra contraseñas ni datos sensibles.
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import mysql from 'mysql2/promise'

const envPath = fileURLToPath(new URL('../.env', import.meta.url))
const ok = (text) => console.log(`  ✅ ${text}`)
const warn = (text) => console.log(`  ⚠️  ${text}`)
const fail = (text) => console.log(`  ❌ ${text}`)
const hint = (text) => console.log(`     → ${text}`)
let problems = 0
const bad = (text, ...hints) => { problems += 1; fail(text); hints.forEach(hint) }

console.log('\n1) Archivo .env')
if (!existsSync(envPath)) {
  bad('No existe el archivo .env en la carpeta del proyecto.', 'Cópialo de .env.example y llena DB_NAME, DB_USER, DB_PASSWORD y JWT_SECRET.')
} else {
  dotenv.config({ path: envPath, quiet: true })
  ok('Existe el archivo .env')
}
const config = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME || 'flex_english_db',
  user: process.env.DB_USER || 'root',
}
console.log(`     DB_HOST=${config.host}  DB_PORT=${config.port}  DB_NAME=${config.database}  DB_USER=${config.user}  DB_PASSWORD=${process.env.DB_PASSWORD ? '(definida)' : '(vacía)'}`)
if (!process.env.DB_NAME) warn('DB_NAME no está definido: se usa "flex_english_db". ¿Es el nombre de tu base?')
if (!process.env.DB_PASSWORD) warn('DB_PASSWORD está vacía.')
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) warn('JWT_SECRET falta o tiene menos de 32 caracteres (en desarrollo se usa una temporal y las sesiones se cierran al reiniciar).')

console.log('\n2) Conexión a MySQL')
let connection
try {
  connection = await mysql.createConnection({ ...config, password: process.env.DB_PASSWORD || '' })
  ok(`Conectado a la base "${config.database}" como "${config.user}"`)
} catch (error) {
  const reasons = {
    ECONNREFUSED: ['MySQL no está encendido o no escucha en ese puerto.', 'Abre "Servicios" de Windows y arranca "MySQL80", o revisa DB_PORT.'],
    ER_ACCESS_DENIED_ERROR: [`El usuario "${config.user}" o su contraseña no coinciden con MySQL.`, 'Revisa DB_USER y DB_PASSWORD en .env. Si cambiaste a pro_english_app, crea el usuario en Workbench con esa misma contraseña (database/app-user.sql).'],
    ER_BAD_DB_ERROR: [`La base "${config.database}" no existe en este MySQL.`, 'En Workbench ejecuta SHOW DATABASES; y pon el nombre correcto en DB_NAME.'],
    ER_DBACCESS_DENIED_ERROR: [`El usuario "${config.user}" no tiene permiso sobre "${config.database}", o esa base no existe.`, `En Workbench ejecuta SHOW DATABASES; para ver el nombre correcto (ponlo en DB_NAME). Si el nombre es correcto: GRANT SELECT, INSERT, UPDATE, DELETE ON ${config.database}.* TO '${config.user}'@'localhost';`],
    ENOTFOUND: [`No se encuentra el servidor "${config.host}".`, 'Revisa DB_HOST en .env (normalmente localhost).'],
  }
  const [message, fix] = reasons[error.code] || [`${error.code || 'Error'}: ${error.message}`, 'Copia este mensaje para revisarlo.']
  bad(`No se pudo conectar. ${message}`, fix)
}

if (connection) {
  console.log('\n3) Estructura de la base (migraciones)')
  const required = [
    ['estudiantes', 'rosetta_plan'], ['salones', 'es_rosetta'], ['salones', 'activo'], ['reservas', 'tipo'],
    ['bloques_diarios_salon', 'tipo_clase'], ['alumnos_bloque_diario', 'bloque_id'], ['dias_cerrados', 'fecha'],
  ]
  const [columns] = await connection.query('SELECT table_name AS t, column_name AS c FROM information_schema.columns WHERE table_schema = DATABASE()')
  const existing = new Set(columns.map((row) => `${row.t}.${row.c}`))
  const missing = required.map(([t, c]) => `${t}.${c}`).filter((key) => !existing.has(key))
  if (missing.length) bad(`Faltan migraciones: ${missing.join(', ')}`, 'Ejecuta database/actualizar-base.sql en MySQL Workbench (con root) y reinicia la API.')
  else ok('La base tiene todas las migraciones')

  if (existing.has('estudiantes.matricula')) {
    const [[counts]] = await connection.query(`SELECT
      (SELECT COUNT(*) FROM estudiantes) AS alumnos,
      (SELECT COUNT(*) FROM recepcion) AS recepcion,
      (SELECT COUNT(*) FROM contratos WHERE activo = TRUE) AS contratos`)
    const line = `${counts.alumnos} alumnos, ${counts.contratos} contratos activos, ${counts.recepcion} cuentas de recepción`
    if (Number(counts.alumnos) < 10) warn(`${line}. ¿Es la base donde cargaron los alumnos? Revisa DB_NAME.`)
    else ok(line)
    if (!Number(counts.recepcion)) warn('No hay cuentas de recepción. Crea una con "npm run bootstrap:reception" (ver README).')
  }

  const matricula = process.argv[2]
  if (matricula && existing.has('estudiantes.matricula')) {
    console.log(`\n4) Alumno ${matricula}`)
    const [rows] = await connection.query(
      `SELECT e.nombre_completo AS name, e.debe_cambiar_password AS mustChange,
        c.activo AS active, DATE_FORMAT(c.fecha_fin, '%Y-%m-%d') AS endDate, c.fecha_fin < CURDATE() AS expired
       FROM estudiantes e LEFT JOIN contratos c ON c.estudiante_id = e.id AND c.activo = TRUE
       WHERE e.matricula = ? ORDER BY c.id DESC LIMIT 1`,
      [matricula.trim()],
    )
    if (!rows[0]) {
      bad(`La matrícula ${matricula} NO existe en la base "${config.database}".`, 'Probablemente tu .env apunta a otra base distinta a la de tu compañero, o aquí no se importaron los alumnos.')
    } else {
      ok(`Existe: ${rows[0].name}`)
      if (rows[0].mustChange) ok('Sigue con su contraseña temporal (la de la lista de recepción).')
      else warn('Ya cambió su contraseña temporal: la de la lista ya NO funciona. Recepción puede usar "Restablecer contraseña".')
      if (!rows[0].endDate) warn('No tiene contrato activo (no podrá reservar).')
      else if (Number(rows[0].expired)) warn(`Su contrato venció el ${rows[0].endDate} (entra, pero no puede reservar).`)
      else ok(`Contrato activo hasta ${rows[0].endDate}`)
    }
  }
  await connection.end()
}

console.log('\n5) API')
const apiPort = Number(process.env.PORT || 3000)
try {
  const response = await fetch(`http://localhost:${apiPort}/api/health`, { signal: AbortSignal.timeout(4000) })
  const body = await response.json().catch(() => ({}))
  if (response.ok) ok(`La API responde en el puerto ${apiPort}`)
  else bad(`La API responde con error: ${body.message || response.status}`, 'Revisa la terminal donde corre "npm run dev:api".')
} catch {
  warn(`La API no responde en http://localhost:${apiPort}. Arráncala en otra terminal con "npm run dev:api" (en la carpeta del proyecto).`)
}

console.log(problems ? `\n${problems === 1 ? 'Se encontró 1 problema' : `Se encontraron ${problems} problemas`}. Corrige lo marcado con ❌ y vuelve a ejecutar el diagnóstico.\n` : '\nTodo en orden.\n')
process.exitCode = problems ? 1 : 0
