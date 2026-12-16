# QR Coffee Shop (PPR)

Un sistema de gestión de cafetería en tiempo real con arquitectura cliente-servidor, diseñado para coordinar pedidos entre clientes, cocina y mostrador de forma fluida.

![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Socket.io](https://img.shields.io/badge/Socket.io-010101?style=for-the-badge&logo=socket.io&logoColor=white)

## 🎯 Descripción
QR Coffee Shop es un sistema integral que digitaliza el proceso de toma de pedidos. Permite a los clientes realizar pedidos desde sus mesas mediante códigos QR, mientras la cocina y el mostrador reciben actualizaciones instantáneas, eliminando cuellos de botella en la comunicación.

## 🚀 Características Principales
* **Comunicación en Tiempo Real:** Actualizaciones inmediatas entre vistas mediante WebSockets (`Socket.io`), con timer en vivo de demora en Cocina.
* **Pedidos QR, Manuales y Para Llevar:** Los clientes piden desde el QR de su mesa y el Mostrador puede cargar pedidos manuales para cualquier mesa o para llevar (`takeaway`).
* **Menú Administrable Completo:** Gestión en vivo de productos, fotos reales (`imageUrl`), modificadores con recargo (validados en servidor), stock ("Agotado") y categorías dinámicas; los cambios se reflejan al instante en los celulares.
* **Cobro, Descuentos e Historial de Cierres:** Confirmación de cobro con método de pago real (efectivo, tarjeta o transferencia), aplicación de descuentos con motivo, corrección/cancelación de pedidos en cualquier estado e historial de cierres de caja con desglose por medio de pago.
* **Seguridad y Resiliencia en Producción:** Rate limiting HTTP y por socket, sesiones con TTL y logout explícito, aislamiento de la vista cliente y backups diarios automáticos de SQLite (`VACUUM INTO`) con retención de 7 días.
* **Arquitectura Unificada y Branding Configurable:** Un único build de frontend que sirve los tres roles (Cliente, Cocina, Mostrador) con nombre del local personalizable.
* **UI/UX Moderna y Alertas:** Diseño *Glassmorphism* en modo oscuro responsive y sistema de audio sintético para notificaciones en cocina y mostrador.

## 🏗️ Arquitectura
El sistema utiliza una arquitectura cliente-servidor eficiente:

```
                      +-------------------+
                      |   Servidor Node   |
                      | (Express/Sockets) |
                      +---------+---------+
                                |
        +-----------------------+-----------------------+
        |                       |                       |
+-------v-------+       +-------v-------+       +-------v-------+
|  Cliente (QR) |       | Cocina Screen |       | Mostrador UI  |
| (Mobile View) |       | (Order Board) |       |  (Dashboard)  |
+---------------+       +---------------+       +---------------+
```

## 🛠️ Stack Tecnológico
- **Frontend:** React (Vite), CSS Custom.
- **Backend:** Node.js, Express, Socket.io.
- **Persistencia:** SQLite embebido (módulo `node:sqlite`, sin dependencias externas) — mesas y pedidos sobreviven a un reinicio del servidor.
- **Comunicación:** WebSockets para baja latencia.

## 💻 Guía de Ejecución

1. **Requisitos:** Tener instalado [Node.js](https://nodejs.org/) **22.13 o superior** (el backend usa el módulo `node:sqlite` incluido en Node para persistir mesas y pedidos, sin dependencias nativas).
2. **Backend:**
   ```bash
   cd backend
   npm install
   npm run dev
   ```
3. **Frontend:**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
4. **Acceso:** Abrir `http://localhost:5173/` y usar los parámetros de vista (ej. `?view=client`, `?view=kitchen`, `?view=counter`).
   - **Desde celulares en la misma red (simula el QR real):** abrir `http://<IP-de-tu-PC>:5173/?view=client&table=3&t=<token>` (Vite muestra la dirección como "Network" al arrancar; el link completo con el token de cada mesa sale del botón de QR de la mesa en el Mostrador). El frontend deduce solo la dirección del backend a partir del host, sin configurar IPs; si el backend vive en otro host/puerto, se puede sobreescribir con la variable `VITE_BACKEND_URL` al levantar el frontend. La primera vez, Windows puede pedir permiso de firewall para Node — aceptarlo.
5. **Habilitar las mesas:** las mesas arrancan bloqueadas. En el Mostrador, "Iniciar Día" las habilita para recibir pedidos y "Cerrar Día" las vuelve a bloquear (las ocupadas, al cobrarlas).
6. **Login de personal:** Las pantallas de Cocina y Mostrador piden una contraseña compartida por rol. Por defecto en desarrollo: `cocina123` (cocina) y `mostrador123` (mostrador). Para un despliegue real, sobreescribilas con las variables de entorno `KITCHEN_PASSWORD` y `COUNTER_PASSWORD` al levantar el backend.

## ☁️ Despliegue

En producción todo corre como un solo servicio: el backend sirve el build del frontend en el mismo origen. Funciona en cualquier hosting con procesos Node persistentes, WebSockets y volumen persistente (Render, Railway, Fly.io o Docker); no en funciones serverless.

Para una puesta en marcha paso a paso en una cafetería real (variables, volumen persistente para SQLite + backups, impresión de QRs y checklist operativo), consultá la guía **[DEPLOY_PILOTO.md](DEPLOY_PILOTO.md)**. El repositorio incluye además `Dockerfile`, `.dockerignore` y `render.yaml` listos para producción con disco persistente, y una plantilla de entorno en `.env.example`.

```bash
npm run build   # instala dependencias y compila el frontend
npm start       # levanta el server (usa PORT si el hosting la define)
```

Variables de entorno principales (ver plantilla completa en `.env.example`):

| Variable | Uso |
| --- | --- |
| `NODE_ENV=production` | Desactiva los endpoints de test y el CORS abierto. |
| `KITCHEN_PASSWORD` / `COUNTER_PASSWORD` | Contraseñas del personal. Obligatorias en producción salvo en modo demo. |
| `SHOP_NAME` | Nombre del local servido por `/api/config` (si no se sobreescribió desde el Mostrador). |
| `VITE_SHOP_NAME` | Nombre inicial del local al compilar el frontend (título y header antes de cargar `/api/config`). |
| `DEMO_MODE=1` | Demo pública: el portal muestra las mesas y las contraseñas, y el estado vuelve a fábrica (con las mesas habilitadas) tras un rato sin uso. |
| `DEMO_IDLE_MINUTES` | Minutos sin actividad antes de reiniciar la demo (por defecto 30). |
| `DB_PATH` | Ruta del archivo SQLite (los backups diarios se guardan junto a él en `backups/`). En modo demo puede vivir en un disco efímero. |
| `CORS_ORIGIN` | Solo si el frontend se publica en otro dominio (junto con `VITE_BACKEND_URL` al compilarlo). |

## 📝 Licencia
Este proyecto es parte del portfolio de desarrollo de [peri294](https://github.com/peri294).
