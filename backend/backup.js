// Backups automáticos y consistentes de SQLite usando VACUUM INTO (sin dependencias externas).
import { existsSync, mkdirSync, readdirSync, renameSync, unlinkSync } from 'node:fs';
import path from 'node:path';

const BACKUP_FILE_RE = /^cafeteria-(\d{4})-(\d{2})-(\d{2})\.db$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const formatLocalDate = (date) => {
  const y = String(date.getFullYear());
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const toUtcDayMs = (year, month, day) => Date.UTC(year, month - 1, day);

const escapeSqlString = (value) => value.replace(/'/g, "''");

/**
 * Crea un backup consistente de la base SQLite usando VACUUM INTO con nombre
 * `cafeteria-YYYY-MM-DD.db` y elimina backups más antiguos que `keepDays`.
 * Si el backup de hoy ya existe, se omite por defecto (o se sobreescribe de forma
 * atómica vía archivo temporal si `overwrite: true`).
 */
export function backupDatabase(db, backupDir, { keepDays = 7, overwrite = false } = {}) {
  mkdirSync(backupDir, { recursive: true });

  const now = new Date();
  const todayStr = formatLocalDate(now);
  const targetPath = path.join(backupDir, `cafeteria-${todayStr}.db`);

  let created = false;
  let skipped = false;

  if (existsSync(targetPath) && !overwrite) {
    skipped = true;
  } else {
    const tempPath = path.join(
      backupDir,
      `cafeteria-${todayStr}.db.tmp-${process.pid}-${Date.now()}`
    );
    try {
      db.exec(`VACUUM INTO '${escapeSqlString(tempPath)}'`);
      renameSync(tempPath, targetPath);
      created = true;
    } catch (err) {
      if (existsSync(tempPath)) {
        try {
          unlinkSync(tempPath);
        } catch {
          // Ignorar error de limpieza del temporal
        }
      }
      throw err;
    }
  }

  const pruned = [];
  const retentionDays = Number.isFinite(keepDays) && keepDays >= 0 ? Math.floor(keepDays) : 7;
  const todayUtcMs = toUtcDayMs(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const cutoffUtcMs = todayUtcMs - retentionDays * MS_PER_DAY;

  for (const name of readdirSync(backupDir)) {
    const match = BACKUP_FILE_RE.exec(name);
    if (!match) continue;
    const fileUtcMs = toUtcDayMs(Number(match[1]), Number(match[2]), Number(match[3]));
    if (fileUtcMs < cutoffUtcMs) {
      const fullPath = path.join(backupDir, name);
      try {
        unlinkSync(fullPath);
        pruned.push(name);
      } catch {
        // Ignorar archivos que no se pudieron borrar en este ciclo
      }
    }
  }

  return { filePath: targetPath, created, skipped, pruned };
}

/**
 * Ejecuta un backup inicial (protegido con try/catch para no tumbar el servidor)
 * y programa un backup automático cada 24h con `.unref()`.
 */
export function scheduleDailyBackup(db, dbPath, options = {}) {
  const {
    backupDir = path.join(path.dirname(dbPath), 'backups'),
    keepDays = 7,
    overwrite = false,
    intervalMs = MS_PER_DAY,
  } = options;

  const runNow = () => {
    try {
      return backupDatabase(db, backupDir, { keepDays, overwrite });
    } catch (err) {
      console.error('[backup] Error al generar backup de SQLite:', err?.message || err);
      return null;
    }
  };

  runNow();

  const effectiveInterval = Number.isFinite(intervalMs) && intervalMs > 0 ? intervalMs : MS_PER_DAY;
  const timer = setInterval(runNow, effectiveInterval);
  timer.unref();

  return {
    backupDir,
    timer,
    runNow,
    stop: () => clearInterval(timer),
  };
}
