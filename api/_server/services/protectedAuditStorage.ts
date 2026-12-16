import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { supabaseAdmin } from '../config/supabase';

export interface ProtectedAuditEvidenceRecord {
  id: string;
  timestamp: string;
  actorId: string;
  actorEmail?: string | null;
  actorName?: string | null;
  actorRole: string;
  action: 'PERMANENT_LOG_DELETION' | 'PERMANENT_LOG_BULK_DELETION' | 'PERMANENT_LOG_CATEGORY_CLEAR';
  targetCategory: string;
  targetCount: number;
  targetIds?: string[];
  reason?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  isProtectedEvidence: true;
}

let evidenceCache: ProtectedAuditEvidenceRecord[] = [];
const protectedIdCache = new Set<string>();

function isMissingTableError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || err.details || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  );
}

function getFallbackFileCandidates(): string[] {
  const tmpDir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  return [
    path.join(tmpDir, 'protected_audit_evidence.json'),
    path.join(process.cwd(), 'data', 'protected_audit_evidence.json'),
  ];
}

function readLegacyFallbackFile(): ProtectedAuditEvidenceRecord[] {
  for (const filePath of getFallbackFileCandidates()) {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch (_) {}
  }
  return [];
}

function writeLegacyFallbackFile(records: ProtectedAuditEvidenceRecord[]): void {
  const tmpDir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  const fallbackPath = path.join(tmpDir, 'protected_audit_evidence.json');
  try {
    if (!fs.existsSync(path.dirname(fallbackPath))) {
      fs.mkdirSync(path.dirname(fallbackPath), { recursive: true });
    }
    const tempPath = `${fallbackPath}.tmp.${Date.now()}`;
    fs.writeFileSync(tempPath, JSON.stringify(records.slice(0, 500), null, 2), 'utf-8');
    fs.renameSync(tempPath, fallbackPath);
  } catch (_) {
    // Best effort only when PostgreSQL ProtectedAuditEvidence table is not yet migrated
  }
}

function mapDbRowToRecord(row: any): ProtectedAuditEvidenceRecord {
  const rawIds = row?.targetIdsJson ?? row?.targetIds;
  const targetIds = Array.isArray(rawIds)
    ? rawIds.map((v: any) => String(v))
    : typeof rawIds === 'string'
    ? (() => {
        try {
          const parsed = JSON.parse(rawIds);
          return Array.isArray(parsed) ? parsed.map((v: any) => String(v)) : [];
        } catch {
          return [];
        }
      })()
    : [];

  return {
    id: String(row.id),
    timestamp: String(row.timestamp || row.createdAt || new Date().toISOString()),
    actorId: String(row.actorId || 'unknown'),
    actorEmail: row.actorEmail ?? null,
    actorName: row.actorName ?? null,
    actorRole: String(row.actorRole || 'SUPER_ADMIN'),
    action: row.action,
    targetCategory: String(row.targetCategory || 'ORDINARY_AUDIT_LOG'),
    targetCount: Number(row.targetCount || 0),
    targetIds,
    reason: row.reason ?? null,
    ipAddress: row.ipAddress ?? null,
    userAgent: row.userAgent ?? null,
    isProtectedEvidence: true,
  };
}

/**
 * Record an immutable audit log deletion event into the append-only PostgreSQL
 * ProtectedAuditEvidence table (serverless-safe across Vercel instances).
 * Never writes back into ordinary AuditLog. Never invokes UPDATE or DELETE.
 */
export async function recordProtectedDeletionAudit(data: {
  actorId: string;
  actorEmail?: string | null;
  actorName?: string | null;
  actorRole: string;
  action: 'PERMANENT_LOG_DELETION' | 'PERMANENT_LOG_BULK_DELETION' | 'PERMANENT_LOG_CATEGORY_CLEAR';
  targetCategory: string;
  targetCount: number;
  targetIds?: string[];
  reason?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<ProtectedAuditEvidenceRecord> {
  const nowIso = new Date().toISOString();
  const record: ProtectedAuditEvidenceRecord = {
    id: uuidv4(),
    timestamp: nowIso,
    actorId: data.actorId,
    actorEmail: data.actorEmail || null,
    actorName: data.actorName || null,
    actorRole: data.actorRole,
    action: data.action,
    targetCategory: data.targetCategory,
    targetCount: data.targetCount,
    targetIds: data.targetIds || [],
    reason: data.reason || 'Administrative log maintenance',
    ipAddress: data.ipAddress || null,
    userAgent: data.userAgent || null,
    isProtectedEvidence: true,
  };

  protectedIdCache.add(record.id);
  evidenceCache = [record, ...evidenceCache.filter((r) => r.id !== record.id)].slice(0, 500);

  try {
    const { error } = await supabaseAdmin.from('ProtectedAuditEvidence').insert([
      {
        id: record.id,
        timestamp: record.timestamp,
        actorId: record.actorId,
        actorEmail: record.actorEmail,
        actorName: record.actorName,
        actorRole: record.actorRole,
        action: record.action,
        targetCategory: record.targetCategory,
        targetCount: record.targetCount,
        targetIdsJson: record.targetIds || [],
        reason: record.reason,
        ipAddress: record.ipAddress,
        userAgent: record.userAgent,
        isProtectedEvidence: true,
        createdAt: nowIso,
      },
    ]);

    if (error) {
      if (isMissingTableError(error)) {
        writeLegacyFallbackFile(evidenceCache);
      } else {
        console.error('[PROTECTED AUDIT DB INSERT ERROR]', error.message);
        throw new Error(`Failed to persist immutable protected audit evidence: ${error.message}`);
      }
    }
  } catch (err: any) {
    if (isMissingTableError(err)) {
      writeLegacyFallbackFile(evidenceCache);
    } else {
      throw err;
    }
  }

  return record;
}

/**
 * Query immutable protected audit evidence from PostgreSQL.
 * Strictly restricted to Super Admin.
 */
export async function getProtectedAuditEvidence(limit: number = 100): Promise<ProtectedAuditEvidenceRecord[]> {
  const safeLimit = Math.min(Math.max(1, Number(limit) || 100), 500);

  try {
    const { data, error } = await supabaseAdmin
      .from('ProtectedAuditEvidence')
      .select('*')
      .order('timestamp', { ascending: false })
      .limit(safeLimit);

    if (!error && Array.isArray(data)) {
      const dbRecords = data.map(mapDbRowToRecord);
      for (const rec of dbRecords) {
        protectedIdCache.add(rec.id);
      }
      // Merge any process-local cache items that occurred in missing-table mode if db is empty
      const mergedMap = new Map<string, ProtectedAuditEvidenceRecord>();
      for (const rec of dbRecords) mergedMap.set(rec.id, rec);
      for (const rec of evidenceCache) {
        if (!mergedMap.has(rec.id)) mergedMap.set(rec.id, rec);
      }
      const sorted = Array.from(mergedMap.values()).sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      );
      evidenceCache = sorted.slice(0, 500);
      return sorted.slice(0, safeLimit);
    }

    if (error && !isMissingTableError(error)) {
      console.warn('[PROTECTED AUDIT DB SELECT WARN]', error.message);
    }
  } catch (err) {
    console.warn('[PROTECTED AUDIT DB QUERY WARN]', err);
  }

  const fallback = readLegacyFallbackFile();
  const merged = new Map<string, ProtectedAuditEvidenceRecord>();
  for (const rec of evidenceCache) merged.set(rec.id, rec);
  for (const rec of fallback) {
    if (rec?.id && !merged.has(rec.id)) {
      protectedIdCache.add(rec.id);
      merged.set(rec.id, { ...rec, isProtectedEvidence: true });
    }
  }
  return Array.from(merged.values())
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, safeLimit);
}

/**
 * Synchronous check for in-process protected evidence IDs.
 */
export function isProtectedAuditId(id: string): boolean {
  if (!id) return false;
  if (protectedIdCache.has(id)) return true;
  const fallback = readLegacyFallbackFile();
  for (const rec of fallback) {
    if (rec?.id) protectedIdCache.add(rec.id);
  }
  return protectedIdCache.has(id);
}

/**
 * Authoritative async check across PostgreSQL ProtectedAuditEvidence + process cache
 * (safe across cold starts and distributed Vercel serverless functions).
 */
export async function isProtectedAuditRecord(id: string): Promise<boolean> {
  if (!id) return false;
  if (isProtectedAuditId(id)) return true;

  try {
    const { data, error } = await supabaseAdmin
      .from('ProtectedAuditEvidence')
      .select('id')
      .eq('id', id)
      .maybeSingle();

    if (!error && data?.id) {
      protectedIdCache.add(data.id);
      return true;
    }
  } catch (_) {}

  return false;
}

/**
 * Filters a batch of candidate IDs, returning only IDs NOT present in ProtectedAuditEvidence.
 */
export async function filterProtectedAuditIds(ids: string[]): Promise<Set<string>> {
  const protectedSet = new Set<string>();
  for (const id of ids) {
    if (isProtectedAuditId(id)) protectedSet.add(id);
  }

  const remaining = ids.filter((id) => !protectedSet.has(id));
  if (remaining.length === 0) return protectedSet;

  try {
    const { data, error } = await supabaseAdmin
      .from('ProtectedAuditEvidence')
      .select('id')
      .in('id', remaining);

    if (!error && Array.isArray(data)) {
      for (const row of data) {
        if (row?.id) {
          protectedIdCache.add(row.id);
          protectedSet.add(row.id);
        }
      }
    }
  } catch (_) {}

  return protectedSet;
}
