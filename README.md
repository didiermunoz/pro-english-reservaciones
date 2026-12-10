# Pro English Academy

Aplicación de agenda con frontend React/Vite, API REST Express y persistencia MySQL. Los roles se distinguen por origen de credenciales: estudiantes en `estudiantes` y recepción en `recepcion`.

## Requisitos

- Node.js 20.19+ o 22.12+
- MySQL con el esquema existente de `database/schema.sql`
- Una cuenta de recepción y cuentas de estudiante creadas en la base
- Contratos activos y salones configurados para permitir reservaciones

No hay cuentas ni reservas de prueba incluidas en el frontend. Los hashes bcrypt existentes (incluido costo 12) se validan en el servidor.

## Configuración

Crea `.env` a partir de `.env.example` y configura `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` y una clave aleatoria extensa en `JWT_SECRET`. `CLIENT_ORIGIN` debe coincidir con el origen de Vite y `VITE_API_URL` con la dirección de la API. Nunca publiques `.env`.
La API carga este archivo desde la raíz del proyecto aunque se inicie desde otro directorio.

Si la base ya contiene estas tablas, no vuelvas a ejecutar el DDL completo. El servidor espera `estudiantes`, `recepcion`, `contratos`, `reservas`, `lecciones` y `salones`, con las columnas definidas en `database/schema.sql`.

Instala dependencias y abre dos terminales. Para la demo usa `npm run dev:api:demo`; para desarrollo normal sin autoconfiguración usa `npm run dev:api`:

```sh
npm install
npm run dev:api:demo
npm run dev
```

La API usa `http://localhost:3000` por defecto; la app estará en la URL que Vite muestre (normalmente `http://localhost:5173`). Si el puerto 3000 está ocupado, establece `PORT` para la API y actualiza `VITE_API_URL` en `.env`.
En producción, si la API está detrás de un proxy, configura `TRUST_PROXY=1` en `.env`.

Comprueba `GET /api/health` para verificar que MySQL está conectado. `npm run build` valida el frontend y `npm run lint` ejecuta Oxlint.

Para habilitar las asignaciones diarias de salones, aplica una vez `npm run db:migrate:daily-rooms` después de configurar `.env`. El módulo queda disponible en `/recepcion/asignacion-diaria` y la vista para monitor en `/recepcion/pantalla-tv`.

## Aplicación web progresiva (PWA)

Vite genera el manifiesto y registra el service worker para producción. Los íconos de instalación están en `public/pwa-192x192.png` y `public/pwa-512x512.png`; Safari/iOS usa `public/apple-touch-icon.png`.

Para preparar datos de muestra para una revisión, ejecuta `npm run db:seed:demo` en un entorno que no sea producción. El comando conserva las reservas existentes, agrega reservas hasta alcanzar cantidades variadas según las horas semanales de cada estudiante registrado, crea los salones numerados del 1 al 8 si faltan y distribuye los bloques de hoy en salones distintos para la pantalla TV y el editor. Requiere que ya se hayan creado los estudiantes y que la migración diaria esté aplicada; no crea credenciales de prueba.

Si `recepcion` está vacía, configura `BOOTSTRAP_RECEPTION_USERNAME`, `BOOTSTRAP_RECEPTION_NAME` y una contraseña privada de al menos 12 caracteres en `.env`, ejecuta `npm run bootstrap:reception` una sola vez y retira la contraseña del archivo. El comando se niega a crear cuentas si ya existe una. No se incluye un usuario de demostración ni una contraseña predecible.

El comando `npm run dev:api:demo` activa `DEMO_AUTO_SETUP=true`. Después de un login válido de estudiante, la API crea en MySQL un contrato activo de 6 horas semanales (modalidad presencial, vigencia de un año) solo si ese alumno no tiene uno, además de crear un salón solo si no hay ninguno. El modo normal está deshabilitado por defecto y la preparación nunca se ejecuta con `NODE_ENV=production`. Puedes cambiar las horas con `DEMO_CONTRACT_WEEKLY_HOURS`.
Sin el modo demo, inicia sesión en Recepción y registra al menos un salón para habilitar reservaciones. Con el modo demo, el salón se crea automáticamente en MySQL solo cuando las tablas están vacías. Los estudiantes y contratos existentes se consultan directamente de la base de datos.

## Autenticación y permisos

El login solicita tipo de cuenta, identificador y contraseña. El servidor compara bcrypt y emite JWT con rol. Una contraseña temporal obliga a completar `/actualizar-password`; las rutas de estudiante y recepción están protegidas por rol. Para crear estudiantes desde Recepción, el sistema genera una contraseña temporal y solo la presenta una vez.

## Actualizar la base de datos
`database/actualizar-base.sql` aplica todas las migraciones que falten (Rosetta, asignación por hora, tipo de clase, días cerrados y salones ocultos). Se puede ejecutar las veces que sea en MySQL Workbench con root: lo que ya existe no se toca. Al iniciar, la API avisa en la terminal (y `GET /api/health` responde 503 con la lista) si a la base le falta algo.
## Cuenta monitor (solo consulta)

Una cuenta de la tabla `recepcion` con `rol = 'monitor'` entra por el login de recepción y puede navegar por todo (estudiantes, reservas, salones, días cerrados, asignación y pantalla TV), pero no puede modificar nada: la interfaz oculta los formularios y botones, y la API responde 403 a cualquier cambio. Para crear una, ejecuta en Workbench (con el hash bcrypt de la contraseña):

```sql
INSERT INTO recepcion (nombre, usuario, password, rol) VALUES ('Monitor', 'monitor', '<hash bcrypt>', 'monitor');
```

## Estado «No asistió»

En Reservas, cada reserva puede marcarse como *Pendiente*, *Asistió*, *No asistió* o *Cancelada*. «No asistió» cuenta como hora usada (no se le devuelve al alumno) y aparece en su historial.

## Extensión de contrato

En Recepción > Estudiantes > Editar, la sección «Extender contrato» suma meses a la fecha de vencimiento y lo registra en la tabla `extensiones_contrato`, para distinguir una extensión de una renovación normal (cambiar la fecha a mano). La lista de estudiantes muestra «Extendido +N m» y el alumno ve la extensión en su resumen de contrato. Requiere ejecutar `database/actualizar-base.sql`.

## Días cerrados
En **Recepción → Días cerrados** se marca un día como *Cerrado todo el día* (festivo) o *Cierra más temprano* (con la hora a la que terminan las clases). Ese día los alumnos no pueden reservar (o solo hasta esa hora), la asignación de salones solo ofrece las horas abiertas y la pantalla TV avisa que la academia está cerrada. Si ya había reservas en ese horario, recepción debe confirmar y se cancelan.
Al eliminar un salón que tiene historial de reservas, el salón se oculta (deja de aparecer y de recibir alumnos) y el historial se conserva.
## Rosetta
Rosetta es una clase especial que el alumno reserva por su cuenta desde la agenda (botón **Clase / Rosetta**). Aplica una vez `database/migration-rosetta.sql` con un usuario administrador de MySQL.
- **Ilimitado** (matrícula menor a 8882): Rosetta sin límite propio; cada hora se descuenta de sus horas semanales.
- **Paquete** (estudiantes nuevos que aceptan Rosetta al registrarse): 24 horas en total, aparte de sus horas de clase. Recepción puede ajustar el total al editar al estudiante.
- **Sin Rosetta**: no ve el botón.
- El cupo por hora es el *Aforo máximo* del salón marcado como **Salón de Rosetta** en Recepción > Salones. Ese salón no aparece en la asignación diaria ni en la pantalla TV.

## Asignación de salones por hora y pantalla TV
Aplica una vez, en orden, `database/migration-asignacion-por-hora.sql` y `database/migration-tipo-de-clase.sql` con un usuario administrador.
- **Recepción → Asignación Diaria de Salones** (`/recepcion/asignacion-diaria`): elige fecha y hora (por defecto, la siguiente: a las 12:50 muestra la clase de la 1). Arriba aparecen las matrículas con clase a esa hora que aún no tienen salón; selecciónalas y pulsa «Colocar aquí», o arrástralas al salón. Cada salón tiene su maestro del turno y la clase: **Lesson** (con su número, que se escribe a mano), **Chat** o **Club**. Guardar solo afecta esa hora. La tabla `lecciones` ya no se usa (se conserva por el historial).
- **Pantalla TV** (`/recepcion/pantalla-tv`): muestra una hora a la vez con salón, maestro y matrículas. En modo automático muestra la hora actual y desde el minuto 40 cambia a la siguiente clase. Los alumnos con Rosetta aparecen en la tarjeta morada del salón de Rosetta. El tamaño del texto se ajusta solo para que todo quepa.
## Seguridad
- **Producción:** define `NODE_ENV=production`. La API no arranca si `JWT_SECRET` falta, es el valor de ejemplo o tiene menos de 32 caracteres.
- **Base de datos:** crea un usuario con permisos mínimos con `database/app-user.sql` (solo `SELECT, INSERT, UPDATE, DELETE`) y úsalo en `DB_USER`. Las migraciones se ejecutan con un usuario administrador.
- **Sesiones:** los tokens incluyen una huella de la contraseña; al cambiarla o restablecerla desde Recepción, las sesiones anteriores dejan de ser válidas.
- **Límites de peticiones:** login (10 intentos fallidos por cuenta / 15 min, `LOGIN_ACCOUNT_MAX`, y 300 fallidos por red / 15 min, `LOGIN_NETWORK_MAX`; así un error en el wifi de la academia no bloquea a las demás computadoras), cambio y restablecimiento de contraseña (10 / 15 min por usuario), escrituras (`RATE_LIMIT_WRITE_MAX`, 300 / 15 min) y general (`RATE_LIMIT_MAX`, 1000 / 5 min) por IP. Detrás de un proxy configura `TRUST_PROXY=1` para que se use la IP real.
- **Nunca subas `.env`** al repositorio.

## API

- `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/change-password`
- `GET/PATCH /api/student/profile`, `GET /api/student/reservations`, `GET /api/student/availability`
- `GET /api/student/reservations`, `GET /api/student/availability`, `POST/PATCH/DELETE /api/reservations`
- `GET/POST /api/reception/students`, `PATCH/DELETE /api/reception/students/:id`
- `GET/POST /api/reception/rooms`, `PATCH/DELETE /api/reception/rooms/:id`
- `GET/POST /api/reception/lessons`, `PATCH/DELETE /api/reception/lessons/:id`
- `GET/PATCH /api/reception/reservations`
- `GET /api/reception/daily-room-assignments?date=YYYY-MM-DD`, `PUT /api/reception/daily-room-assignments/:date`
- `GET /api/reception/daily-room-assignments/tv?date=YYYY-MM-DD`

Las respuestas de mutación actualizan el estado del cliente; además las vistas vuelven a consultar al entrar en foco y periódicamente para reflejar cambios hechos por el otro rol.
