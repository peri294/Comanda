# ==============================================================================
# Stage 1: Build del frontend (React + Vite)
# ==============================================================================
FROM node:22-slim AS frontend-builder

WORKDIR /app

ARG VITE_SHOP_NAME
ENV VITE_SHOP_NAME=${VITE_SHOP_NAME}

COPY frontend/package.json frontend/package-lock.json ./frontend/
RUN npm ci --prefix frontend

COPY frontend ./frontend
RUN npm run build --prefix frontend

# ==============================================================================
# Stage 2: Imagen final de producción (Node >= 22.13 por node:sqlite)
# ==============================================================================
FROM node:22-slim

WORKDIR /app

COPY package.json ./
COPY backend/package.json backend/package-lock.json ./backend/
RUN npm ci --prefix backend --omit=dev

COPY backend ./backend
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

# Directorio para SQLite y backups diarios (/data/backups/)
RUN mkdir -p /data /data/backups && chmod -R 775 /data

ENV NODE_ENV=production
ENV PORT=3001
ENV DB_PATH=/data/cafeteria.db

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3001) + '/api/config').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "backend/server.js"]
