import {
  DEFAULT_ROOT_FOLDER_ID,
  validateAppsScriptExecUrl,
  type VercelRequest,
  type VercelResponse,
} from './_shared';

export default function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const envUrl = process.env.DRIVE_BRIDGE_URL?.trim();
  const validEnvUrl = envUrl ? Boolean(validateAppsScriptExecUrl(envUrl)) : false;

  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    serverConfigured: validEnvUrl,
    hasServerSecret: Boolean(process.env.DRIVE_BRIDGE_SECRET?.trim()),
    defaultRootFolderId: DEFAULT_ROOT_FOLDER_ID,
  });
}
