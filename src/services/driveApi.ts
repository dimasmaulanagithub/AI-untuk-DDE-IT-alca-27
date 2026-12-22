import type {
  AssetStatus,
  AssetTypeCategory,
  ChangelogEntry,
  DriveAsset,
  DriveFolderItem,
  DriveRevision,
  SharePermissionSummary,
} from '../types/drive';

export const DEFAULT_ROOT_FOLDER_ID = '1HQZ1PI2TNm3jqSKz3e2WqMjN7p0vtEXI';
export const DEFAULT_ROOT_FOLDER_URL =
  'https://drive.google.com/drive/folders/1HQZ1PI2TNm3jqSKz3e2WqMjN7p0vtEXI';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const CHANGELOG_START = '---GD_CHANGELOG_START---';
const CHANGELOG_END = '---GD_CHANGELOG_END---';

export class DriveAuthError extends Error {
  constructor(message = 'Sesi Google Drive telah berakhir. Silakan masuk kembali.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export class DriveApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
  }
}

export function extractFolderIdFromInput(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Match /folders/<ID>
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (folderMatch?.[1]) return folderMatch[1];

  // Match ?id=<ID> or &id=<ID>
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (idParamMatch?.[1]) return idParamMatch[1];

  // Raw Drive ID
  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export function normalizeAssetBaseName(filename: string): string {
  const lastDot = filename.lastIndexOf('.');
  const rawBase = lastDot > 0 ? filename.slice(0, lastDot) : filename;
  return rawBase
    .toLowerCase()
    // Strip common duplicate / version suffixes like _v2, -rev3, _final, (1), copy
    .replace(/\s*\(\d+\)\s*$/g, '')
    .replace(/([_\-\s]+(v|ver|version|rev|revisi|final|fix|fixed|copy|salinan)\s*\d*)+$/gi, '')
    .replace(/[_\-\s]+$/g, '')
    .trim();
}

export function getFileExtension(filename: string): string {
  const lastDot = filename.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === filename.length - 1) return '';
  return filename.slice(lastDot + 1).toLowerCase();
}

export function classifyAssetType(
  mimeType: string,
  filename: string
): {
  category: Exclude<AssetTypeCategory, 'all'>;
  isImage: boolean;
  isPdf: boolean;
  isVisualComparable: boolean;
} {
  const ext = getFileExtension(filename);
  const lowerMime = (mimeType || '').toLowerCase();

  const isSvg = lowerMime === 'image/svg+xml' || ext === 'svg';
  const isRasterImage =
    (lowerMime.startsWith('image/') && !isSvg && lowerMime !== 'image/vnd.adobe.photoshop') ||
    ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'bmp'].includes(ext);
  const isPdf = lowerMime === 'application/pdf' || ext === 'pdf';
  const isVector = isSvg || ['ai', 'eps', 'cdr', 'afdesign'].includes(ext);
  const isSource =
    lowerMime === 'image/vnd.adobe.photoshop' ||
    ['psd', 'psb', 'fig', 'sketch', 'xd', 'indd', 'afphoto', 'blend', 'c4d'].includes(ext);

  if (isSvg) {
    return { category: 'vector', isImage: true, isPdf: false, isVisualComparable: true };
  }
  if (isRasterImage) {
    return { category: 'image', isImage: true, isPdf: false, isVisualComparable: true };
  }
  if (isPdf) {
    return { category: 'pdf', isImage: false, isPdf: true, isVisualComparable: true };
  }
  if (isVector) {
    return { category: 'vector', isImage: false, isPdf: false, isVisualComparable: false };
  }
  if (isSource) {
    return { category: 'source', isImage: false, isPdf: false, isVisualComparable: false };
  }
  return { category: 'other', isImage: false, isPdf: false, isVisualComparable: false };
}

export function parseDescriptionAndChangelog(description?: string): {
  plainDescription: string;
  changelog: ChangelogEntry[];
} {
  if (!description) {
    return { plainDescription: '', changelog: [] };
  }
  const startIdx = description.indexOf(CHANGELOG_START);
  const endIdx = description.indexOf(CHANGELOG_END);
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return { plainDescription: description.trim(), changelog: [] };
  }

  const plainDescription = (
    description.slice(0, startIdx) + description.slice(endIdx + CHANGELOG_END.length)
  ).trim();

  const jsonRaw = description.slice(startIdx + CHANGELOG_START.length, endIdx).trim();
  try {
    const parsed = JSON.parse(jsonRaw);
    if (Array.isArray(parsed)) {
      return { plainDescription, changelog: parsed };
    }
  } catch {
    // Ignore malformed embedded changelog block
  }

  return { plainDescription, changelog: [] };
}

export function serializeDescriptionWithChangelog(
  plainDescription: string,
  changelog: ChangelogEntry[]
): string {
  // Keep recent 40 changelog entries so description remains concise
  const trimmed = changelog.slice(0, 40);
  const block = `${CHANGELOG_START}\n${JSON.stringify(trimmed)}\n${CHANGELOG_END}`;
  return plainDescription.trim() ? `${plainDescription.trim()}\n\n${block}` : block;
}

function parseStatus(raw?: string): AssetStatus {
  if (raw === 'final' || raw === 'review' || raw === 'draft') {
    return raw;
  }
  return 'draft';
}

function mapDriveFileToAsset(file: any): DriveAsset {
  const appProps = (file.appProperties || {}) as Record<string, string>;
  const { plainDescription, changelog } = parseDescriptionAndChangelog(file.description);
  const status = parseStatus(appProps.dv_status);
  const latestNote = appProps.dv_latest_note || changelog[0]?.note || '';
  const trackedVersionCount = appProps.dv_version_count
    ? Number.parseInt(appProps.dv_version_count, 10)
    : undefined;
  const typeInfo = classifyAssetType(file.mimeType || '', file.name || '');

  return {
    id: file.id,
    name: file.name,
    mimeType: file.mimeType || 'application/octet-stream',
    size: file.size ? Number.parseInt(file.size, 10) : 0,
    modifiedTime: file.modifiedTime || new Date().toISOString(),
    createdTime: file.createdTime,
    thumbnailLink: file.thumbnailLink,
    webViewLink: file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`,
    webContentLink: file.webContentLink,
    iconLink: file.iconLink,
    parents: file.parents,
    version: file.version,
    headRevisionId: file.headRevisionId,
    lastModifyingUser: file.lastModifyingUser,
    status,
    latestNote,
    changelog,
    plainDescription,
    trackedVersionCount: Number.isFinite(trackedVersionCount) ? trackedVersionCount : undefined,
    appProperties: appProps,
    ...typeInfo,
  };
}

async function driveFetch(
  url: string,
  token: string,
  options: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    throw new DriveAuthError();
  }

  if (!response.ok) {
    let errorMessage = `Permintaan Google Drive gagal (${response.status})`;
    try {
      const errorJson = await response.json();
      if (errorJson?.error?.message) {
        errorMessage = errorJson.error.message;
      }
    } catch {
      // Keep default message
    }
    throw new DriveApiError(errorMessage, response.status);
  }

  return response;
}

const FILE_FIELDS =
  'id,name,mimeType,size,modifiedTime,createdTime,thumbnailLink,webViewLink,webContentLink,iconLink,parents,version,headRevisionId,description,appProperties,lastModifyingUser(displayName,emailAddress,photoLink)';

export async function getFolderMetadata(
  folderId: string,
  token: string
): Promise<DriveFolderItem> {
  const params = new URLSearchParams({
    fields: 'id,name,parents,modifiedTime,mimeType',
    supportsAllDrives: 'true',
  });
  const res = await driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(folderId)}?${params}`, token);
  const data = await res.json();
  if (data.mimeType && data.mimeType !== FOLDER_MIME) {
    throw new DriveApiError('ID yang dimasukkan bukan merupakan folder Google Drive.', 400);
  }
  return {
    id: data.id,
    name: data.name || 'Gudang Desain',
    parents: data.parents,
    modifiedTime: data.modifiedTime,
  };
}

export async function listFolderContents(
  folderId: string,
  token: string
): Promise<{ folders: DriveFolderItem[]; assets: DriveAsset[] }> {
  const q = `'${folderId.replace(/'/g, "\\'")}' in parents and trashed = false`;
  const params = new URLSearchParams({
    q,
    pageSize: '200',
    orderBy: 'folder,modifiedTime desc',
    fields: `files(${FILE_FIELDS})`,
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const res = await driveFetch(`${DRIVE_API_BASE}/files?${params}`, token);
  const data = await res.json();
  const rawFiles: any[] = data.files || [];

  const folders: DriveFolderItem[] = [];
  const assets: DriveAsset[] = [];

  for (const item of rawFiles) {
    if (item.mimeType === FOLDER_MIME) {
      folders.push({
        id: item.id,
        name: item.name,
        parents: item.parents,
        modifiedTime: item.modifiedTime,
      });
    } else {
      assets.push(mapDriveFileToAsset(item));
    }
  }

  folders.sort((a, b) => a.name.localeCompare(b.name, 'id'));
  return { folders, assets };
}

export async function listSubfolders(
  folderId: string,
  token: string
): Promise<DriveFolderItem[]> {
  const q = `'${folderId.replace(/'/g, "\\'")}' in parents and mimeType = '${FOLDER_MIME}' and trashed = false`;
  const params = new URLSearchParams({
    q,
    pageSize: '100',
    orderBy: 'name',
    fields: 'files(id,name,parents,modifiedTime)',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  const res = await driveFetch(`${DRIVE_API_BASE}/files?${params}`, token);
  const data = await res.json();
  return (data.files || []).map((f: any) => ({
    id: f.id,
    name: f.name,
    parents: f.parents,
    modifiedTime: f.modifiedTime,
  }));
}

export async function createSubfolder(
  parentId: string,
  name: string,
  token: string
): Promise<DriveFolderItem> {
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files?fields=id,name,parents,modifiedTime&supportsAllDrives=true`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.trim(),
        mimeType: FOLDER_MIME,
        parents: [parentId],
      }),
    }
  );
  return res.json();
}

function buildMultipartBody(
  metadata: Record<string, unknown>,
  file: Blob,
  mimeType: string
): { body: Blob; boundary: string } {
  const boundary = `gd_boundary_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const metadataPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType || 'application/octet-stream'}\r\n\r\n`;
  const closing = `\r\n--${boundary}--`;
  const body = new Blob([metadataPart, file, closing], {
    type: `multipart/related; boundary=${boundary}`,
  });
  return { body, boundary };
}

function truncateAppProp(value: string, maxBytes = 90): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  const encoder = new TextEncoder();
  let result = '';
  for (const ch of trimmed) {
    if (encoder.encode(result + ch).length > maxBytes) {
      return result.trimEnd() + '…';
    }
    result += ch;
  }
  return result;
}

export async function uploadNewAsset(params: {
  parentId: string;
  file: File;
  customFileName?: string;
  status: AssetStatus;
  note: string;
  keepForever: boolean;
  authorName?: string;
  token: string;
}): Promise<DriveAsset> {
  const { parentId, file, customFileName, status, note, keepForever, authorName, token } = params;
  const finalName = (customFileName || file.name).trim();
  const nowIso = new Date().toISOString();
  const initialNote = note.trim() || 'Unggahan awal';

  const changelog: ChangelogEntry[] = [
    {
      versionLabel: 'v1',
      note: initialNote,
      status,
      timestamp: nowIso,
      author: authorName,
    },
  ];

  const metadata = {
    name: finalName,
    parents: [parentId],
    description: serializeDescriptionWithChangelog('', changelog),
    appProperties: {
      dv_status: status,
      dv_latest_note: truncateAppProp(initialNote),
      dv_version_count: '1',
    },
  };

  const { body, boundary } = buildMultipartBody(
    metadata,
    file,
    file.type || 'application/octet-stream'
  );

  const query = new URLSearchParams({
    uploadType: 'multipart',
    keepRevisionForever: String(keepForever),
    fields: FILE_FIELDS,
    supportsAllDrives: 'true',
  });

  const res = await driveFetch(`${DRIVE_UPLOAD_BASE}/files?${query}`, token, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });

  const created = mapDriveFileToAsset(await res.json());

  // Tag first changelog entry with headRevisionId if available
  if (created.headRevisionId) {
    const updatedChangelog: ChangelogEntry[] = [
      { ...changelog[0], revisionId: created.headRevisionId },
    ];
    try {
      await driveFetch(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(created.id)}?fields=id&supportsAllDrives=true`,
        token,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            description: serializeDescriptionWithChangelog('', updatedChangelog),
          }),
        }
      );
      created.changelog = updatedChangelog;
    } catch {
      // Non-blocking enrichment
    }
  }

  return created;
}

export async function uploadAssetRevision(params: {
  existingAsset: DriveAsset;
  file: Blob;
  mimeType?: string;
  status: AssetStatus;
  note: string;
  keepForever: boolean;
  authorName?: string;
  token: string;
}): Promise<DriveAsset> {
  const { existingAsset, file, mimeType, status, note, keepForever, authorName, token } = params;
  const nowIso = new Date().toISOString();
  const cleanNote = note.trim() || 'Pembaruan revisi file';

  // Fetch actual revisions count to compute accurate next version label
  let nextVersionNum = (existingAsset.trackedVersionCount || 1) + 1;
  try {
    const existingRevs = await listRevisions(existingAsset.id, token);
    if (existingRevs.length > 0) {
      nextVersionNum = existingRevs.length + 1;
    }
  } catch {
    // Fall back to tracked count
  }

  const newEntry: ChangelogEntry = {
    versionLabel: `v${nextVersionNum}`,
    note: cleanNote,
    status,
    timestamp: nowIso,
    author: authorName,
  };

  const mergedChangelog = [newEntry, ...existingAsset.changelog];

  // Note: Do NOT change `name` so the clean filename stays untouched!
  const metadata = {
    mimeType: mimeType || existingAsset.mimeType,
    description: serializeDescriptionWithChangelog(existingAsset.plainDescription, mergedChangelog),
    appProperties: {
      ...(existingAsset.appProperties || {}),
      dv_status: status,
      dv_latest_note: truncateAppProp(cleanNote),
      dv_version_count: String(nextVersionNum),
    },
  };

  const { body, boundary } = buildMultipartBody(
    metadata,
    file,
    mimeType || existingAsset.mimeType || 'application/octet-stream'
  );

  const query = new URLSearchParams({
    uploadType: 'multipart',
    keepRevisionForever: String(keepForever),
    fields: FILE_FIELDS,
    supportsAllDrives: 'true',
  });

  const res = await driveFetch(
    `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(existingAsset.id)}?${query}`,
    token,
    {
      method: 'PATCH',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    }
  );

  const updated = mapDriveFileToAsset(await res.json());

  // Attach the newly created headRevisionId to the changelog entry for accurate revision matching
  if (updated.headRevisionId) {
    const taggedChangelog: ChangelogEntry[] = [
      { ...newEntry, revisionId: updated.headRevisionId },
      ...existingAsset.changelog,
    ];
    try {
      await driveFetch(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(updated.id)}?fields=id&supportsAllDrives=true`,
        token,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            description: serializeDescriptionWithChangelog(
              existingAsset.plainDescription,
              taggedChangelog
            ),
          }),
        }
      );
      updated.changelog = taggedChangelog;
    } catch {
      // Non-blocking
    }
  }

  return updated;
}

export async function updateAssetMetadata(params: {
  existingAsset: DriveAsset;
  status: AssetStatus;
  note?: string;
  authorName?: string;
  token: string;
}): Promise<DriveAsset> {
  const { existingAsset, status, note, authorName, token } = params;
  const trimmedNote = (note || '').trim();
  let nextChangelog = [...existingAsset.changelog];

  if (trimmedNote) {
    nextChangelog = [
      {
        revisionId: existingAsset.headRevisionId,
        note: trimmedNote,
        status,
        timestamp: new Date().toISOString(),
        author: authorName,
      },
      ...nextChangelog,
    ];
  }

  const latestNote = trimmedNote || existingAsset.latestNote;

  const query = new URLSearchParams({
    fields: FILE_FIELDS,
    supportsAllDrives: 'true',
  });

  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(existingAsset.id)}?${query}`,
    token,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        description: serializeDescriptionWithChangelog(
          existingAsset.plainDescription,
          nextChangelog
        ),
        appProperties: {
          ...(existingAsset.appProperties || {}),
          dv_status: status,
          dv_latest_note: truncateAppProp(latestNote),
        },
      }),
    }
  );

  return mapDriveFileToAsset(await res.json());
}

export async function listRevisions(
  fileId: string,
  token: string,
  changelog: ChangelogEntry[] = []
): Promise<DriveRevision[]> {
  const params = new URLSearchParams({
    pageSize: '100',
    fields:
      'revisions(id,mimeType,modifiedTime,keepForever,size,originalFilename,lastModifyingUser(displayName,emailAddress))',
  });
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/revisions?${params}`,
    token
  );
  const data = await res.json();
  const rawRevisions: any[] = data.revisions || [];

  // Sort oldest -> newest to assign stable v1, v2, v3... numbering
  rawRevisions.sort(
    (a, b) => new Date(a.modifiedTime).getTime() - new Date(b.modifiedTime).getTime()
  );

  const byRevId = new Map<string, ChangelogEntry>();
  const byVersionLabel = new Map<string, ChangelogEntry>();
  for (const entry of changelog) {
    if (entry.revisionId && !byRevId.has(entry.revisionId)) {
      byRevId.set(entry.revisionId, entry);
    }
    if (entry.versionLabel && !byVersionLabel.has(entry.versionLabel)) {
      byVersionLabel.set(entry.versionLabel, entry);
    }
  }

  const mapped: DriveRevision[] = rawRevisions.map((rev, idx) => {
    const versionNumber = idx + 1;
    const matched =
      byRevId.get(rev.id) || byVersionLabel.get(`v${versionNumber}`);
    return {
      id: rev.id,
      versionNumber,
      mimeType: rev.mimeType || 'application/octet-stream',
      modifiedTime: rev.modifiedTime,
      size: rev.size ? Number.parseInt(rev.size, 10) : 0,
      keepForever: Boolean(rev.keepForever),
      originalFilename: rev.originalFilename,
      lastModifyingUser: rev.lastModifyingUser,
      note: matched?.note,
      status: matched?.status,
    };
  });

  // Return newest first for UI timeline
  return mapped.reverse();
}

export async function toggleRevisionKeepForever(
  fileId: string,
  revisionId: string,
  keepForever: boolean,
  token: string
): Promise<void> {
  await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/revisions/${encodeURIComponent(revisionId)}`,
    token,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keepForever }),
    }
  );
}

export async function fetchRevisionBlob(
  fileId: string,
  revisionId: string,
  token: string
): Promise<Blob> {
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/revisions/${encodeURIComponent(revisionId)}?alt=media`,
    token
  );
  return res.blob();
}

export async function fetchLatestFileBlob(fileId: string, token: string): Promise<Blob> {
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    token
  );
  return res.blob();
}

export async function restoreRevisionAsLatest(params: {
  existingAsset: DriveAsset;
  revision: DriveRevision;
  authorName?: string;
  token: string;
}): Promise<DriveAsset> {
  const { existingAsset, revision, authorName, token } = params;
  const blob = await fetchRevisionBlob(existingAsset.id, revision.id, token);
  return uploadAssetRevision({
    existingAsset,
    file: blob,
    mimeType: revision.mimeType || existingAsset.mimeType,
    status: existingAsset.status,
    note: `Dipulihkan dari versi v${revision.versionNumber}`,
    keepForever: true,
    authorName,
    token,
  });
}

export async function trashDriveFile(fileId: string, token: string): Promise<void> {
  await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
    token,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    }
  );
}

export async function getFilePermissions(
  fileId: string,
  token: string
): Promise<SharePermissionSummary> {
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/permissions?fields=permissions(id,type,role)&supportsAllDrives=true`,
    token
  );
  const data = await res.json();
  const perms: any[] = data.permissions || [];
  const anyonePerm = perms.find((p) => p.type === 'anyone');
  return {
    isAnyoneReader: Boolean(anyonePerm),
    anyonePermissionId: anyonePerm?.id,
    totalPermissions: perms.length,
  };
}

export async function enablePublicLinkSharing(
  fileId: string,
  token: string
): Promise<void> {
  await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/permissions?supportsAllDrives=true`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'reader',
        type: 'anyone',
      }),
    }
  );
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx++;
  }
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function formatTimestamp(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function statusLabel(status: AssetStatus): string {
  switch (status) {
    case 'final':
      return 'Final';
    case 'review':
      return 'Revisi';
    default:
      return 'Draft';
  }
}

export function typeCategoryLabel(category: AssetTypeCategory): string {
  switch (category) {
    case 'all':
      return 'Semua Tipe';
    case 'image':
      return 'Gambar';
    case 'vector':
      return 'Vektor & SVG';
    case 'pdf':
      return 'PDF';
    case 'source':
      return 'Desain Sumber';
    default:
      return 'Lainnya';
  }
}
