import React, { useMemo, useState } from 'react';
import {
  Copy,
  Check,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldCheck,
  Unplug,
} from 'lucide-react';
import {
  buildAppsScriptCode,
  buildAppsScriptManifestJson,
} from '../services/appsScriptTemplate';
import { DEFAULT_ROOT_FOLDER_ID, extractFolderIdFromInput } from '../services/driveApi';
import { pingBridgeConnection } from '../services/driveClient';

interface NoLoginSetupViewProps {
  rootFolderId: string;
  isServerManagedBridge: boolean;
  savedBridgeUrl: string;
  savedBridgeSecret: string;
  onChangeRootFolderId: (newId: string) => void;
  onConnectBridge: (bridgeUrl: string, bridgeSecret: string) => void;
  onDisconnectBridge: () => void;
  onGoToPortal: () => void;
}

export const NoLoginSetupView: React.FC<NoLoginSetupViewProps> = ({
  rootFolderId,
  isServerManagedBridge,
  savedBridgeUrl,
  savedBridgeSecret,
  onChangeRootFolderId,
  onConnectBridge,
  onDisconnectBridge,
  onGoToPortal,
}) => {
  const [folderInput, setFolderInput] = useState(rootFolderId);
  const [pinForScript, setPinForScript] = useState(savedBridgeSecret);
  const [bridgeUrlInput, setBridgeUrlInput] = useState(savedBridgeUrl);
  const [bridgeSecretInput, setBridgeSecretInput] = useState(savedBridgeSecret);

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedManifest, setCopiedManifest] = useState(false);
  const [showManifest, setShowManifest] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const effectiveFolderId =
    extractFolderIdFromInput(folderInput) || rootFolderId || DEFAULT_ROOT_FOLDER_ID;

  const generatedScript = useMemo(
    () => buildAppsScriptCode(effectiveFolderId, pinForScript),
    [effectiveFolderId, pinForScript]
  );

  const generatedManifest = useMemo(() => buildAppsScriptManifestJson(), []);

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(generatedScript);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleCopyManifest = async () => {
    try {
      await navigator.clipboard.writeText(generatedManifest);
      setCopiedManifest(true);
      setTimeout(() => setCopiedManifest(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleTestAndSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setTestResult(null);

    const parsedFolder = extractFolderIdFromInput(folderInput);
    if (parsedFolder && parsedFolder !== rootFolderId) {
      onChangeRootFolderId(parsedFolder);
    }

    const trimmedUrl = bridgeUrlInput.trim();
    if (!isServerManagedBridge && !trimmedUrl) {
      setTestResult({
        ok: false,
        message: 'Tempel URL Web App (/exec) dari Google Apps Script terlebih dahulu.',
      });
      return;
    }

    setIsTesting(true);
    try {
      const result = await pingBridgeConnection(
        {
          mode: 'bridge',
          isServerManaged: isServerManagedBridge,
          bridgeUrl: isServerManagedBridge ? undefined : trimmedUrl,
          bridgeSecret: bridgeSecretInput.trim() || undefined,
        },
        parsedFolder || rootFolderId
      );

      setTestResult({
        ok: true,
        message: `Berhasil terhubung tanpa login ke folder "${result.folderName}".`,
      });
      if (!isServerManagedBridge) {
        onConnectBridge(trimmedUrl, bridgeSecretInput.trim());
      }
    } catch (err: any) {
      setTestResult({
        ok: false,
        message:
          err?.message ||
          'Gagal menghubungi Bridge. Pastikan Web App sudah di-deploy dengan akses "Anyone".',
      });
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-white">
      <div className="max-w-4xl mx-auto px-6 py-10 space-y-8">
        <div className="space-y-2 border-b border-slate-200 pb-6">
          <p className="text-xs font-medium text-blue-700">
            Integrasi Otomatis Google Drive · Tanpa Login Google
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Aktifkan Akses Tanpa Login via Google Apps Script Bridge
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
            Karena Google Drive tidak mengizinkan unggahan anonim secara langsung, memasang script
            jembatan kecil ini di akun pemilik folder memungkinkan anggota tim mengunduh aset di{' '}
            <strong>Portal Aset</strong> dan desainer mengunggah revisi langsung ke Drive tanpa
            perlu popup login Google.
          </p>
        </div>

        {isServerManagedBridge && (
          <div className="p-4 rounded-lg border border-emerald-200 bg-emerald-50 flex items-start justify-between gap-4">
            <div className="flex items-start gap-2.5 text-xs text-emerald-900">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">
                  Mode Tanpa Login sudah aktif secara global dari pengaturan server (Secrets).
                </p>
                <p className="text-emerald-800">
                  Seluruh anggota yang membuka tautan aplikasi ini otomatis dapat mengunduh aset
                  tanpa menempel URL atau login Google.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onGoToPortal}
              className="px-3.5 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-md hover:bg-emerald-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              Buka Portal Aset
            </button>
          </div>
        )}

        {/* Step 1: Folder & Optional PIN */}
        <section className="border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900">
              01. Tentukan Folder Gudang Desain & PIN Admin (Opsional)
            </h2>
            <p className="text-xs text-slate-500">
              Jika PIN diisi, anggota tetap bisa melihat dan mengunduh di Portal Aset tanpa PIN,
              namun aksi unggah/revisi/hapus memerlukan PIN tersebut.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ID atau Tautan Folder Google Drive
              </label>
              <input
                type="text"
                value={folderInput}
                onChange={(e) => setFolderInput(e.target.value)}
                placeholder={DEFAULT_ROOT_FOLDER_ID}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                PIN Aksi Tulis / Upload (Opsional)
              </label>
              <input
                type="text"
                value={pinForScript}
                onChange={(e) => {
                  setPinForScript(e.target.value);
                  setBridgeSecretInput(e.target.value);
                }}
                placeholder="Kosongkan jika bebas kirim tanpa PIN"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>
        </section>

        {/* Step 2: Copy & Deploy Code.gs */}
        <section className="border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-wrap items-start justify-between gap-3 bg-slate-50/70">
            <div className="space-y-2 max-w-2xl">
              <h2 className="font-display text-base font-semibold text-slate-900">
                02. Salin, Otorisasi Izin Tulis, & Deploy di Google Apps Script
              </h2>
              <ol className="text-xs text-slate-600 space-y-1 list-decimal list-inside leading-relaxed">
                <li>
                  Buka{' '}
                  <a
                    href="https://script.google.com/home/start"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-600 hover:text-blue-700 underline inline-flex items-center gap-0.5"
                  >
                    script.google.com
                    <ExternalLink className="w-3 h-3" />
                  </a>{' '}
                  → tempel kode <code className="font-mono text-slate-800">Code.gs</code> di bawah → klik <strong>Simpan (Ctrl+S)</strong>.
                </li>
                <li>
                  <strong>Wajib untuk izin unggah:</strong> Pilih fungsi{' '}
                  <code className="font-mono text-slate-900">authorizeDriveFullAccess</code> di
                  toolbar atas → klik <strong>Run</strong> → <strong>Review permissions</strong> →
                  izinkan akses penuh Google Drive.
                </li>
                <li>
                  Klik <strong>Deploy → New deployment → Web app</strong> (atau jika memperbarui
                  deployment lama, pilih <strong>Manage deployments → Edit → Version: New version → Deploy</strong>{' '}
                  agar URL tidak berubah) dengan <strong>Execute as: Me</strong> &{' '}
                  <strong>Who has access: Anyone</strong>.
                </li>
              </ol>
            </div>
            <button
              type="button"
              onClick={handleCopyScript}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              {copiedCode ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Kode Disalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin Kode Code.gs</span>
                </>
              )}
            </button>
          </div>

          <pre className="p-4 text-[11px] font-mono text-slate-800 bg-slate-50 overflow-x-auto max-h-64 leading-relaxed">
            <code>{generatedScript}</code>
          </pre>

          <div className="border-t border-slate-200 px-5 py-3 bg-white flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowManifest((prev) => !prev)}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
            >
              {showManifest
                ? 'Sembunyikan konfigurasi appsscript.json'
                : 'Masih muncul "insufficient authentication scopes"? Lihat appsscript.json'}
            </button>
            {showManifest && (
              <button
                type="button"
                onClick={handleCopyManifest}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
              >
                {copiedManifest ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Manifest Disalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin appsscript.json</span>
                  </>
                )}
              </button>
            )}
          </div>

          {showManifest && (
            <div className="border-t border-slate-200 bg-slate-50 p-4 space-y-2">
              <p className="text-xs text-slate-600">
                Di Apps Script: buka <strong>Project Settings (ikon gerigi)</strong> → centang{' '}
                <strong>Show &quot;appsscript.json&quot; manifest file in editor</strong> → buka file{' '}
                <code className="font-mono text-slate-900">appsscript.json</code>, ganti isinya
                dengan JSON berikut, lalu klik <strong>Run</strong> pada{' '}
                <code className="font-mono text-slate-900">authorizeDriveFullAccess</code> dan{' '}
                <strong>Deploy → Manage deployments → Edit → New version → Deploy</strong>.
              </p>
              <pre className="p-3 text-[11px] font-mono text-slate-800 bg-white border border-slate-200 rounded-md overflow-x-auto leading-relaxed">
                <code>{generatedManifest}</code>
              </pre>
            </div>
          )}
        </section>

        {/* Step 3: Paste & Verify URL */}
        <form onSubmit={handleTestAndSave} className="border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900">
              03. Tempel Web App URL & Aktifkan Koneksi
            </h2>
            <p className="text-xs text-slate-600">
              Untuk langsung mencoba di browser ini, tempel URL di bawah. Agar <strong>semua anggota</strong>{' '}
              yang membuka tautan aplikasi langsung terhubung tanpa menempel apa pun, simpan URL
              tersebut di panel <strong>Settings → Secrets</strong> dengan nama{' '}
              <code className="font-mono text-slate-900">DRIVE_BRIDGE_URL</code> (dan{' '}
              <code className="font-mono text-slate-900">DRIVE_BRIDGE_SECRET</code> jika memakai PIN).
            </p>
          </div>

          {!isServerManagedBridge && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Web App URL Google Apps Script
                </label>
                <input
                  type="url"
                  value={bridgeUrlInput}
                  onChange={(e) => setBridgeUrlInput(e.target.value)}
                  placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  PIN Admin (jika dipasang)
                </label>
                <input
                  type="password"
                  value={bridgeSecretInput}
                  onChange={(e) => setBridgeSecretInput(e.target.value)}
                  placeholder="Opsional"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            </div>
          )}

          {testResult && (
            <div
              className={`p-3 rounded-md border text-xs flex items-center gap-2 ${
                testResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              )}
              <span>{testResult.message}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={isTesting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {isTesting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isTesting ? 'Menguji Koneksi...' : 'Uji & Aktifkan Mode Tanpa Login'}</span>
              </button>

              {testResult?.ok && (
                <button
                  type="button"
                  onClick={onGoToPortal}
                  className="px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 cursor-pointer whitespace-nowrap"
                >
                  Buka Portal Aset
                </button>
              )}
            </div>

            {!isServerManagedBridge && savedBridgeUrl && (
              <button
                type="button"
                onClick={() => {
                  onDisconnectBridge();
                  setBridgeUrlInput('');
                  setTestResult(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
              >
                <Unplug className="w-3.5 h-3.5" />
                <span>Putuskan Bridge Lokal</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
