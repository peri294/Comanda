# Guía de Deploy — Primera Cafetería Piloto

Esta guía cubre todo lo necesario para poner en producción el sistema **Cafetería QR** en un local real, desde la infraestructura hasta la prueba de humo previa a abrir al público.

---

## 1. Requisitos críticos de arquitectura

Antes de elegir dónde alojar el sistema, tené en cuenta estas **3 reglas obligatorias**:

1. **NO usar funciones serverless** (Vercel, Netlify Functions, Cloudflare Workers, AWS Lambda).
   - El sistema mantiene conexiones **WebSocket (Socket.io)** en tiempo real entre mesas, Cocina y Mostrador, además del estado de trabajo y sesiones en memoria. Necesita un **proceso Node.js persistente** (1 sola instancia).
2. **NO usar discos efímeros** (como el plan Free de Render o contenedores sin volumen).
   - La persistencia usa **SQLite (`node:sqlite`, WAL mode)** en la ruta `DB_PATH=/data/cafeteria.db`. Si el disco se borra en cada reinicio o redeploy, perdés el menú, las mesas (con sus tokens de QR ya impresos), las ventas y los cierres de caja.
   - Además, el servidor genera **backups automáticos diarios** en `/data/backups/cafeteria-YYYY-MM-DD.db`.
3. **Node.js >= 22.13** (ya resuelto automáticamente por el `Dockerfile` basado en `node:22-slim`).

---

## 2. Opción A: Deploy rápido en Render (recomendado para piloto)

El repositorio incluye un Blueprint listo en [`render.yaml`](./render.yaml).

### Paso a paso en Render
1. Subí el repositorio a GitHub/GitLab.
2. En el dashboard de Render, hacé clic en **New + → Blueprint** y seleccioná el repositorio.
3. Render detectará `render.yaml` automáticamente con:
   - `runtime: docker`
   - Disco persistente de `1 GB` montado en `/data` (requiere plan **Starter** o superior; el plan Free no admite discos persistentes)
   - `healthCheckPath: /api/config`
   - `NODE_ENV=production` y `DB_PATH=/data/cafeteria.db`
4. Completá las variables marcadas con `sync: false` cuando Render te lo pida:
   - `SHOP_NAME`: nombre real de la cafetería (ej. `Café Central`)
   - `KITCHEN_PASSWORD`: contraseña fuerte para la tablet de Cocina
   - `COUNTER_PASSWORD`: contraseña fuerte para la tablet de Mostrador
5. Hacé clic en **Apply** y esperá a que termine el build y el healthcheck (`/api/config`) responda `200 OK`.
6. *(Opcional pero recomendado)* En **Settings → Custom Domains**, vinculá un dominio propio (ej. `menu.micafeteria.com`). Render emite el certificado HTTPS automáticamente.

### Notas equivalentes para Railway o Fly.io
Si preferís **Railway** o **Fly.io** en lugar de Render:
- **Dockerfile:** ambos detectan el `Dockerfile` de la raíz automáticamente.
- **Volumen persistente:** creá un volumen de `1 GB` montado en `/data`.
- **Variables de entorno:** definí `NODE_ENV=production`, `DB_PATH=/data/cafeteria.db`, `SHOP_NAME`, `KITCHEN_PASSWORD` y `COUNTER_PASSWORD`.
- **Instancias:** mantené **exactamente 1 réplica** (`min_machines_running = 1` / sin autoscaling horizontal), ya que SQLite y las salas de Socket.io viven en esa instancia.
- **Puerto:** si el proveedor inyecta `PORT`, el servidor y el `HEALTHCHECK` lo toman automáticamente (por defecto `3001`).

---

## 3. Opción B: Deploy en VPS propio con Docker

Ideal si ya tenés un servidor Linux (Ubuntu/Debian) en DigitalOcean, Hetzner, AWS Lightsail, etc.

### 3.1 Preparar variables y construir la imagen
```bash
git clone <URL_DEL_REPO> qr-coffee-shop
cd qr-coffee-shop

cp .env.example .env
nano .env
```
Asegurate de configurar en `.env`:
- `NODE_ENV=production`
- `PORT=3001`
- `SHOP_NAME="Nombre Real del Local"`
- `KITCHEN_PASSWORD=...` (fuerte)
- `COUNTER_PASSWORD=...` (fuerte)
- `DB_PATH=/data/cafeteria.db`
- Dejar `DEMO_MODE` comentado (nunca `DEMO_MODE=1` en un local real).

Construí y levantá el contenedor con volumen persistente `cafeteria_data`:
```bash
docker build -t qr-coffee-shop .

docker run -d \
  --name cafeteria \
  --restart unless-stopped \
  -p 127.0.0.1:3001:3001 \
  --env-file .env \
  -v cafeteria_data:/data \
  qr-coffee-shop
```

Verificá que arrancó sano:
```bash
docker ps
docker logs --tail 50 cafeteria
curl -s http://127.0.0.1:3001/api/config
```

### 3.2 Proxy inverso HTTPS (obligatorio para QR y celulares)

#### Con Caddy (más simple, HTTPS automático con Let's Encrypt)
Creá `/etc/caddy/Caddyfile`:
```caddyfile
menu.micafeteria.com {
    reverse_proxy 127.0.0.1:3001
}
```
Caddy maneja WebSockets y renovación TLS sin configuración extra. Recargá con `sudo systemctl reload caddy`.

#### Con Nginx + Certbot
```nginx
server {
    listen 80;
    server_name menu.micafeteria.com;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 86400;
    }
}
```
Luego activá HTTPS con:
```bash
sudo certbot --nginx -d menu.micafeteria.com
```

---

## 4. Onboarding inicial del local

Una vez que la app esté online en su URL pública HTTPS (ej. `https://menu.micafeteria.com`):

1. **Verificar configuración y credenciales:**
   - Confirmá que `SHOP_NAME`, `KITCHEN_PASSWORD` y `COUNTER_PASSWORD` estén cargados con contraseñas fuertes.
2. **Ingresar al Mostrador:**
   - Abrí `https://menu.micafeteria.com/?view=counter` e iniciá sesión con `COUNTER_PASSWORD`.
   - Desde la configuración del Mostrador podés ajustar el nombre del local en cualquier momento si hace falta.
3. **Cargar la carta real:**
   - En la sección de Menú, creá o editá las **categorías** reales del local.
   - Cargá los **productos** con precios reales, descripciones, **fotos** (URLs HTTPS válidas) y **modificadores** (ej. tipo de leche, tamaño, sin TACC, extras con recargo).
   - Eliminá los productos de ejemplo que no venda la cafetería.
4. **Configurar las mesas reales:**
   - El sistema arranca con 12 mesas de fábrica (bloqueadas).
   - Agregá o eliminá mesas hasta igualar la numeración exacta del salón.
5. **Imprimir los códigos QR:**
   - Abrí el modal de QR de cada mesa desde Mostrador.
   - **Verificación crítica:** antes de imprimir, comprobá que el enlace que codifica el QR comience con tu dominio **HTTPS público** (ej. `https://menu.micafeteria.com/?view=client&table=1&t=...`) y **NUNCA** `http://localhost:...` ni una IP local `192.168.x.x`.
   - Imprimí y plastificá/pegá cada QR en su mesa correspondiente.
   - *Nota:* cada mesa tiene un token secreto `t`. Si en algún momento regenerás el QR de una mesa, el cartel anterior de esa mesa deja de funcionar y hay que reimprimirlo.

---

## 5. Checklist de prueba de humo antes de abrir al público

Ejecutá esta prueba completa el día previo a la apertura con el hardware real del local:

- [ ] **Acceso móvil (4G y Wi-Fi del local):** escaneá el QR de una mesa desde un celular con datos móviles (4G/5G) y otro conectado al Wi-Fi del local. Ambos deben cargar rápido por HTTPS.
- [ ] **Tablet Mostrador:** abrí `/?view=counter`, logueate, habilitá las mesas de prueba y verificá el indicador de conexión en vivo.
- [ ] **Tablet Cocina:** abrí `/?view=kitchen`, logueate y verificá que recibe pedidos en tiempo real.
- [ ] **Prueba de sonido:** probá la alerta sonora en Mostrador y Cocina, verificando que el volumen de las tablets esté alto y que el navegador tenga permitido reproducir audio tras un toque en pantalla.
- [ ] **Pedido QR desde mesa:** desde el celular, armá un pedido (incluyendo un producto con modificadores y una nota), envialo y verificá que aparece al instante en Cocina y Mostrador.
- [ ] **Pedido manual / para llevar:** cargá un pedido manual desde Mostrador (o para llevar) y verificá que entra a Cocina correctamente.
- [ ] **Flujo en Cocina:** avanzá el pedido por todos los estados (`Pendiente` → `En preparación` → `Listo` → `Entregado`) y verificá la actualización en el celular del cliente y en Mostrador.
- [ ] **Cobro en Mostrador:** probá solicitar cuenta desde el celular, aplicar un **descuento** con motivo, elegir medio de pago (**efectivo / tarjeta / transferencia**) y confirmar el cobro. Verificá que la mesa queda `libre` y el celular ve la sesión cerrada.
- [ ] **Cierre de caja e Historial / Reportes:** ejecutá un cierre de caja desde Mostrador y verificá que el cierre y los totales por medio de pago aparezcan correctamente en **Historial / Reportes**.

---

## 6. Mantenimiento y backups

### Cómo funcionan los backups automáticos
El módulo [`backend/backup.js`](./backend/backup.js) corre automáticamente en producción (cuando `DEMO_MODE` no está activo):
- Genera un backup consistente de SQLite usando `VACUUM INTO` al arrancar el servidor y luego **cada 24 horas**.
- Ubicación: `/data/backups/cafeteria-YYYY-MM-DD.db` (en el mismo volumen persistente `/data`).
- **Retención:** conserva los últimos **7 días** y borra automáticamente los archivos más antiguos.

### Copiar un backup fuera del servidor (recomendado semanalmente)
En VPS con Docker:
```bash
docker cp cafeteria:/data/backups/ ./backups-externos/
```
En Render: podés inspeccionar `/data/backups/` desde la pestaña **Shell** del servicio y descargar o sincronizar archivos si necesitás copia externa.

### Cómo restaurar un backup en 2 minutos
Si necesitás volver al estado de un día anterior:

1. **Detené el servidor** para evitar escrituras simultáneas sobre SQLite:
   - En VPS Docker: `docker stop cafeteria`
   - En Render: **Suspend** temporal o trabajar desde Shell deteniendo el proceso antes del reinicio.
2. **Hacé una copia de seguridad de la base actual** (por precaución) y reemplazala con el backup elegido, borrando los archivos temporales WAL/SHM anteriores:
   ```bash
   # Ejemplo en VPS Docker usando un contenedor temporal sobre el volumen cafeteria_data
   docker run --rm -v cafeteria_data:/data alpine sh -c '
     cp /data/cafeteria.db /data/cafeteria.db.pre-restore &&
     rm -f /data/cafeteria.db-wal /data/cafeteria.db-shm &&
     cp /data/backups/cafeteria-YYYY-MM-DD.db /data/cafeteria.db
   '
   ```
   *(Reemplazá `YYYY-MM-DD` por la fecha del backup que querés restaurar.)*
3. **Volvé a iniciar el servicio:**
   ```bash
   docker start cafeteria
   ```
4. **Verificá:** abrí Mostrador (`/?view=counter`), confirmá que mesas, menú e historial estén intactos y revisá `docker logs --tail 30 cafeteria`.
