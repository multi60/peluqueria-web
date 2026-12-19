# Peluquería — versión web (gratis)

Esta carpeta contiene todo lo necesario para usar la aplicación desde el navegador, con los datos compartidos entre la PC y el celular.

- `server/index.js`: servidor (login, usuarios, datos centrales).
- `public/`: la aplicación web ya compilada.
- `package.json`: dependencias del servidor.
- `render.yaml` y `Dockerfile`: archivos opcionales para publicarla en internet.

**Usuario inicial:** `admin` — **Contraseña:** `232323` (cambiala apenas entres, desde **Usuarios**).

---

## Opción A — Probarla ya en tu PC (gratis, sin crear cuentas)

1. Instalá **Node.js 20 o superior** en la PC (https://nodejs.org).
2. Abrí una terminal (PowerShell) en esta carpeta (`web-deploy`) y ejecutá:
   ```powershell
   npm.cmd install
   npm.cmd start
   ```
3. Abrí en el navegador: `http://localhost:3001`
4. Ingresá con `admin` / `232323`.

**Desde el celular en la misma red Wi-Fi:** averiguá la IP de la PC con `ipconfig` (ejemplo: `192.168.0.15`) y abrí en el celular `http://192.168.0.15:3001`. Si Windows pregunta, permití el acceso a Node.js en la red privada.

- Los datos se guardan en `server/data/db.json` (hacé copias de ese archivo).
- Para acceder desde internet o para que la cámara del celular escanee QR (necesita HTTPS), usá la Opción B.

---

## Opción B — Publicarla en internet gratis (Render + Turso)

La app necesita dos servicios gratuitos:

- **Turso** guarda la base de datos (para que los datos no se pierdan cuando el servidor gratuito se apaga o se actualiza).
- **Render** ejecuta el servidor y te da el enlace HTTPS (`https://...`).

### Paso 1: crear la base de datos en Turso

1. Entrá a https://turso.tech y creá una cuenta gratis.
2. Creá una base de datos con el nombre que quieras (por ejemplo `peluqueria`).
3. Copiá y guardá en un lugar seguro estos dos datos:
   - **URL de la base:** empieza con `libsql://...`
   - **Token de acceso:** una clave larga (si el panel no muestra el botón para crearlo, instalá la CLI de Turso y ejecutá `turso auth login`, luego `turso db show peluqueria --url` y `turso db tokens create peluqueria`).

### Paso 2: subir esta carpeta a GitHub

1. Creá una cuenta gratis en https://github.com (si no tenés).
2. Creá un repositorio nuevo (por ejemplo `peluqueria-web`).
3. Subí **el contenido de esta carpeta `web-deploy`**: `server/`, `public/`, `package.json`, `render.yaml`, `Dockerfile`. Podés arrastrar los archivos y carpetas desde la web de GitHub ("Add file" → "Upload files").
   - No subas `node_modules` ni la carpeta `server/data`.
   - Podés usar GitHub Desktop si te resulta más cómodo: agregás la carpeta, "Publish repository" y listo.

### Paso 3: publicar en Render

1. Entrá a https://render.com y registrate con la cuenta de GitHub.
2. Elegí **New → Web Service** y seleccioná el repositorio `peluqueria-web`.
3. Completá:
   - **Runtime / Language:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** **Free**
4. En **Environment Variables** agregá estas dos variables (con los datos de Turso):
   - `TURSO_DATABASE_URL` = tu URL `libsql://...`
   - `TURSO_AUTH_TOKEN` = tu token
5. Tocá **Deploy Web Service** y esperá unos minutos.
6. Render te da una dirección parecida a `https://peluqueria-web.onrender.com`. Esa es la dirección de tu aplicación. Ábrela desde la PC y desde el celular, entrá con `admin` / `232323` y cambiá la contraseña.

> Si Render detecta el archivo `render.yaml` puede ofrecerte crear el servicio como *Blueprint*; los valores son los mismos y te va a pedir cargar `TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN`.
>
> Render y Turso tienen planes gratuitos que pueden cambiar sus condiciones o límites. El servidor gratuito de Render "se duerme" después de unos minutos sin uso: la primera visita del día puede tardar entre 30 y 60 segundos en cargar; después funciona normal. Los datos quedan guardados en Turso.

---

## Notas de uso en la web

- **Celular:** abrí el enlace en Chrome y usá el menú → "Agregar a pantalla principal" para tener el acceso directo como una app.
- **Impresora térmica:** desde el navegador de la PC se imprime con el diálogo de impresión de Windows (elegí la impresora térmica). El envío directo ESC/POS por Bluetooth solo está en la app Android.
- **WhatsApp:** los botones abren WhatsApp con el mensaje listo (en PC, WhatsApp Web/escritorio; en Android, la app). En promociones, la imagen se copia al portapapeles en PC para pegarla con Ctrl+V; en el celular se comparte el archivo.
- **Escáner QR:** la cámara del navegador necesita HTTPS (Render lo da). En la PC también podés leer el QR desde una imagen.
- **Misma información en todos los equipos:** la web refresca los datos cada pocos segundos; lo que cargás en un equipo aparece en el otro.
- **Verificación:** Render puede solicitar verificación de cuenta según el país. Si eso ocurre, alternativas con el mismo `Dockerfile`: Koyeb, Railway o un VPS propio.

## Si en el futuro cambiás la aplicación

Para actualizar esta carpeta:
1. `cd client` → `npm.cmd run build:web`
2. Copiar `client/dist-web` dentro de `web-deploy/public`
3. Copiar `server/index.js` a `web-deploy/server/index.js`
4. Volver a subir los cambios a GitHub (Render vuelve a publicar solo).
