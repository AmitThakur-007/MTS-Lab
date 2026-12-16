import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { supabaseAdmin } from '../config/supabase';
import { isLocalSnapshotEnabled } from '../utils/localSnapshot';
import { normalizeCloudinaryUrl } from './cloudinaryService';

export type CanonicalLeadershipKey = 'ceo' | 'founder' | 'technical-head';

export const LEADERSHIP_DEFAULT_PHOTOS: Record<CanonicalLeadershipKey, string> = {
  ceo: '/images/team/sabita-thakur.jpg',
  founder: '/images/team/manish-sharma.jpg',
  'technical-head': '/images/team/amit-sharma.jpg',
};

export const LEADERSHIP_TARGETS: Record<
  string,
  { canonicalKey: CanonicalLeadershipKey; filename: string; roleLabel: string }
> = {
  ceo: { canonicalKey: 'ceo', filename: 'sabita-thakur.jpg', roleLabel: 'CEO' },
  'sabita-thakur': { canonicalKey: 'ceo', filename: 'sabita-thakur.jpg', roleLabel: 'CEO' },
  sabita: { canonicalKey: 'ceo', filename: 'sabita-thakur.jpg', roleLabel: 'CEO' },
  founder: { canonicalKey: 'founder', filename: 'manish-sharma.jpg', roleLabel: 'Founder' },
  'manish-sharma': { canonicalKey: 'founder', filename: 'manish-sharma.jpg', roleLabel: 'Founder' },
  manish: { canonicalKey: 'founder', filename: 'manish-sharma.jpg', roleLabel: 'Founder' },
  'technical-head': { canonicalKey: 'technical-head', filename: 'amit-sharma.jpg', roleLabel: 'Technical Head' },
  technical_head: { canonicalKey: 'technical-head', filename: 'amit-sharma.jpg', roleLabel: 'Technical Head' },
  technicalhead: { canonicalKey: 'technical-head', filename: 'amit-sharma.jpg', roleLabel: 'Technical Head' },
  'amit-sharma': { canonicalKey: 'technical-head', filename: 'amit-sharma.jpg', roleLabel: 'Technical Head' },
  amit: { canonicalKey: 'technical-head', filename: 'amit-sharma.jpg', roleLabel: 'Technical Head' },
};

const DATA_DIR = path.join(process.cwd(), 'data');
const LOCAL_FILE = path.join(DATA_DIR, 'leadership_photos.json');

let memoryOverrides: Partial<Record<CanonicalLeadershipKey, string>> = {};

function normalizePhotoUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  return normalizeCloudinaryUrl(trimmed);
}

function readLocalOverrides(): Partial<Record<CanonicalLeadershipKey, string>> {
  if (!isLocalSnapshotEnabled()) return {};
  try {
    if (fs.existsSync(LOCAL_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(LOCAL_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        const result: Partial<Record<CanonicalLeadershipKey, string>> = {};
        for (const key of ['ceo', 'founder', 'technical-head'] as CanonicalLeadershipKey[]) {
          const val = normalizePhotoUrl(parsed[key]);
          if (val) result[key] = val;
        }
        return result;
      }
    }
  } catch {
    // Non-fatal local dev cache miss
  }
  return {};
}

function writeLocalOverrides(overrides: Partial<Record<CanonicalLeadershipKey, string>>): void {
  if (!isLocalSnapshotEnabled()) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${LOCAL_FILE}.tmp.${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(overrides, null, 2), 'utf8');
    fs.renameSync(tmp, LOCAL_FILE);
  } catch {
    // Non-fatal in local dev
  }
}

export async function saveLeadershipPhotoOverride(params: {
  canonicalKey: CanonicalLeadershipKey;
  url: string;
  publicId?: string | null;
  storageProvider: 'CLOUDINARY' | 'LOCAL_STORAGE';
  bytes: number;
  format?: string | null;
  uploadedById?: string | null;
  uploadedByName?: string | null;
}): Promise<void> {
  const cleanUrl = normalizePhotoUrl(params.url);
  if (!cleanUrl) return;

  memoryOverrides = {
    ...memoryOverrides,
    [params.canonicalKey]: cleanUrl,
  };

  if (isLocalSnapshotEnabled()) {
    const merged = { ...readLocalOverrides(), ...memoryOverrides };
    writeLocalOverrides(merged);
  }

  const nowIso = new Date().toISOString();
  try {
    await supabaseAdmin.from('UploadedDocument').insert({
      id: crypto.randomUUID(),
      docType: 'LEADERSHIP_PHOTO',
      referenceNumber: params.canonicalKey,
      url: cleanUrl,
      secureUrl: cleanUrl,
      publicId: params.publicId || null,
      storageProvider: params.storageProvider,
      bytes: params.bytes || 0,
      format: params.format || 'jpg',
      resourceType: 'image',
      metadataJson: {
        canonicalKey: params.canonicalKey,
        url: cleanUrl,
        storageProvider: params.storageProvider,
        updatedAt: nowIso,
      },
      uploadedById: params.uploadedById || null,
      uploadedByName: params.uploadedByName || null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  } catch {
    // AuditLog written by route handler still provides fallback
  }
}

export async function getLeadershipPhotoOverrides(): Promise<{
  overrides: Partial<Record<CanonicalLeadershipKey, string>>;
  photos: Record<CanonicalLeadershipKey, string>;
}> {
  const overrides: Partial<Record<CanonicalLeadershipKey, string>> = {};

  // 1. Primary durable lookup from UploadedDocument table
  try {
    const { data, error } = await supabaseAdmin
      .from('UploadedDocument')
      .select('referenceNumber, secureUrl, url, createdAt')
      .eq('docType', 'LEADERSHIP_PHOTO')
      .order('createdAt', { ascending: false })
      .limit(20);

    if (!error && Array.isArray(data)) {
      for (const row of data) {
        const mapped = LEADERSHIP_TARGETS[String(row?.referenceNumber || '').toLowerCase().trim()];
        if (!mapped) continue;
        if (overrides[mapped.canonicalKey]) continue;
        const url = normalizePhotoUrl(row?.secureUrl || row?.url);
        if (url) {
          overrides[mapped.canonicalKey] = url;
        }
      }
    }
  } catch {
    // Fall through to AuditLog fallback
  }

  // 2. Fallback lookup from AuditLog entries if any key is missing
  if (
    !overrides.ceo ||
    !overrides.founder ||
    !overrides['technical-head']
  ) {
    try {
      const { data: logs, error: logErr } = await supabaseAdmin
        .from('AuditLog')
        .select('resourceId, details, createdAt')
        .eq('resource', 'LeadershipTeam')
        .eq('action', 'UPDATE_LEADERSHIP_PHOTO')
        .order('createdAt', { ascending: false })
        .limit(20);

      if (!logErr && Array.isArray(logs)) {
        for (const row of logs) {
          let detailsObj: any = {};
          try {
            detailsObj =
              typeof row?.details === 'string'
                ? JSON.parse(row.details)
                : row?.details || {};
          } catch {
            detailsObj = {};
          }
          const rawTarget = String(
            detailsObj?.canonicalKey || row?.resourceId || detailsObj?.target || ''
          )
            .toLowerCase()
            .trim();
          const mapped = LEADERSHIP_TARGETS[rawTarget];
          if (!mapped || overrides[mapped.canonicalKey]) continue;
          const url = normalizePhotoUrl(detailsObj?.url || detailsObj?.secureUrl);
          if (url) {
            overrides[mapped.canonicalKey] = url;
          }
        }
      }
    } catch {
      // Non-fatal fallback miss
    }
  }

  // 3. Local dev file fallback + memory overrides (local/dev only for file)
  if (isLocalSnapshotEnabled()) {
    const local = readLocalOverrides();
    for (const key of ['ceo', 'founder', 'technical-head'] as CanonicalLeadershipKey[]) {
      if (!overrides[key] && local[key]) {
        overrides[key] = local[key];
      }
    }
  }

  for (const key of ['ceo', 'founder', 'technical-head'] as CanonicalLeadershipKey[]) {
    if (!overrides[key] && memoryOverrides[key]) {
      overrides[key] = memoryOverrides[key];
    }
  }

  const photos: Record<CanonicalLeadershipKey, string> = {
    ceo: overrides.ceo || LEADERSHIP_DEFAULT_PHOTOS.ceo,
    founder: overrides.founder || LEADERSHIP_DEFAULT_PHOTOS.founder,
    'technical-head': overrides['technical-head'] || LEADERSHIP_DEFAULT_PHOTOS['technical-head'],
  };

  return { overrides, photos };
}

export function resetLeadershipPhotoCacheForTest(): void {
  memoryOverrides = {};
}
