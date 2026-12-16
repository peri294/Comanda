// Utilidades de seguridad y control de tasa en memoria (sin dependencias externas).
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';

const VALID_ROLES = new Set(['kitchen', 'counter']);

/**
 * Compara dos strings en tiempo constante usando crypto.timingSafeEqual.
 * Normaliza ambos valores a UTF-8 y compara sus hashes SHA-256 para no filtrar
 * diferencias de longitud mediante retornos tempranos.
 */
export function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  const hashA = createHash('sha256').update(bufA).digest();
  const hashB = createHash('sha256').update(bufB).digest();
  const digestsMatch = timingSafeEqual(hashA, hashB);
  return digestsMatch && bufA.length === bufB.length;
}

/**
 * Sanitiza notas de texto libre: garantiza string, elimina caracteres de control
 * peligrosos, normaliza saltos de línea, hace trim y trunca a maxLen caracteres.
 */
export function sanitizeNotes(raw, maxLen = 300) {
  if (typeof raw !== 'string') return '';
  const limit = Number.isFinite(maxLen) && maxLen >= 0 ? Math.floor(maxLen) : 300;
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, limit);
}

/**
 * Store de sesiones en memoria por rol ('kitchen' | 'counter') con expiración TTL.
 */
export function createSessionStore({ ttlMs = 12 * 60 * 60 * 1000 } = {}) {
  const effectiveTtl = Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : 12 * 60 * 60 * 1000;
  /** @type {Map<string, { role: 'kitchen' | 'counter', expiresAt: number }>} */
  const sessions = new Map();

  const cleanup = () => {
    const now = Date.now();
    let removed = 0;
    for (const [token, entry] of sessions) {
      if (entry.expiresAt <= now) {
        sessions.delete(token);
        removed += 1;
      }
    }
    return removed;
  };

  const cleanupIntervalMs = Math.max(60_000, Math.min(effectiveTtl, 15 * 60 * 1000));
  const timer = setInterval(cleanup, cleanupIntervalMs);
  timer.unref();

  return {
    issue(role) {
      if (!VALID_ROLES.has(role)) {
        throw new RangeError(`Rol de sesión inválido: ${String(role)}`);
      }
      const token = randomUUID();
      sessions.set(token, { role, expiresAt: Date.now() + effectiveTtl });
      return token;
    },

    roleOf(token) {
      if (typeof token !== 'string' || !token) return null;
      const entry = sessions.get(token);
      if (!entry) return null;
      if (entry.expiresAt <= Date.now()) {
        sessions.delete(token);
        return null;
      }
      return entry.role;
    },

    has(role, token) {
      if (!VALID_ROLES.has(role)) return false;
      return this.roleOf(token) === role;
    },

    revoke(token) {
      if (typeof token !== 'string' || !token) return false;
      return sessions.delete(token);
    },

    cleanup,
  };
}

/**
 * Rate limiter ligero en memoria por clave (IP o socketId) con ventana fija
 * y limpieza periódica no bloqueante (.unref()).
 */
export function createRateLimiter({ windowMs = 60_000, max = 60 } = {}) {
  const effectiveWindow = Number.isFinite(windowMs) && windowMs > 0 ? windowMs : 60_000;
  const effectiveMax = Number.isFinite(max) && max >= 1 ? Math.floor(max) : 60;
  /** @type {Map<string, { count: number, resetAt: number }>} */
  const buckets = new Map();

  const cleanup = () => {
    const now = Date.now();
    for (const [key, entry] of buckets) {
      if (now >= entry.resetAt) {
        buckets.delete(key);
      }
    }
  };

  const timer = setInterval(cleanup, Math.max(effectiveWindow, 1000));
  timer.unref();

  return {
    allow(key) {
      const normalizedKey = String(key ?? 'unknown');
      const now = Date.now();
      const entry = buckets.get(normalizedKey);

      if (!entry || now >= entry.resetAt) {
        buckets.set(normalizedKey, { count: 1, resetAt: now + effectiveWindow });
        return { allowed: true, retryAfterMs: 0 };
      }

      if (entry.count < effectiveMax) {
        entry.count += 1;
        return { allowed: true, retryAfterMs: 0 };
      }

      return { allowed: false, retryAfterMs: Math.max(0, entry.resetAt - now) };
    },

    cleanup,
  };
}

/**
 * Middleware de rate limiting para Express basado en req.ip.
 */
export function httpRateLimitMiddleware({
  windowMs = 60_000,
  max = 60,
  message = 'Demasiadas solicitudes. Intentá de nuevo en unos segundos.',
} = {}) {
  const limiter = createRateLimiter({ windowMs, max });

  return (req, res, next) => {
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const { allowed, retryAfterMs } = limiter.allow(key);
    if (!allowed) {
      res.set('Retry-After', String(Math.max(1, Math.ceil(retryAfterMs / 1000))));
      return res.status(429).json({ error: message });
    }
    return next();
  };
}
