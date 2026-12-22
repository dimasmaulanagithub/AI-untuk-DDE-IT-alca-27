import type { IncomingMessage, ServerResponse } from 'http';

export interface VercelRequest extends IncomingMessage {
  body?: unknown;
  query?: Record<string, string | string[]>;
}

export interface VercelResponse extends ServerResponse {
  status(statusCode: number): VercelResponse;
  json(body: unknown): VercelResponse;
  send(body: unknown): VercelResponse;
}

export const DEFAULT_ROOT_FOLDER_ID = '1HQZ1PI2TNm3jqSKz3e2WqMjN7p0vtEXI';

export const ALLOWED_ACTIONS = new Set([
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

export const ID_PATTERN = /^[a-zA-Z0-9_-]{3,128}$/;

export function validateAppsScriptExecUrl(rawUrl: string): string | null {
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

export async function fetchAppsScriptSafely(
  execUrl: string,
  payload: Record<string, unknown>
): Promise<globalThis.Response> {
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

export function resolveBridgeConfig(req: VercelRequest): {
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

  const rawHeaderUrl = req.headers['x-bridge-url'];
  const rawHeaderSecret = req.headers['x-bridge-secret'];
  const headerUrl = typeof rawHeaderUrl === 'string' ? rawHeaderUrl : '';
  const headerSecret = typeof rawHeaderSecret === 'string' ? rawHeaderSecret.trim() : undefined;

  return {
    url: headerUrl ? validateAppsScriptExecUrl(headerUrl) : null,
    secret: headerSecret || undefined,
    isServerManaged: false,
  };
}

export function parseJsonBody(req: VercelRequest): Record<string, any> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, any>;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      const parsed = JSON.parse(req.body);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      return {};
    }
  }
  return {};
}

export function sanitizeDownloadFilename(name: string): string {
  const cleaned = name.replace(/["\r\n\\/:*?<>|]/g, '_').trim();
  return cleaned || 'asset-desain';
}
