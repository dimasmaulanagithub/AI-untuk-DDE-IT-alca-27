// Pure ESM Web-Standard Vercel Serverless Function (Node.js runtime, zero external dependencies)

const DEFAULT_ROOT_FOLDER_ID = '1HQZ1PI2TNm3jqSKz3e2WqMjN7p0vtEXI';

const ALLOWED_ACTIONS = new Set([
  'ping',
  'getFolder',
  'listFolder',
  'listSubfolders',
  'createSubfolder',
  'uploadNew',
  'uploadRevision',
  'updateMetadata',
  'listRevisions',
  'toggleKeepForever',
  'downloadFile',
  'downloadRevision',
  'restoreRevision',
  'trashFile',
  'getPermissions',
  'enablePublicLink',
]);

const ID_PATTERN = /^[a-zA-Z0-9_-]{3,128}$/;

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function validateAppsScriptExecUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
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

function isAllowedRedirectTarget(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return (
      parsed.hostname === 'script.google.com' ||
      parsed.hostname === 'script.googleusercontent.com'
    );
  } catch {
    return false;
  }
}

async function fetchAppsScriptSafely(execUrl, payload) {
  let response = await fetch(execUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
    redirect: 'manual',
  });

  let hops = 0;
  while (
    (response.status === 301 ||
      response.status === 302 ||
      response.status === 303 ||
      response.status === 307 ||
      response.status === 308) &&
    hops < 4
  ) {
    const location = response.headers.get('location');
    if (!location) break;
    const resolved = new URL(location, execUrl).toString();
    if (!isAllowedRedirectTarget(resolved)) {
      throw new Error('Redirect dari layanan bridge tidak mengarah ke domain Google Apps Script.');
    }
    response = await fetch(resolved, {
      method: 'GET',
      redirect: 'manual',
    });
    hops += 1;
  }

  return response;
}

function resolveBridgeConfig(request) {
  const envUrl = (process.env.DRIVE_BRIDGE_URL || '').trim();
  const envSecret = (process.env.DRIVE_BRIDGE_SECRET || '').trim();

  if (envUrl) {
    return {
      url: validateAppsScriptExecUrl(envUrl),
      secret: envSecret || undefined,
    };
  }

  const headerUrl = (request.headers.get('x-bridge-url') || '').trim();
  const headerSecret = (request.headers.get('x-bridge-secret') || '').trim();

  return {
    url: headerUrl ? validateAppsScriptExecUrl(headerUrl) : null,
    secret: headerSecret || undefined,
  };
}

function sanitizeDownloadFilename(name) {
  const cleaned = String(name || '')
    .replace(/["\r\n\\/:*?<>|]/g, '_')
    .trim();
  return cleaned || 'asset-desain';
}

export async function GET() {
  const envUrl = (process.env.DRIVE_BRIDGE_URL || '').trim();
  const validEnvUrl = envUrl ? Boolean(validateAppsScriptExecUrl(envUrl)) : false;
  return jsonResponse({
    serverConfigured: validEnvUrl,
    hasServerSecret: Boolean((process.env.DRIVE_BRIDGE_SECRET || '').trim()),
    defaultRootFolderId: DEFAULT_ROOT_FOLDER_ID,
  });
}

export async function POST(request) {
  try {
    const { url, secret } = resolveBridgeConfig(request);
    if (!url) {
      return jsonResponse(
        {
          error:
            'URL Bridge Google Apps Script belum diatur atau formatnya tidak valid (harus https://script.google.com/macros/s/.../exec).',
        },
        400
      );
    }

    let body = {};
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Body permintaan JSON tidak valid.' }, 400);
    }

    if (!body || typeof body !== 'object') {
      body = {};
    }

    const reqUrl = new URL(request.url);
    const isBinaryDownload =
      reqUrl.searchParams.get('binary') === '1' || body.responseMode === 'binary';

    for (const field of ['folderId', 'parentId', 'fileId', 'revisionId']) {
      if (body[field] !== undefined && body[field] !== null && body[field] !== '') {
        if (typeof body[field] !== 'string' || !ID_PATTERN.test(body[field])) {
          return jsonResponse({ error: `Format parameter ${field} tidak valid.` }, 400);
        }
      }
    }

    if (isBinaryDownload) {
      const { fileId, revisionId, filename } = body;
      if (typeof fileId !== 'string' || !ID_PATTERN.test(fileId)) {
        return jsonResponse({ error: 'ID file tidak valid.' }, 400);
      }

      const action = revisionId ? 'downloadRevision' : 'downloadFile';
      const upstream = await fetchAppsScriptSafely(url, {
        action,
        fileId,
        ...(revisionId ? { revisionId } : {}),
        ...(secret ? { secret } : {}),
      });

      const rawText = await upstream.text();
      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        return jsonResponse({ error: 'Respons unduhan dari Bridge tidak valid.' }, 502);
      }

      if (parsed?.error || !parsed?.base64) {
        return jsonResponse({ error: parsed?.error || 'File tidak dapat diunduh.' }, 400);
      }

      const buffer = Buffer.from(parsed.base64, 'base64');
      const mimeType =
        typeof parsed.mimeType === 'string' && parsed.mimeType
          ? parsed.mimeType
          : 'application/octet-stream';
      const safeName = sanitizeDownloadFilename(
        typeof filename === 'string' && filename ? filename : parsed.name || 'asset-desain'
      );

      return new Response(buffer, {
        status: 200,
        headers: {
          'Content-Type': mimeType,
          'Content-Disposition': `attachment; filename="${safeName}"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const action = typeof body.action === 'string' ? body.action : '';
    if (!ALLOWED_ACTIONS.has(action)) {
      return jsonResponse({ error: 'Aksi bridge tidak dikenali.' }, 400);
    }

    const outboundPayload = {
      ...body,
      ...(secret ? { secret } : {}),
    };

    const upstream = await fetchAppsScriptSafely(url, outboundPayload);
    const rawText = await upstream.text();

    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return jsonResponse(
        {
          error:
            'Respons dari Google Apps Script bukan JSON valid. Pastikan Web App di-deploy dengan akses "Anyone" dan salin URL /exec terbaru.',
        },
        502
      );
    }

    if (parsed?.error) {
      const status = parsed.status && Number.isInteger(parsed.status) ? parsed.status : 400;
      return jsonResponse({ error: String(parsed.error) }, status);
    }

    return jsonResponse(parsed, 200);
  } catch (err) {
    console.error('Vercel bridge error:', err?.message || err);
    return jsonResponse(
      { error: err?.message || 'Gagal menghubungi Google Apps Script Bridge.' },
      502
    );
  }
}
