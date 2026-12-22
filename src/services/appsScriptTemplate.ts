import { DEFAULT_ROOT_FOLDER_ID } from './driveApi';

export function buildAppsScriptCode(
  rootFolderId: string = DEFAULT_ROOT_FOLDER_ID,
  optionalWritePin: string = ''
): string {
  const safeFolderId = rootFolderId.replace(/[^a-zA-Z0-9_-]/g, '') || DEFAULT_ROOT_FOLDER_ID;
  const safeSecret = optionalWritePin.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

  return `/**
 * Gudang Desain — Google Drive Bridge (Tanpa Login Google untuk Anggota & Desainer)
 * 1. Tempel seluruh kode ini ke https://script.google.com (Code.gs) lalu Simpan (Ctrl+S).
 * 2. Pilih fungsi "authorizeDriveFullAccess" di toolbar atas -> klik Run -> Review permissions -> Allow.
 *    (Langkah ini wajib agar izin penuh baca & tulis Google Drive aktif, bukan hanya read-only.)
 * 3. Deploy -> New deployment (atau Manage deployments -> Edit -> New version) -> Web app:
 *    Execute as: Me | Who has access: Anyone
 */

var DEFAULT_FOLDER_ID = '${safeFolderId}';
var BRIDGE_SECRET = '${safeSecret}'; // Opsional: isi PIN/kode rahasia untuk melindungi aksi unggah/revisi/hapus

var DRIVE_API = 'https://www.googleapis.com/drive/v3';
var DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
var FOLDER_MIME = 'application/vnd.google-apps.folder';
var FILE_FIELDS = 'id,name,mimeType,size,modifiedTime,createdTime,thumbnailLink,webViewLink,webContentLink,iconLink,parents,version,headRevisionId,description,appProperties,lastModifyingUser(displayName,emailAddress,photoLink)';

/**
 * Jalankan fungsi ini SEKALI di editor Apps Script (klik Run) agar izin penuh
 * baca & tulis Google Drive (https://www.googleapis.com/auth/drive) disetujui.
 */
function authorizeDriveFullAccess() {
  var folder = DriveApp.getFolderById(DEFAULT_FOLDER_ID);
  if (false) {
    // Referensi DriveApp.createFile & setTrashed memastikan Apps Script meminta izin baca+tulis penuh (bukan drive.readonly)
    var dummy = DriveApp.createFile('_gudang_desain_scope_check.tmp', '');
    dummy.setTrashed(true);
  }
  Logger.log('Izin baca & tulis penuh Google Drive aktif untuk folder: ' + folder.getName());
  return folder.getId();
}

function doGet() {
  return jsonOut({ ok: true, service: 'gudang-desain-bridge', defaultFolderId: DEFAULT_FOLDER_ID });
}

function doPost(e) {
  try {
    var payload = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : '{}');
    var action = payload.action || '';

    var writeActions = {
      createSubfolder: true,
      uploadNew: true,
      uploadRevision: true,
      updateMetadata: true,
      toggleKeepForever: true,
      restoreRevision: true,
      trashFile: true,
      enablePublicLink: true
    };

    if (writeActions[action] && BRIDGE_SECRET && payload.secret !== BRIDGE_SECRET) {
      return jsonOut({ error: 'PIN / kunci admin tidak cocok untuk aksi tulis.', status: 403 });
    }

    switch (action) {
      case 'ping':
        var rootMeta = driveJson('GET', DRIVE_API + '/files/' + encodeURIComponent(payload.folderId || DEFAULT_FOLDER_ID) + '?fields=id,name,mimeType&supportsAllDrives=true');
        return jsonOut({ ok: true, folder: rootMeta, requiresSecret: Boolean(BRIDGE_SECRET) });

      case 'getFolder':
        return jsonOut(handleGetFolder(payload.folderId || DEFAULT_FOLDER_ID));

      case 'listFolder':
        return jsonOut(handleListFolder(payload.folderId || DEFAULT_FOLDER_ID));

      case 'listSubfolders':
        return jsonOut(handleListSubfolders(payload.folderId || DEFAULT_FOLDER_ID));

      case 'createSubfolder':
        return jsonOut(handleCreateSubfolder(payload.parentId || DEFAULT_FOLDER_ID, payload.name));

      case 'uploadNew':
        return jsonOut(handleUploadNew(payload));

      case 'uploadRevision':
        return jsonOut(handleUploadRevision(payload));

      case 'updateMetadata':
        return jsonOut(handleUpdateMetadata(payload));

      case 'listRevisions':
        return jsonOut(handleListRevisions(payload.fileId));

      case 'toggleKeepForever':
        return jsonOut(handleToggleKeepForever(payload.fileId, payload.revisionId, Boolean(payload.keepForever)));

      case 'downloadFile':
        return jsonOut(handleDownloadFile(payload.fileId));

      case 'downloadRevision':
        return jsonOut(handleDownloadRevision(payload.fileId, payload.revisionId));

      case 'restoreRevision':
        return jsonOut(handleRestoreRevision(payload));

      case 'trashFile':
        driveJson('PATCH', DRIVE_API + '/files/' + encodeURIComponent(payload.fileId) + '?supportsAllDrives=true', { trashed: true });
        return jsonOut({ ok: true });

      case 'getPermissions':
        return jsonOut(handleGetPermissions(payload.fileId));

      case 'enablePublicLink':
        driveJson('POST', DRIVE_API + '/files/' + encodeURIComponent(payload.fileId) + '/permissions?supportsAllDrives=true', { role: 'reader', type: 'anyone' });
        return jsonOut({ ok: true });

      default:
        return jsonOut({ error: 'Aksi tidak dikenali: ' + action, status: 400 });
    }
  } catch (err) {
    return jsonOut({ error: err && err.message ? err.message : String(err), status: 500 });
  }
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function driveJson(method, url, bodyObj) {
  var opts = {
    method: method,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  };
  if (bodyObj !== undefined) {
    opts.contentType = 'application/json';
    opts.payload = JSON.stringify(bodyObj);
  }
  var res = UrlFetchApp.fetch(url, opts);
  var code = res.getResponseCode();
  var text = res.getContentText();
  if (code < 200 || code >= 300) {
    var msg = 'Drive API error (' + code + ')';
    try {
      var parsedErr = JSON.parse(text);
      if (parsedErr && parsedErr.error && parsedErr.error.message) msg = parsedErr.error.message;
    } catch (_) {}
    throw new Error(msg);
  }
  return text ? JSON.parse(text) : {};
}

function driveMultipart(method, url, metadataObj, bytes, mimeType) {
  var boundary = 'gd_gas_' + Date.now();
  var metaHeader =
    '--' + boundary + '\\r\\n' +
    'Content-Type: application/json; charset=UTF-8\\r\\n\\r\\n' +
    JSON.stringify(metadataObj) + '\\r\\n' +
    '--' + boundary + '\\r\\n' +
    'Content-Type: ' + (mimeType || 'application/octet-stream') + '\\r\\n\\r\\n';
  var closing = '\\r\\n--' + boundary + '--';

  var payloadBytes = Utilities.newBlob(metaHeader).getBytes()
    .concat(bytes)
    .concat(Utilities.newBlob(closing).getBytes());

  var res = UrlFetchApp.fetch(url, {
    method: method,
    contentType: 'multipart/related; boundary=' + boundary,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    payload: payloadBytes,
    muteHttpExceptions: true
  });

  var code = res.getResponseCode();
  var text = res.getContentText();
  if (code < 200 || code >= 300) {
    var msg = 'Upload Drive gagal (' + code + ')';
    try {
      var parsedErr = JSON.parse(text);
      if (parsedErr && parsedErr.error && parsedErr.error.message) msg = parsedErr.error.message;
    } catch (_) {}
    throw new Error(msg);
  }
  return JSON.parse(text);
}

function handleGetFolder(folderId) {
  var url = DRIVE_API + '/files/' + encodeURIComponent(folderId) + '?fields=id,name,parents,modifiedTime,mimeType&supportsAllDrives=true';
  return { folder: driveJson('GET', url) };
}

function handleListFolder(folderId) {
  var q = "'" + String(folderId).replace(/'/g, "\\\\'") + "' in parents and trashed = false";
  var url = DRIVE_API + '/files?q=' + encodeURIComponent(q) +
    '&pageSize=200&orderBy=folder,modifiedTime%20desc' +
    '&fields=' + encodeURIComponent('files(' + FILE_FIELDS + ')') +
    '&supportsAllDrives=true&includeItemsFromAllDrives=true';
  return { files: driveJson('GET', url).files || [] };
}

function handleListSubfolders(folderId) {
  var q = "'" + String(folderId).replace(/'/g, "\\\\'") + "' in parents and mimeType = '" + FOLDER_MIME + "' and trashed = false";
  var url = DRIVE_API + '/files?q=' + encodeURIComponent(q) +
    '&pageSize=100&orderBy=name&fields=files(id,name,parents,modifiedTime)' +
    '&supportsAllDrives=true&includeItemsFromAllDrives=true';
  return { folders: driveJson('GET', url).files || [] };
}

function handleCreateSubfolder(parentId, name) {
  var folder = driveJson(
    'POST',
    DRIVE_API + '/files?fields=id,name,parents,modifiedTime&supportsAllDrives=true',
    { name: String(name || 'Folder Baru').trim(), mimeType: FOLDER_MIME, parents: [parentId] }
  );
  return { folder: folder };
}

function handleUploadNew(payload) {
  var bytes = Utilities.base64Decode(payload.base64);
  var url = DRIVE_UPLOAD + '/files?uploadType=multipart&keepRevisionForever=' +
    (payload.keepForever ? 'true' : 'false') +
    '&fields=' + encodeURIComponent(FILE_FIELDS) + '&supportsAllDrives=true';
  var created = driveMultipart('POST', url, payload.metadata, bytes, payload.mimeType);
  return { file: created };
}

function handleUploadRevision(payload) {
  var bytes = Utilities.base64Decode(payload.base64);
  var url = DRIVE_UPLOAD + '/files/' + encodeURIComponent(payload.fileId) +
    '?uploadType=multipart&keepRevisionForever=' +
    (payload.keepForever ? 'true' : 'false') +
    '&fields=' + encodeURIComponent(FILE_FIELDS) + '&supportsAllDrives=true';
  var updated = driveMultipart('PATCH', url, payload.metadata, bytes, payload.mimeType);
  return { file: updated };
}

function handleUpdateMetadata(payload) {
  var url = DRIVE_API + '/files/' + encodeURIComponent(payload.fileId) +
    '?fields=' + encodeURIComponent(FILE_FIELDS) + '&supportsAllDrives=true';
  var updated = driveJson('PATCH', url, payload.metadata);
  return { file: updated };
}

function handleListRevisions(fileId) {
  var url = DRIVE_API + '/files/' + encodeURIComponent(fileId) +
    '/revisions?pageSize=100&fields=' +
    encodeURIComponent('revisions(id,mimeType,modifiedTime,keepForever,size,originalFilename,lastModifyingUser(displayName,emailAddress))');
  return { revisions: driveJson('GET', url).revisions || [] };
}

function handleToggleKeepForever(fileId, revisionId, keepForever) {
  var url = DRIVE_API + '/files/' + encodeURIComponent(fileId) + '/revisions/' + encodeURIComponent(revisionId);
  driveJson('PATCH', url, { keepForever: keepForever });
  return { ok: true };
}

function handleDownloadFile(fileId) {
  var meta = driveJson('GET', DRIVE_API + '/files/' + encodeURIComponent(fileId) + '?fields=id,name,mimeType&supportsAllDrives=true');
  var res = UrlFetchApp.fetch(
    DRIVE_API + '/files/' + encodeURIComponent(fileId) + '?alt=media&supportsAllDrives=true',
    { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true }
  );
  if (res.getResponseCode() < 200 || res.getResponseCode() >= 300) {
    throw new Error('Gagal mengunduh file dari Google Drive (' + res.getResponseCode() + ')');
  }
  return {
    name: meta.name,
    mimeType: meta.mimeType || 'application/octet-stream',
    base64: Utilities.base64Encode(res.getContent())
  };
}

function handleDownloadRevision(fileId, revisionId) {
  var res = UrlFetchApp.fetch(
    DRIVE_API + '/files/' + encodeURIComponent(fileId) + '/revisions/' + encodeURIComponent(revisionId) + '?alt=media',
    { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true }
  );
  if (res.getResponseCode() < 200 || res.getResponseCode() >= 300) {
    throw new Error('Gagal mengunduh revisi dari Google Drive (' + res.getResponseCode() + ')');
  }
  return {
    mimeType: res.getHeaders()['Content-Type'] || 'application/octet-stream',
    base64: Utilities.base64Encode(res.getContent())
  };
}

function handleRestoreRevision(payload) {
  var dl = handleDownloadRevision(payload.fileId, payload.revisionId);
  var bytes = Utilities.base64Decode(dl.base64);
  var url = DRIVE_UPLOAD + '/files/' + encodeURIComponent(payload.fileId) +
    '?uploadType=multipart&keepRevisionForever=true&fields=' +
    encodeURIComponent(FILE_FIELDS) + '&supportsAllDrives=true';
  var updated = driveMultipart('PATCH', url, payload.metadata, bytes, payload.mimeType || dl.mimeType);
  return { file: updated };
}

function handleGetPermissions(fileId) {
  var url = DRIVE_API + '/files/' + encodeURIComponent(fileId) +
    '/permissions?fields=permissions(id,type,role)&supportsAllDrives=true';
  return { permissions: driveJson('GET', url).permissions || [] };
}
`;
}

export function buildAppsScriptManifestJson(): string {
  return JSON.stringify(
    {
      timeZone: 'Asia/Jakarta',
      dependencies: {},
      exceptionLogging: 'STACKDRIVER',
      runtimeVersion: 'V8',
      webapp: {
        executeAs: 'USER_DEPLOYING',
        access: 'ANYONE_ANONYMOUS',
      },
      oauthScopes: [
        'https://www.googleapis.com/auth/drive',
        'https://www.googleapis.com/auth/script.external_request',
      ],
    },
    null,
    2
  );
}

