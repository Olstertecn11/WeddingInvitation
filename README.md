# Invitación de Oliver & Analucía

Invitación web en Next.js (JavaScript) con confirmaciones almacenadas en MySQL.

## Desarrollo

```bash
npm install
cp .env.example .env.local
npm run dev
```

La invitación se abre con un código en la URL:

```text
http://localhost:3000/?i=FAMILIA-TZUNUN-2026
```

## Base de datos

1. Coloca las credenciales reales en `.env.local`.
2. Ejecuta `npm run db:migrate` para crear o actualizar las tablas.
3. Administra las invitaciones desde `http://localhost:3000/admin`.

El panel permite crear invitaciones individuales o familiares, clasificar a
cada integrante como dama o caballero para personalizar el saludo, buscar o
eliminar invitaciones y copiar su enlace personal con el formato:

```text
https://tu-dominio.com/codigo-personal
```

La invitación solo se puede consultar cuando su estado es `active`. Al registrar
una respuesta, se guarda un RSVP por invitación y las respuestas de cada
integrante se insertan o actualizan dentro de la misma transacción. La
aplicación no almacena IPs en claro: guarda un hash SHA-256 con la sal privada
`RSVP_HASH_SALT`.

## Administración

Configura estas variables únicamente en `.env.local` o en el proveedor de
despliegue:

```text
ADMIN_JWT_SECRET=
```

Los administradores se guardan en MySQL con contraseña hasheada mediante
`scrypt`. Después de ejecutar `npm run db:migrate`, crea o actualiza el usuario
admin con:

```bash
npm run admin:create
```

Ese comando usa temporalmente estas variables de tu `.env.local`:

```text
ADMIN_EMAIL=
ADMIN_PASSWORD=
ADMIN_DISPLAY_NAME=
```

La aplicación no usa `ADMIN_PASSWORD` en runtime. En producción puedes quitarla
de Vercel después de crear el usuario. La sesión administrativa utiliza un JWT
en cookie `httpOnly`, se valida contra `admin_sessions`, se revoca al cerrar
sesión y expira después de 12 horas.

## Control de acceso

El equipo de puerta usa `https://tu-dominio.com/puerta` desde un teléfono con
cámara. Inicia sesión con la cuenta específica de puerta; su sesión solo abre
el escáner y el registro de entradas, sin acceso al directorio `/admin`. Las
cuentas administrativas también pueden usar el módulo. La cámara requiere que
el sitio se sirva por HTTPS (o desde `localhost`). Si el navegador no ofrece
escaneo QR, el código o enlace se puede pegar manualmente.

El QR personal registra la entrada de una persona una sola vez. Un QR grupal
registra a todos los integrantes con asistencia confirmada que todavía no hayan
entrado. El panel muestra el porcentaje de asistencia y la lista de personas que
ya ingresaron. Antes de usarlo, aplica la columna de registro ejecutando
`npm run db:migrate`.

Para crear o actualizar la cuenta de puerta, configura temporalmente
`DOOR_USERNAME` y `DOOR_PASSWORD` en el entorno y ejecuta `npm run door:create`.
La contraseña se guarda como hash scrypt; la sesión de puerta expira a las 12
horas y se revoca al cerrar sesión.

## Correos de confirmación

Al guardar un RSVP, la aplicación puede enviar un correo de confirmación al
invitado. Configura estas variables en `.env.local` o en el proveedor de
despliegue:

```text
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASSWORD=
MAIL_FROM="Oliver & Analucía <invitaciones@example.com>"
```

Si el invitado es dama o caballero de boda, el correo incluye la reunión por
Google Meet y el grupo de WhatsApp correspondiente. Si no tiene rol especial,
incluye únicamente la información general de la boda.

## Recordatorio de boda y códigos QR

El recordatorio usa la paleta y el estilo editorial de la invitación web. Incluye
fecha, horario, recomendación de llegada, mapa, vestimenta formal de día,
indicaciones de parqueo y opciones de regalo por sobre o transferencia.
Cada QR abre el enlace personal del invitado; las invitaciones
familiares configuradas con un solo enlace reciben un QR familiar.

Para enviarte una prueba, pasa un correo de prueba. El comando usa el primer
RSVP activo que tenga al menos una persona confirmada como asistente. Si quieres
probar una invitación específica, agrega su código al final:

```bash
pnpm email:wedding:test -- correo-de-prueba@example.com
pnpm email:wedding:test -- correo-de-prueba@example.com CODIGO_INVITACION
```

El comando envía solo a la dirección indicada, marca el asunto con `[PRUEBA]`
y conserva los nombres y los QR del RSVP seleccionado. El comando solo consulta
la base de datos y no registra el envío de prueba como aviso.
El código es la parte final del enlace individual o
familiar, por ejemplo `https://tu-dominio.com/CODIGO`. Primero puedes revisar
quiénes recibirán el recordatorio real con:

```bash
pnpm email:wedding:send
```

El envío a invitados se ejecuta explícitamente con:

```bash
pnpm email:wedding:send -- --send
```

El envío manual y el botón del panel comparten el mismo registro por RSVP. El
modo de vista previa solo muestra correos pendientes; los que ya figuran como
enviados se omiten en las siguientes ejecuciones. Los fallidos se pueden
reintentar desde el panel o el comando.

Configura `NEXT_PUBLIC_SITE_URL` con el dominio público de la invitación y las
variables SMTP de arriba antes de enviar.

Desde `/admin`, el bloque **Recordatorio de la boda** permite revisar a quiénes
se enviará antes de confirmar. Se envía un mensaje por RSVP/contacto, incluyendo
los nombres confirmados y sus QR. Cada entrega queda registrada: los siguientes
envíos omiten los RSVP ya enviados, incorporan confirmaciones nuevas y permiten
reintentar entregas fallidas. Los asistentes confirmados sin correo se muestran
para seguimiento y no reciben correo hasta que tengan uno registrado. Ejecuta
`npm run db:migrate` para crear la tabla de entregas antes de usar el botón.

## Estilos

El proyecto utiliza Tailwind CSS para utilidades de layout y responsividad, y
CSS personalizado para el sobre, el sello, el parallax y las animaciones.

## Verificación

```bash
npm run lint
npm run build
npm run test:smoke
```

La prueba integral crea una invitación temporal, valida el flujo completo y la
elimina al finalizar.

## Música

El mini reproductor busca la pista en:

```text
public/audio/iris.mp3
```

El archivo de audio `public/audio/iris.mp3` está incluido en Git. Asegúrate de
tener derechos para publicarlo antes de desplegar el sitio.
