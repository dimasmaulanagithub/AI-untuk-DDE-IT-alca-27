import {
  ID_PATTERN,
  fetchAppsScriptSafely,
  parseJsonBody,
  resolveBridgeConfig,
  sanitizeDownloadFilename,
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
      return res.status(400).json({ error: 'URL Bridge Google Apps Script belum diatur.' });
    }

    const body = parseJsonBody(req);
    const { fileId, revisionId, filename } = body;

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
    return res.status(200).send(buffer);
  } catch (err: any) {
    console.error('Vercel bridge download error:', err?.message || err);
    return res.status(502).json({
      error: err?.message || 'Gagal mengunduh file dari Bridge.',
    });
  }
}
