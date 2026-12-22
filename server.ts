import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_ROOT_FOLDER_ID = '1HQZ1PI2TNm3jqSKz3e2WqMjN7p0vtEXI';
const PORT = Number(process.env.PORT) || 3000;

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

function validateAppsScriptExecUrl(rawUrl: string): string | null {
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

function isAllowedRedirectTarget(rawUrl: string): boolean {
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

async function fetchAppsScriptSafely(
  execUrl: string,
  payload: Record<string, unknown>
): Promise<globalThis.Response> {
  // Initial POST to Apps Script /exec
  let response = await fetch(execUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
    redirect: 'manual',
  });

  // Apps Script Web Apps typically respond with 302 to script.googleusercontent.com for the JSON body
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

function resolveBridgeConfig(req: Request): {
  url: string | null;
  secret: string | undefined;
  isServerManaged: boolean;
} {
  const envUrl = process.env.DRIVE_BRIDGE_URL?.trim();
  const envSecret = process.env.DRIVE_BRIDGE_SECRET?.trim();

  if (envUrl) {
    return {
      url: validateAppsScriptExecUrl(envUrl),
      secret: envSecret || undefined,
      isServerManaged: true,
    };
  }

  const headerUrl = typeof req.headers['x-bridge-url'] === 'string' ? req.headers['x-bridge-url'] : '';
  const headerSecret =
    typeof req.headers['x-bridge-secret'] === 'string'
      ? req.headers['x-bridge-secret'].trim()
      : undefined;

  return {
    url: headerUrl ? validateAppsScriptExecUrl(headerUrl) : null,
    secret: headerSecret || undefined,
    isServerManaged: false,
  };
}

function sanitizeDownloadFilename(name: string): string {
  const cleaned = name.replace(/["\r\n\\/:*?<>|]/g, '_').trim();
  return cleaned || 'asset-desain';
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Support base64 design asset uploads up to ~25MB
  app.use(express.json({ limit: '36mb' }));

  const handleStatus = (_req: Request, res: Response) => {
    const envUrl = process.env.DRIVE_BRIDGE_URL?.trim();
    const validEnvUrl = envUrl ? Boolean(validateAppsScriptExecUrl(envUrl)) : false;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      serverConfigured: validEnvUrl,
      hasServerSecret: Boolean(process.env.DRIVE_BRIDGE_SECRET?.trim()),
      defaultRootFolderId: DEFAULT_ROOT_FOLDER_ID,
    });
  };

  // Public status endpoints (never expose raw bridge URL or secret)
  app.get('/api/bridge', handleStatus);
  app.get('/api/bridge/status', handleStatus);

  const handleBinaryDownload = async (req: Request, res: Response) => {
    try {
      const { url, secret } = resolveBridgeConfig(req);
      if (!url) {
        return res.status(400).json({ error: 'URL Bridge Google Apps Script belum diatur.' });
      }

      const { fileId, revisionId, filename } = req.body || {};
      if (typeof fileId !== 'string' || !ID_PATTERN.test(fileId)) {
        return res.status(400).json({ error: 'ID file tidak valid.' });
      }
      if (revisionId && (typeof revisionId !== 'string' || !ID_PATTERN.test(revisionId))) {
        return res.status(400).json({ error: 'ID revisi tidak valid.' });
      }

      const action = revisionId ? 'downloadRevision' : 'downloadFile';
      const upstream = await fetchAppsScriptSafely(url, {
        action,
        fileId,
        ...(revisionId ? { revisionId } : {}),
        ...(secret ? { secret } : {}),
      });

      const rawText = await upstream.text();
      let parsed: any;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        return res.status(502).json({ error: 'Respons unduhan dari Bridge tidak valid.' });
      }

      if (parsed?.error || !parsed?.base64) {
        return res.status(400).json({ error: parsed?.error || 'File tidak dapat diunduh.' });
      }

      const buffer = Buffer.from(parsed.base64, 'base64');
      const mimeType =
        typeof parsed.mimeType === 'string' && parsed.mimeType
          ? parsed.mimeType
          : 'application/octet-stream';
      const safeName = sanitizeDownloadFilename(
        typeof filename === 'string' && filename ? filename : parsed.name || 'asset-desain'
      );

      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.setHeader('Cache-Control', 'no-store');
      return res.send(buffer);
    } catch (err: any) {
      console.error('Bridge download error:', err?.message || err);
      return res.status(502).json({
        error: err?.message || 'Gagal mengunduh file dari Bridge.',
      });
    }
  };

  // Main proxy route to Google Apps Script Bridge (handles JSON and ?binary=1 downloads)
  app.post('/api/bridge', async (req: Request, res: Response) => {
    if (req.query.binary === '1' || req.body?.responseMode === 'binary') {
      return handleBinaryDownload(req, res);
    }

    try {
      const { url, secret } = resolveBridgeConfig(req);
      if (!url) {
        return res.status(400).json({
          error:
            'URL Bridge Google Apps Script belum diatur atau formatnya tidak valid (harus https://script.google.com/macros/s/.../exec).',
        });
      }

      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const action = typeof body.action === 'string' ? body.action : '';
      if (!ALLOWED_ACTIONS.has(action)) {
        return res.status(400).json({ error: 'Aksi bridge tidak dikenali.' });
      }

      // Validate common Drive IDs when present
      for (const field of ['folderId', 'parentId', 'fileId', 'revisionId'] as const) {
        if (body[field] !== undefined && body[field] !== null && body[field] !== '') {
          if (typeof body[field] !== 'string' || !ID_PATTERN.test(body[field])) {
            return res.status(400).json({ error: `Format parameter ${field} tidak valid.` });
          }
        }
      }

      const outboundPayload: Record<string, unknown> = {
        ...body,
        ...(secret ? { secret } : {}),
      };

      const upstream = await fetchAppsScriptSafely(url, outboundPayload);
      const rawText = await upstream.text();

      let parsed: any;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        return res.status(502).json({
          error:
            'Respons dari Google Apps Script bukan JSON valid. Pastikan Web App di-deploy dengan akses "Anyone" (Siapa saja) dan salin URL /exec terbaru.',
        });
      }

      if (parsed?.error) {
        const status = parsed.status && Number.isInteger(parsed.status) ? parsed.status : 400;
        return res.status(status).json({ error: String(parsed.error) });
      }

      return res.json(parsed);
    } catch (err: any) {
      console.error('Bridge proxy error:', err?.message || err);
      return res.status(502).json({
        error: err?.message || 'Gagal menghubungi Google Apps Script Bridge.',
      });
    }
  });

  // Direct binary download route for team members (and visual diff) via Bridge
  app.post('/api/bridge/download', async (req: Request, res: Response) => {
    try {
      const { url, secret } = resolveBridgeConfig(req);
      if (!url) {
        return res.status(400).json({ error: 'URL Bridge Google Apps Script belum diatur.' });
      }

      const { fileId, revisionId, filename } = req.body || {};
      if (typeof fileId !== 'string' || !ID_PATTERN.test(fileId)) {
        return res.status(400).json({ error: 'ID file tidak valid.' });
      }
      if (revisionId && (typeof revisionId !== 'string' || !ID_PATTERN.test(revisionId))) {
        return res.status(400).json({ error: 'ID revisi tidak valid.' });
      }

      const action = revisionId ? 'downloadRevision' : 'downloadFile';
      const upstream = await fetchAppsScriptSafely(url, {
        action,
        fileId,
        ...(revisionId ? { revisionId } : {}),
        ...(secret ? { secret } : {}),
      });

      const rawText = await upstream.text();
      let parsed: any;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        return res.status(502).json({ error: 'Respons unduhan dari Bridge tidak valid.' });
      }

      if (parsed?.error || !parsed?.base64) {
        return res.status(400).json({ error: parsed?.error || 'File tidak dapat diunduh.' });
      }

      const buffer = Buffer.from(parsed.base64, 'base64');
      const mimeType =
        typeof parsed.mimeType === 'string' && parsed.mimeType
          ? parsed.mimeType
          : 'application/octet-stream';
      const safeName = sanitizeDownloadFilename(
        typeof filename === 'string' && filename ? filename : parsed.name || 'asset-desain'
      );

      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.setHeader('Cache-Control', 'no-store');
      return res.send(buffer);
    } catch (err: any) {
      console.error('Bridge download error:', err?.message || err);
      return res.status(502).json({
        error: err?.message || 'Gagal mengunduh file dari Bridge.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Gudang Desain server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
