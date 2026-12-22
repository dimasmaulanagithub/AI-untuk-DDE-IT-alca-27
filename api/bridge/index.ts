import {
  ALLOWED_ACTIONS,
  ID_PATTERN,
  fetchAppsScriptSafely,
  parseJsonBody,
  resolveBridgeConfig,
  type VercelRequest,
  type VercelResponse,
} from './_shared';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { url, secret } = resolveBridgeConfig(req);
    if (!url) {
      return res.status(400).json({
        error:
          'URL Bridge Google Apps Script belum diatur atau formatnya tidak valid (harus https://script.google.com/macros/s/.../exec).',
      });
    }

    const body = parseJsonBody(req);
    const action = typeof body.action === 'string' ? body.action : '';
    if (!ALLOWED_ACTIONS.has(action)) {
      return res.status(400).json({ error: 'Aksi bridge tidak dikenali.' });
    }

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
          'Respons dari Google Apps Script bukan JSON valid. Pastikan Web App di-deploy dengan akses "Anyone" dan salin URL /exec terbaru.',
      });
    }

    if (parsed?.error) {
      const status = parsed.status && Number.isInteger(parsed.status) ? parsed.status : 400;
      return res.status(status).json({ error: String(parsed.error) });
    }

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json(parsed);
  } catch (err: any) {
    console.error('Vercel bridge error:', err?.message || err);
    return res.status(502).json({
      error: err?.message || 'Gagal menghubungi Google Apps Script Bridge.',
    });
  }
}
