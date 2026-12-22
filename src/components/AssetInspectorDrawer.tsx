import React, { useEffect, useState } from 'react';
import {
  X,
  Upload,
  Columns2,
  Link2,
  ExternalLink,
  Trash2,
  Download,
  RotateCcw,
  Pin,
  PinOff,
  Loader2,
  Globe,
  Lock,
  Check,
  FileText,
  Layers,
  AlertCircle,
} from 'lucide-react';
import type {
  AssetStatus,
  DriveAsset,
  DriveRevision,
  SharePermissionSummary,
} from '../types/drive';
import {
  formatBytes,
  formatTimestamp,
  statusLabel,
} from '../services/driveApi';
import {
  clientFetchLatestFileBlob,
  clientFetchRevisionBlob,
  clientGetFilePermissions,
  clientListRevisions,
  type DriveConnection,
} from '../services/driveClient';

interface AssetInspectorDrawerProps {
  asset: DriveAsset | null;
  connection: DriveConnection;
  revisionRefreshNonce: number;
  onClose: () => void;
  onAuthExpired: () => void;
  onClickUploadRevision: (asset: DriveAsset) => void;
  onClickCompareRevisions: (asset: DriveAsset, revisions: DriveRevision[], revA?: string, revB?: string) => void;
  onCopyPermanentLink: (asset: DriveAsset) => void;
  onRequestSaveMetadata: (asset: DriveAsset, nextStatus: AssetStatus, nextNote: string) => void;
  onRequestRestoreRevision: (asset: DriveAsset, revision: DriveRevision) => void;
  onRequestToggleKeepForever: (asset: DriveAsset, revision: DriveRevision) => void;
  onRequestEnablePublicLink: (asset: DriveAsset, onDone: () => void) => void;
  onRequestTrashAsset: (asset: DriveAsset) => void;
}

export const AssetInspectorDrawer: React.FC<AssetInspectorDrawerProps> = ({
  asset,
  connection,
  revisionRefreshNonce,
  onClose,
  onAuthExpired,
  onClickUploadRevision,
  onClickCompareRevisions,
  onCopyPermanentLink,
  onRequestSaveMetadata,
  onRequestRestoreRevision,
  onRequestToggleKeepForever,
  onRequestEnablePublicLink,
  onRequestTrashAsset,
}) => {
  const [revisions, setRevisions] = useState<DriveRevision[]>([]);
  const [isLoadingRevs, setIsLoadingRevs] = useState(false);
  const [revsError, setRevsError] = useState<string | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);

  const [permissions, setPermissions] = useState<SharePermissionSummary | null>(null);
  const [isLoadingPerms, setIsLoadingPerms] = useState(false);
  const [downloadingRevId, setDownloadingRevId] = useState<string | null>(null);

  const [draftStatus, setDraftStatus] = useState<AssetStatus>('draft');
  const [draftNote, setDraftNote] = useState('');
  const [copiedJustNow, setCopiedJustNow] = useState(false);

  // Sync editable metadata fields when asset changes
  useEffect(() => {
    if (!asset) return;
    setDraftStatus(asset.status);
    setDraftNote('');
  }, [asset?.id, asset?.status, asset?.modifiedTime]);

  // Fetch revisions + permissions
  useEffect(() => {
    if (!asset) return;
    let cancelled = false;

    const loadRevisions = async () => {
      setIsLoadingRevs(true);
      setRevsError(null);
      try {
        const list = await clientListRevisions(asset.id, connection, asset.changelog);
        if (!cancelled) {
          setRevisions(list);
        }
      } catch (err: any) {
        if (cancelled) return;
        if (err?.name === 'DriveAuthError') {
          onAuthExpired();
          return;
        }
        setRevsError(err?.message || 'Tidak dapat memuat riwayat revisi untuk file ini.');
      } finally {
        if (!cancelled) setIsLoadingRevs(false);
      }
    };

    const loadPermissions = async () => {
      setIsLoadingPerms(true);
      try {
        const summary = await clientGetFilePermissions(asset.id, connection);
        if (!cancelled) setPermissions(summary);
      } catch {
        if (!cancelled) setPermissions(null);
      } finally {
        if (!cancelled) setIsLoadingPerms(false);
      }
    };

    loadRevisions();
    loadPermissions();

    return () => {
      cancelled = true;
    };
  }, [asset?.id, asset?.modifiedTime, connection, revisionRefreshNonce]);

  // Fetch authenticated/bridge image preview blob for image/SVG assets
  useEffect(() => {
    if (!asset || !asset.isImage) {
      setPreviewUrl(null);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;

    const loadPreview = async () => {
      setIsLoadingPreview(true);
      try {
        const blob = await clientFetchLatestFileBlob(asset.id, connection, asset.name);
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setPreviewUrl(createdUrl);
      } catch {
        if (!cancelled) setPreviewUrl(null);
      } finally {
        if (!cancelled) setIsLoadingPreview(false);
      }
    };

    loadPreview();

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [asset?.id, asset?.modifiedTime, asset?.isImage, connection, revisionRefreshNonce]);

  if (!asset) return null;

  const handleDownloadRevision = async (rev: DriveRevision) => {
    setDownloadingRevId(rev.id);
    try {
      const blob = await clientFetchRevisionBlob(asset.id, rev.id, connection);
      const url = URL.createObjectURL(blob);
      const dotIdx = asset.name.lastIndexOf('.');
      const dlName =
        dotIdx > 0
          ? `${asset.name.slice(0, dotIdx)}_v${rev.versionNumber}${asset.name.slice(dotIdx)}`
          : `${asset.name}_v${rev.versionNumber}`;
      const link = document.createElement('a');
      link.href = url;
      link.download = dlName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err: any) {
      if (err?.name === 'DriveAuthError') {
        onAuthExpired();
      }
    } finally {
      setDownloadingRevId(null);
    }
  };

  const hasMetadataChanges = draftStatus !== asset.status || draftNote.trim().length > 0;
  const latestRevision = revisions[0];

  return (
    <aside className="w-full sm:w-[390px] shrink-0 border-l border-slate-200 bg-white flex flex-col h-full">
      {/* Header */}
      <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <h2
            className="font-display text-sm font-semibold text-slate-900 truncate"
            title={asset.name}
          >
            {asset.name}
          </h2>
          <p className="text-[11px] font-mono tabular-nums text-slate-500">
            {revisions.length > 0 ? `${revisions.length} versi` : 'Memuat versi'} ·{' '}
            {formatBytes(asset.size)}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup panel inspektor"
          className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-md cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
        {/* Visual Preview + Primary Actions */}
        <div className="p-4 space-y-3">
          {asset.isImage ? (
            <div className="w-full h-40 rounded-md border border-slate-200 checkerboard-bg flex items-center justify-center overflow-hidden p-2">
              {isLoadingPreview ? (
                <Loader2 className="w-5 h-5 text-slate-400 animate-spin" />
              ) : previewUrl ? (
                <img
                  src={previewUrl}
                  alt={asset.name}
                  className="max-w-full max-h-full object-contain"
                />
              ) : (
                <span className="text-xs text-slate-500">Pratinjau tidak tersedia</span>
              )}
            </div>
          ) : (
            <div className="w-full h-24 rounded-md border border-slate-200 bg-slate-50 flex items-center justify-center gap-2.5 text-slate-600">
              {asset.isPdf ? (
                <FileText className="w-5 h-5 text-red-600" />
              ) : (
                <Layers className="w-5 h-5 text-slate-500" />
              )}
              <span className="text-xs font-medium">
                {asset.isPdf ? 'Dokumen PDF (dapat dibandingkan)' : asset.mimeType}
              </span>
            </div>
          )}

          {/* Action Row */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onClickUploadRevision(asset)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Unggah Revisi</span>
            </button>

            {asset.isVisualComparable ? (
              <button
                type="button"
                disabled={revisions.length < 1}
                onClick={() => onClickCompareRevisions(asset, revisions)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Columns2 className="w-3.5 h-3.5" />
                <span>Bandingkan</span>
              </button>
            ) : (
              <a
                href={asset.webViewLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Buka di Drive</span>
              </a>
            )}
          </div>
        </div>

        {/* Permanent Share Link Section */}
        <div className="p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-900">Tautan Permanen Versi Terbaru</h3>
            {isLoadingPerms ? (
              <span className="text-[11px] text-slate-400">Memeriksa izin...</span>
            ) : permissions?.isAnyoneReader ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
                <Globe className="w-3 h-3" />
                Publik via tautan
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                <Lock className="w-3 h-3" />
                Terbatas
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              readOnly
              value={asset.webViewLink || ''}
              className="flex-1 px-2.5 py-1.5 text-[11px] font-mono bg-slate-50 border border-slate-200 rounded text-slate-600 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                onCopyPermanentLink(asset);
                setCopiedJustNow(true);
                setTimeout(() => setCopiedJustNow(false), 1800);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer shrink-0 whitespace-nowrap"
            >
              {copiedJustNow ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Disalin</span>
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Salin</span>
                </>
              )}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px]">
            <a
              href={
                asset.webViewLink?.startsWith('https://')
                  ? asset.webViewLink
                  : `https://drive.google.com/file/d/${encodeURIComponent(asset.id)}/view`
              }
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
            >
              <span>Buka tab Google Drive</span>
              <ExternalLink className="w-3 h-3" />
            </a>

            {permissions && !permissions.isAnyoneReader && (
              <button
                type="button"
                onClick={() =>
                  onRequestEnablePublicLink(asset, async () => {
                    const updated = await clientGetFilePermissions(asset.id, connection);
                    setPermissions(updated);
                  })
                }
                className="text-slate-600 hover:text-slate-900 underline underline-offset-2 cursor-pointer"
              >
                Aktifkan akses publik
              </button>
            )}
          </div>
        </div>

        {/* Status & Changelog Quick Editor */}
        <div className="p-4 space-y-3">
          <h3 className="text-xs font-semibold text-slate-900">Status & Catatan Revisi</h3>
          <div className="grid grid-cols-3 gap-1.5">
            {(['draft', 'review', 'final'] as AssetStatus[]).map((s) => {
              const active = draftStatus === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setDraftStatus(s)}
                  className={`py-1.5 px-2 text-xs font-medium rounded border transition-colors cursor-pointer ${
                    active
                      ? s === 'final'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                        : s === 'review'
                        ? 'border-amber-600 bg-amber-50 text-amber-800'
                        : 'border-slate-900 bg-slate-100 text-slate-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {statusLabel(s)}
                </button>
              );
            })}
          </div>

          <input
            type="text"
            value={draftNote}
            onChange={(e) => setDraftNote(e.target.value)}
            placeholder="Tambah catatan untuk versi aktif..."
            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />

          {hasMetadataChanges && (
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraftStatus(asset.status);
                  setDraftNote('');
                }}
                className="px-2.5 py-1 text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => onRequestSaveMetadata(asset, draftStatus, draftNote)}
                className="px-3 py-1 text-xs font-medium bg-slate-900 text-white rounded hover:bg-slate-800 cursor-pointer"
              >
                Simpan ke Drive
              </button>
            </div>
          )}
        </div>

        {/* Revision History Timeline */}
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-900">Riwayat Versi Drive</h3>
            <span className="font-mono text-[11px] tabular-nums text-slate-500">
              {revisions.length} riwayat
            </span>
          </div>

          {isLoadingRevs ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((k) => (
                <div key={k} className="h-16 rounded-md bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : revsError ? (
            <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>{revsError}</span>
            </div>
          ) : revisions.length === 0 ? (
            <p className="text-xs text-slate-500">Belum ada riwayat revisi tercatat.</p>
          ) : (
            <div className="space-y-2">
              {revisions.map((rev, index) => {
                const isLatest = index === 0;
                return (
                  <div
                    key={rev.id}
                    className={`p-3 rounded-md border text-xs space-y-2 ${
                      isLatest
                        ? 'border-slate-300 bg-slate-50/80'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          v{rev.versionNumber}
                        </span>
                        {isLatest && (
                          <span className="text-[11px] font-medium text-blue-700">Terbaru</span>
                        )}
                        {rev.keepForever && (
                          <span
                            title="Terkunci permanen (tidak dihapus otomatis oleh Google Drive)"
                            className="text-[11px] text-slate-500 inline-flex items-center gap-0.5"
                          >
                            <Pin className="w-3 h-3 text-slate-500" />
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[11px] tabular-nums text-slate-500">
                        {formatBytes(rev.size)}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-500 flex items-center justify-between gap-2">
                      <span className="truncate">
                        {rev.lastModifyingUser?.displayName ||
                          rev.lastModifyingUser?.emailAddress ||
                          'Pengguna Drive'}
                      </span>
                      <span className="font-mono tabular-nums shrink-0">
                        {formatTimestamp(rev.modifiedTime)}
                      </span>
                    </div>

                    {rev.note && (
                      <p className="text-xs text-slate-700 leading-snug pt-0.5">{rev.note}</p>
                    )}

                    {/* Revision Actions */}
                    <div className="flex items-center gap-1 pt-1 border-t border-slate-100">
                      <button
                        type="button"
                        disabled={downloadingRevId === rev.id}
                        onClick={() => handleDownloadRevision(rev)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                      >
                        {downloadingRevId === rev.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Download className="w-3 h-3" />
                        )}
                        <span>Unduh</span>
                      </button>

                      {asset.isVisualComparable && !isLatest && latestRevision && (
                        <button
                          type="button"
                          onClick={() =>
                            onClickCompareRevisions(asset, revisions, rev.id, latestRevision.id)
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                        >
                          <Columns2 className="w-3 h-3" />
                          <span>Bandingkan</span>
                        </button>
                      )}

                      {!isLatest && (
                        <button
                          type="button"
                          onClick={() => onRequestRestoreRevision(asset, rev)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-amber-700 hover:bg-amber-50 rounded cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Pulihkan</span>
                        </button>
                      )}

                      <button
                        type="button"
                        title={
                          rev.keepForever
                            ? 'Lepas kunci permanen'
                            : 'Kunci permanen agar tidak terhapus otomatis'
                        }
                        onClick={() => onRequestToggleKeepForever(asset, rev)}
                        className="ml-auto p-1 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded cursor-pointer"
                      >
                        {rev.keepForever ? (
                          <PinOff className="w-3.5 h-3.5" />
                        ) : (
                          <Pin className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Destructive Zone Footer */}
      <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2 shrink-0">
        <span className="text-[11px] text-slate-500">Hapus aset dari gudang?</span>
        <button
          type="button"
          onClick={() => onRequestTrashAsset(asset)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-600 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Pindah ke Sampah</span>
        </button>
      </div>
    </aside>
  );
};
