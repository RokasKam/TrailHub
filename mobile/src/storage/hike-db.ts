import { openDatabaseSync } from 'expo-sqlite';

import type { TrackPoint } from '@/lib/types';

/**
 * Hikes that exist only on this phone: the one being recorded and those waiting to upload. GPS points are rows, so
 * each location update appends a few of them instead of rewriting the whole track, and length isn't limited by how
 * much one storage entry can hold. Every hike belongs to the account that recorded it.
 */

export type StoredStatus = 'recording' | 'paused' | 'pending';

export type StoredHike = {
  id: string;
  /** Auth user id. Null only for hikes saved by app versions that didn't record it. */
  ownerId: string | null;
  status: StoredStatus;
  name: string | null;
  notes: string | null;
  trailId: string | null;
  routeId: string | null;
  trailName: string | null;
  guide: { latitude: number; longitude: number }[] | null;
  startedAtUtc: string | null;
  /** The open segment; a resume starts the next one, possibly before it has any points. */
  segment: number;
  pointCount: number;
  attempts: number;
  lastError: string | null;
  rejected: boolean;
};

type HikeRow = Omit<StoredHike, 'guide' | 'rejected'> & { guide: string | null; rejected: number };

export type StoredPoint = TrackPoint & { segment: number };

const db = openDatabaseSync('trailhub.db');
db.execSync(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS hikes (
    id TEXT PRIMARY KEY NOT NULL,
    ownerId TEXT,
    status TEXT NOT NULL,
    name TEXT,
    notes TEXT,
    trailId TEXT,
    routeId TEXT,
    trailName TEXT,
    guide TEXT,
    startedAtUtc TEXT,
    segment INTEGER NOT NULL DEFAULT 0,
    attempts INTEGER NOT NULL DEFAULT 0,
    lastError TEXT,
    rejected INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS points (
    id INTEGER PRIMARY KEY,
    hikeId TEXT NOT NULL REFERENCES hikes(id) ON DELETE CASCADE,
    segment INTEGER NOT NULL,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    elevation REAL,
    timestampUtc TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS points_hike ON points (hikeId, segment, id);
`);

const COLUMNS = `h.*, (SELECT COUNT(*) FROM points p WHERE p.hikeId = h.id) AS pointCount`;

const fromRow = (row: HikeRow): StoredHike => ({ ...row, guide: row.guide ? JSON.parse(row.guide) : null, rejected: row.rejected === 1 });

type NewHike = Pick<StoredHike, 'id' | 'ownerId' | 'status'> & Partial<Omit<StoredHike, 'pointCount'>>;

function insertHike(h: NewHike) {
  db.runSync(
    `INSERT INTO hikes (id, ownerId, status, name, notes, trailId, routeId, trailName, guide, startedAtUtc, segment, attempts, lastError, rejected)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      h.id,
      h.ownerId,
      h.status,
      h.name ?? null,
      h.notes ?? null,
      h.trailId ?? null,
      h.routeId ?? null,
      h.trailName ?? null,
      h.guide ? JSON.stringify(h.guide) : null,
      h.startedAtUtc ?? null,
      h.segment ?? 0,
      h.attempts ?? 0,
      h.lastError ?? null,
      h.rejected ? 1 : 0,
    ],
  );
}

function insertPoints(hikeId: string, points: StoredPoint[]) {
  const statement = db.prepareSync('INSERT INTO points (hikeId, segment, latitude, longitude, elevation, timestampUtc) VALUES (?, ?, ?, ?, ?, ?)');
  try {
    for (const p of points) statement.executeSync([hikeId, p.segment, p.latitude, p.longitude, p.elevation, p.timestampUtc]);
  } finally {
    statement.finalizeSync();
  }
}

export const hikeDb = {
  create: (hike: NewHike) => insertHike(hike),

  /** Adds a whole hike at once; does nothing if it is already there, so a repeated import is harmless. */
  import: (hike: NewHike, points: StoredPoint[]) =>
    db.withTransactionSync(() => {
      if (db.getFirstSync('SELECT 1 FROM hikes WHERE id = ?', [hike.id])) return;
      insertHike(hike);
      insertPoints(hike.id, points);
    }),

  appendPoints: (hikeId: string, points: StoredPoint[]) => db.withTransactionSync(() => insertPoints(hikeId, points)),

  /** The unfinished recording, if any. */
  active: (): StoredHike | null => {
    const row = db.getFirstSync<HikeRow>(`SELECT ${COLUMNS} FROM hikes h WHERE h.status <> 'pending' LIMIT 1`);
    return row ? fromRow(row) : null;
  },

  pending: (): StoredHike[] => db.getAllSync<HikeRow>(`SELECT ${COLUMNS} FROM hikes h WHERE h.status = 'pending' ORDER BY h.rowid`).map(fromRow),

  setState: (id: string, status: StoredStatus, segment: number) => db.runSync('UPDATE hikes SET status = ?, segment = ? WHERE id = ?', [status, segment, id]),

  finish: (id: string, name: string, notes: string | null) => db.runSync(`UPDATE hikes SET status = 'pending', name = ?, notes = ?, guide = NULL WHERE id = ?`, [name, notes, id]),

  setOwner: (id: string, ownerId: string) => db.runSync('UPDATE hikes SET ownerId = ? WHERE id = ?', [ownerId, id]),

  uploadFailed: (id: string, error: string, rejected: boolean) =>
    db.runSync('UPDATE hikes SET attempts = attempts + 1, lastError = ?, rejected = ? WHERE id = ?', [error, rejected ? 1 : 0, id]),

  remove: (id: string) => db.runSync('DELETE FROM hikes WHERE id = ?', [id]),

  /** The track, one array per stretch between pause/resume. `count` adds empty segments up to that many. */
  segments: (id: string, count = 0): TrackPoint[][] => {
    const segments: TrackPoint[][] = Array.from({ length: count }, () => []);
    const rows = db.getAllSync<StoredPoint>('SELECT segment, latitude, longitude, elevation, timestampUtc FROM points WHERE hikeId = ? ORDER BY segment, id', [id]);
    for (const { segment, ...point } of rows) (segments[segment] ??= []).push(point);
    return Array.from(segments, (s) => s ?? []);
  },
};
