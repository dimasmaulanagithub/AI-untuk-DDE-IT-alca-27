import type {
  AssetStatus,
  ChangelogEntry,
  DriveAsset,
  DriveFolderItem,
  DriveRevision,
  SharePermissionSummary,
} from '../types/drive';
import {
  classifyAssetType,
  createSubfolder as oauthCreateSubfolder,
  enablePublicLinkSharing as oauthEnablePublicLinkSharing,
  fetchLatestFileBlob as oauthFetchLatestFileBlob,
  fetchRevisionBlob as oauthFetchRevisionBlob,
  getFilePermissions as oauthGetFilePermissions,
  getFolderMetadata as oauthGetFolderMetadata,
  listFolderContents as oauthListFolderContents,
  listRevisions as oauthListRevisions,
  listSubfolders as oauthListSubfolders,
  parseDescriptionAndChangelog,
  restoreRevisionAsLatest as oauthRestoreRevisionAsLatest,
  serializeDescriptionWithChangelog,
  toggleRevisionKeepForever as oauthToggleRevisionKeepForever,
  trashDriveFile as oauthTrashDriveFile,
  updateAssetMetadata as oauthUpdateAssetMetadata,
  uploadAssetRevision as oauthUploadAssetRevision,
  uploadNewAsset as oauthUploadNewAsset,
} from './driveApi';

export type DriveConnection =
  | {
      mode: 'oauth';
      token: string;
    }
  | {
      mode: 'bridge';
      isServerManaged: boolean;
      bridgeUrl?: string;
      bridgeSecret?: string;
    };

export interface BridgeServerStatus {
  serverConfigured: boolean;
  hasServerSecret: boolean;
  defaultRootFolderId: string;
}

const FOLDER_MIME = 'application/vnd.google-apps.folder';

function isValidClientAppsScriptUrl(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    if (parsed.hostname !== 'script.google.com') return null;
    if (!parsed.pathname.startsWith('/macros/s/') || !parsed.pathname.endsWith('/exec')) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
}

function formatBridgeError(rawError?: string, fallback: string = 'Permintaan bridge gagal.'): string {
  const msg = rawError || fallback;
  if (/insufficient authentication scopes|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(msg)) {
    return 'Izin Google Apps Script masih read-only. Perbarui Code.gs dari tab Setup Tanpa Login, klik Run pada authorizeDriveFullAccess lalu setujui izin Drive penuh, kemudian Deploy → Manage deployments → Edit → New version → Deploy.';
  }
  return msg;
}

async function callAppsScriptDirectly<T = any>(
  execUrl: string,
  payload: Record<string, unknown>,
  secret?: string
): Promise<T> {
  // text/plain avoids CORS preflight on Google Apps Script Web Apps
  const res = await fetch(execUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      ...payload,
      ...(secret ? { secret } : {}),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) {
    throw new Error(
      formatBridgeError(data?.error, `Permintaan langsung ke Apps Script gagal (${res.status}).`)
    );
  }
  return data as T;
}

export async function fetchBridgeServerStatus(): Promise<BridgeServerStatus> {
  try {
    const res = await fetch('/api/bridge');
    if (!res.ok) {
      return {
        serverConfigured: false,
        hasServerSecret: false,
        defaultRootFolderId: '1HQZ1PI2TNm3jqSKz3e2WqMjN7p0vtEXI',
      };
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        serverConfigured: false,
        hasServerSecret: false,
        defaultRootFolderId: '1HQZ1PI2TNm3jqSKz3e2WqMjN7p0vtEXI',
      };
    }
    return await res.json();
  } catch {
    return {
      serverConfigured: false,
      hasServerSecret: false,
      defaultRootFolderId: '1HQZ1PI2TNm3jqSKz3e2WqMjN7p0vtEXI',
    };
  }
}

function buildBridgeHeaders(conn: Extract<DriveConnection, { mode: 'bridge' }>): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (!conn.isServerManaged && conn.bridgeUrl) {
    headers['X-Bridge-Url'] = conn.bridgeUrl;
  }
  if (conn.bridgeSecret) {
    headers['X-Bridge-Secret'] = conn.bridgeSecret;
  }
  return headers;
}

async function callBridge<T = any>(
  conn: Extract<DriveConnection, { mode: 'bridge' }>,
  payload: Record<string, unknown>
): Promise<T> {
  const res = await fetch('/api/bridge', {
    method: 'POST',
    headers: buildBridgeHeaders(conn),
    body: JSON.stringify(payload),
  });
  if (res.status === 413) {
    throw new Error(
      'Ukuran file terlalu besar untuk batas upload hosting gratis (maks ~3,3 MB via Bridge). Kompres file atau gunakan mode Masuk dengan Google untuk file besar.'
    );
  }
  const contentType = res.headers.get('content-type') || '';
  const isJsonResponse = contentType.includes('application/json');

  // If proxy endpoint is unavailable (404 or non-JSON 5xx) and caller supplied a validated client Apps Script URL, call it directly
  if ((res.status === 404 || (res.status >= 500 && !isJsonResponse)) && !conn.isServerManaged) {
    const directUrl = isValidClientAppsScriptUrl(conn.bridgeUrl);
    if (directUrl) {
      return callAppsScriptDirectly<T>(directUrl, payload, conn.bridgeSecret);
    }
  }
  const data = isJsonResponse ? await res.json().catch(() => ({})) : {};
  if (!res.ok || data?.error) {
    throw new Error(formatBridgeError(data?.error, `Permintaan bridge gagal (${res.status}).`));
  }
  return data as T;
}

export async function pingBridgeConnection(
  conn: Extract<DriveConnection, { mode: 'bridge' }>,
  folderId: string
): Promise<{ ok: boolean; folderName: string; requiresSecret: boolean }> {
  const res = await callBridge<{
    ok: boolean;
    folder?: { id: string; name?: string };
    requiresSecret?: boolean;
  }>(conn, { action: 'ping', folderId });

  return {
    ok: Boolean(res.ok),
    folderName: res.folder?.name || 'Gudang Desain',
    requiresSecret: Boolean(res.requiresSecret),
  };
}

function parseStatus(raw?: string): AssetStatus {
  if (raw === 'final' || raw === 'review' || raw === 'draft') return raw;
  return 'draft';
}

function mapRawFileToAsset(file: any): DriveAsset {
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

function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file untuk diunggah.'));
    reader.readAsDataURL(file);
  });
}

export async function clientGetFolderMetadata(
  folderId: string,
  conn: DriveConnection
): Promise<DriveFolderItem> {
  if (conn.mode === 'oauth') {
    return oauthGetFolderMetadata(folderId, conn.token);
  }
  const data = await callBridge<{ folder: any }>(conn, { action: 'getFolder', folderId });
  const f = data.folder || {};
  return {
    id: f.id || folderId,
    name: f.name || 'Gudang Desain',
    parents: f.parents,
    modifiedTime: f.modifiedTime,
  };
}

export async function clientListFolderContents(
  folderId: string,
  conn: DriveConnection
): Promise<{ folders: DriveFolderItem[]; assets: DriveAsset[] }> {
  if (conn.mode === 'oauth') {
    return oauthListFolderContents(folderId, conn.token);
  }
  const data = await callBridge<{ files: any[] }>(conn, { action: 'listFolder', folderId });
  const folders: DriveFolderItem[] = [];
  const assets: DriveAsset[] = [];

  for (const item of data.files || []) {
    if (item.mimeType === FOLDER_MIME) {
      folders.push({
        id: item.id,
        name: item.name,
        parents: item.parents,
        modifiedTime: item.modifiedTime,
      });
    } else {
      assets.push(mapRawFileToAsset(item));
    }
  }
  folders.sort((a, b) => a.name.localeCompare(b.name, 'id'));
  return { folders, assets };
}

export async function clientListSubfolders(
  folderId: string,
  conn: DriveConnection
): Promise<DriveFolderItem[]> {
  if (conn.mode === 'oauth') {
    return oauthListSubfolders(folderId, conn.token);
  }
  const data = await callBridge<{ folders: any[] }>(conn, { action: 'listSubfolders', folderId });
  return (data.folders || []).map((f) => ({
    id: f.id,
    name: f.name,
    parents: f.parents,
    modifiedTime: f.modifiedTime,
  }));
}

export async function clientCreateSubfolder(
  parentId: string,
  name: string,
  conn: DriveConnection
): Promise<DriveFolderItem> {
  if (conn.mode === 'oauth') {
    return oauthCreateSubfolder(parentId, name, conn.token);
  }
  const data = await callBridge<{ folder: DriveFolderItem }>(conn, {
    action: 'createSubfolder',
    parentId,
    name,
  });
  return data.folder;
}

export async function clientUploadNewAsset(params: {
  parentId: string;
  file: File;
  customFileName?: string;
  status: AssetStatus;
  note: string;
  keepForever: boolean;
  authorName?: string;
  conn: DriveConnection;
}): Promise<DriveAsset> {
  if (params.conn.mode === 'oauth') {
    return oauthUploadNewAsset({
      parentId: params.parentId,
      file: params.file,
      customFileName: params.customFileName,
      status: params.status,
      note: params.note,
      keepForever: params.keepForever,
      authorName: params.authorName,
      token: params.conn.token,
    });
  }

  if (params.file.size > 24 * 1024 * 1024) {
    throw new Error('Ukuran file melebihi batas 24 MB untuk mode Bridge Tanpa Login.');
  }

  const finalName = (params.customFileName || params.file.name).trim();
  const initialNote = params.note.trim() || 'Unggahan awal';
  const changelog: ChangelogEntry[] = [
    {
      versionLabel: 'v1',
      note: initialNote,
      status: params.status,
      timestamp: new Date().toISOString(),
      author: params.authorName || 'Tim Desain',
    },
  ];

  const base64 = await fileToBase64(params.file);
  const metadata = {
    name: finalName,
    parents: [params.parentId],
    description: serializeDescriptionWithChangelog('', changelog),
    appProperties: {
      dv_status: params.status,
      dv_latest_note: truncateAppProp(initialNote),
      dv_version_count: '1',
    },
  };

  const data = await callBridge<{ file: any }>(params.conn, {
    action: 'uploadNew',
    base64,
    mimeType: params.file.type || 'application/octet-stream',
    keepForever: params.keepForever,
    metadata,
  });

  return mapRawFileToAsset(data.file);
}

export async function clientUploadAssetRevision(params: {
  existingAsset: DriveAsset;
  file: File;
  status: AssetStatus;
  note: string;
  keepForever: boolean;
  authorName?: string;
  conn: DriveConnection;
}): Promise<DriveAsset> {
  if (params.conn.mode === 'oauth') {
    return oauthUploadAssetRevision({
      existingAsset: params.existingAsset,
      file: params.file,
      mimeType: params.file.type || params.existingAsset.mimeType,
      status: params.status,
      note: params.note,
      keepForever: params.keepForever,
      authorName: params.authorName,
      token: params.conn.token,
    });
  }

  if (params.file.size > 24 * 1024 * 1024) {
    throw new Error('Ukuran file melebihi batas 24 MB untuk mode Bridge Tanpa Login.');
  }

  let nextVersionNum = (params.existingAsset.trackedVersionCount || 1) + 1;
  try {
    const existingRevs = await clientListRevisions(params.existingAsset.id, params.conn);
    if (existingRevs.length > 0) nextVersionNum = existingRevs.length + 1;
  } catch {
    // Use tracked fallback
  }

  const cleanNote = params.note.trim() || 'Pembaruan revisi file';
  const newEntry: ChangelogEntry = {
    versionLabel: `v${nextVersionNum}`,
    note: cleanNote,
    status: params.status,
    timestamp: new Date().toISOString(),
    author: params.authorName || 'Tim Desain',
  };

  const mergedChangelog = [newEntry, ...params.existingAsset.changelog];
  const base64 = await fileToBase64(params.file);

  const metadata = {
    mimeType: params.file.type || params.existingAsset.mimeType,
    description: serializeDescriptionWithChangelog(
      params.existingAsset.plainDescription,
      mergedChangelog
    ),
    appProperties: {
      ...(params.existingAsset.appProperties || {}),
      dv_status: params.status,
      dv_latest_note: truncateAppProp(cleanNote),
      dv_version_count: String(nextVersionNum),
    },
  };

  const data = await callBridge<{ file: any }>(params.conn, {
    action: 'uploadRevision',
    fileId: params.existingAsset.id,
    base64,
    mimeType: params.file.type || params.existingAsset.mimeType,
    keepForever: params.keepForever,
    metadata,
  });

  return mapRawFileToAsset(data.file);
}

export async function clientUpdateAssetMetadata(params: {
  existingAsset: DriveAsset;
  status: AssetStatus;
  note?: string;
  authorName?: string;
  conn: DriveConnection;
}): Promise<DriveAsset> {
  if (params.conn.mode === 'oauth') {
    return oauthUpdateAssetMetadata({
      existingAsset: params.existingAsset,
      status: params.status,
      note: params.note,
      authorName: params.authorName,
      token: params.conn.token,
    });
  }

  const trimmedNote = (params.note || '').trim();
  let nextChangelog = [...params.existingAsset.changelog];
  if (trimmedNote) {
    nextChangelog = [
      {
        revisionId: params.existingAsset.headRevisionId,
        note: trimmedNote,
        status: params.status,
        timestamp: new Date().toISOString(),
        author: params.authorName || 'Tim Desain',
      },
      ...nextChangelog,
    ];
  }

  const latestNote = trimmedNote || params.existingAsset.latestNote;
  const metadata = {
    description: serializeDescriptionWithChangelog(
      params.existingAsset.plainDescription,
      nextChangelog
    ),
    appProperties: {
      ...(params.existingAsset.appProperties || {}),
      dv_status: params.status,
      dv_latest_note: truncateAppProp(latestNote),
    },
  };

  const data = await callBridge<{ file: any }>(params.conn, {
    action: 'updateMetadata',
    fileId: params.existingAsset.id,
    metadata,
  });

  return mapRawFileToAsset(data.file);
}

export async function clientListRevisions(
  fileId: string,
  conn: DriveConnection,
  changelog: ChangelogEntry[] = []
): Promise<DriveRevision[]> {
  if (conn.mode === 'oauth') {
    return oauthListRevisions(fileId, conn.token, changelog);
  }

  const data = await callBridge<{ revisions: any[] }>(conn, {
    action: 'listRevisions',
    fileId,
  });

  const rawRevisions = [...(data.revisions || [])];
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
    const matched = byRevId.get(rev.id) || byVersionLabel.get(`v${versionNumber}`);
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

  return mapped.reverse();
}

export async function clientToggleRevisionKeepForever(
  fileId: string,
  revisionId: string,
  keepForever: boolean,
  conn: DriveConnection
): Promise<void> {
  if (conn.mode === 'oauth') {
    return oauthToggleRevisionKeepForever(fileId, revisionId, keepForever, conn.token);
  }
  await callBridge(conn, {
    action: 'toggleKeepForever',
    fileId,
    revisionId,
    keepForever,
  });
}

export async function clientFetchLatestFileBlob(
  fileId: string,
  conn: DriveConnection,
  filename?: string
): Promise<Blob> {
  if (conn.mode === 'oauth') {
    return oauthFetchLatestFileBlob(fileId, conn.token);
  }
  const res = await fetch('/api/bridge?binary=1', {
    method: 'POST',
    headers: buildBridgeHeaders(conn),
    body: JSON.stringify({ fileId, filename, responseMode: 'binary' }),
  });
  const isJsonResponse = (res.headers.get('content-type') || '').includes('application/json');
  if ((res.status === 404 || (res.status >= 500 && !isJsonResponse)) && !conn.isServerManaged) {
    const directUrl = isValidClientAppsScriptUrl(conn.bridgeUrl);
    if (directUrl) {
      const data = await callAppsScriptDirectly<{ base64?: string; mimeType?: string }>(
        directUrl,
        { action: 'downloadFile', fileId },
        conn.bridgeSecret
      );
      if (!data.base64) throw new Error('File tidak dapat diunduh dari Bridge.');
      return base64ToBlob(data.base64, data.mimeType || 'application/octet-stream');
    }
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || 'Gagal mengunduh file dari Bridge.');
  }
  return res.blob();
}

export async function clientFetchRevisionBlob(
  fileId: string,
  revisionId: string,
  conn: DriveConnection
): Promise<Blob> {
  if (conn.mode === 'oauth') {
    return oauthFetchRevisionBlob(fileId, revisionId, conn.token);
  }
  const res = await fetch('/api/bridge?binary=1', {
    method: 'POST',
    headers: buildBridgeHeaders(conn),
    body: JSON.stringify({ fileId, revisionId, responseMode: 'binary' }),
  });
  const isJsonResponse = (res.headers.get('content-type') || '').includes('application/json');
  if ((res.status === 404 || (res.status >= 500 && !isJsonResponse)) && !conn.isServerManaged) {
    const directUrl = isValidClientAppsScriptUrl(conn.bridgeUrl);
    if (directUrl) {
      const data = await callAppsScriptDirectly<{ base64?: string; mimeType?: string }>(
        directUrl,
        { action: 'downloadRevision', fileId, revisionId },
        conn.bridgeSecret
      );
      if (!data.base64) throw new Error('Revisi tidak dapat diunduh dari Bridge.');
      return base64ToBlob(data.base64, data.mimeType || 'application/octet-stream');
    }
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || 'Gagal mengunduh revisi dari Bridge.');
  }
  return res.blob();
}

export async function clientRestoreRevisionAsLatest(params: {
  existingAsset: DriveAsset;
  revision: DriveRevision;
  authorName?: string;
  conn: DriveConnection;
}): Promise<DriveAsset> {
  if (params.conn.mode === 'oauth') {
    return oauthRestoreRevisionAsLatest({
      existingAsset: params.existingAsset,
      revision: params.revision,
      authorName: params.authorName,
      token: params.conn.token,
    });
  }

  let nextVersionNum = (params.existingAsset.trackedVersionCount || 1) + 1;
  try {
    const existingRevs = await clientListRevisions(params.existingAsset.id, params.conn);
    if (existingRevs.length > 0) nextVersionNum = existingRevs.length + 1;
  } catch {
    // Fallback
  }

  const restoreNote = `Dipulihkan dari versi v${params.revision.versionNumber}`;
  const mergedChangelog: ChangelogEntry[] = [
    {
      versionLabel: `v${nextVersionNum}`,
      note: restoreNote,
      status: params.existingAsset.status,
      timestamp: new Date().toISOString(),
      author: params.authorName || 'Tim Desain',
    },
    ...params.existingAsset.changelog,
  ];

  const metadata = {
    mimeType: params.revision.mimeType || params.existingAsset.mimeType,
    description: serializeDescriptionWithChangelog(
      params.existingAsset.plainDescription,
      mergedChangelog
    ),
    appProperties: {
      ...(params.existingAsset.appProperties || {}),
      dv_status: params.existingAsset.status,
      dv_latest_note: truncateAppProp(restoreNote),
      dv_version_count: String(nextVersionNum),
    },
  };

  const data = await callBridge<{ file: any }>(params.conn, {
    action: 'restoreRevision',
    fileId: params.existingAsset.id,
    revisionId: params.revision.id,
    mimeType: params.revision.mimeType || params.existingAsset.mimeType,
    metadata,
  });

  return mapRawFileToAsset(data.file);
}

export async function clientTrashDriveFile(
  fileId: string,
  conn: DriveConnection
): Promise<void> {
  if (conn.mode === 'oauth') {
    return oauthTrashDriveFile(fileId, conn.token);
  }
  await callBridge(conn, { action: 'trashFile', fileId });
}

export async function clientGetFilePermissions(
  fileId: string,
  conn: DriveConnection
): Promise<SharePermissionSummary> {
  if (conn.mode === 'oauth') {
    return oauthGetFilePermissions(fileId, conn.token);
  }
  const data = await callBridge<{ permissions: any[] }>(conn, {
    action: 'getPermissions',
    fileId,
  });
  const perms = data.permissions || [];
  const anyone = perms.find((p) => p.type === 'anyone');
  return {
    isAnyoneReader: Boolean(anyone),
    anyonePermissionId: anyone?.id,
    totalPermissions: perms.length,
  };
}

export async function clientEnablePublicLinkSharing(
  fileId: string,
  conn: DriveConnection
): Promise<void> {
  if (conn.mode === 'oauth') {
    return oauthEnablePublicLinkSharing(fileId, conn.token);
  }
  await callBridge(conn, { action: 'enablePublicLink', fileId });
}
