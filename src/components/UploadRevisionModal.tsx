import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Upload,
  FileCheck2,
  GitBranch,
  Lock,
  Loader2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import type { AssetStatus, DriveAsset } from '../types/drive';
import {
  formatBytes,
  normalizeAssetBaseName,
  statusLabel,
} from '../services/driveApi';

interface UploadRevisionModalProps {
  isOpen: boolean;
  initialFile: File | null;
  lockedTargetAsset: DriveAsset | null;
  folderAssets: DriveAsset[];
  activeFolderName: string;
  onClose: () => void;
  onConfirmUploadNew: (params: {
    file: File;
    customFileName: string;
    status: AssetStatus;
    note: string;
    keepForever: boolean;
  }) => Promise<void>;
  onConfirmUploadRevision: (params: {
    targetAsset: DriveAsset;
    file: File;
    status: AssetStatus;
    note: string;
    keepForever: boolean;
  }) => Promise<void>;
}

export const UploadRevisionModal: React.FC<UploadRevisionModalProps> = ({
  isOpen,
  initialFile,
  lockedTargetAsset,
  folderAssets,
  activeFolderName,
  onClose,
  onConfirmUploadNew,
  onConfirmUploadRevision,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(initialFile);
  const [mode, setMode] = useState<'revision' | 'new'>(lockedTargetAsset ? 'revision' : 'new');
  const [selectedTargetId, setSelectedTargetId] = useState<string>(lockedTargetAsset?.id || '');
  const [customFileName, setCustomFileName] = useState<string>(initialFile?.name || '');
  const [status, setStatus] = useState<AssetStatus>(lockedTargetAsset?.status || 'review');
  const [note, setNote] = useState<string>('');
  const [keepForever, setKeepForever] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Detect smart name match against existing files in the active folder
  const autoMatchedAsset = useMemo(() => {
    if (lockedTargetAsset) return lockedTargetAsset;
    if (!selectedFile) return null;
    const exact = folderAssets.find(
      (a) => a.name.toLowerCase() === selectedFile.name.toLowerCase()
    );
    if (exact) return exact;

    const normalizedIncoming = normalizeAssetBaseName(selectedFile.name);
    if (!normalizedIncoming) return null;
    return (
      folderAssets.find((a) => normalizeAssetBaseName(a.name) === normalizedIncoming) || null
    );
  }, [lockedTargetAsset, selectedFile, folderAssets]);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedFile(initialFile);
    setCustomFileName(initialFile?.name || '');
    setNote('');
    setKeepForever(true);
    setErrorMessage(null);

    if (lockedTargetAsset) {
      setMode('revision');
      setSelectedTargetId(lockedTargetAsset.id);
      setStatus(lockedTargetAsset.status);
    } else if (initialFile) {
      const exact = folderAssets.find(
        (a) => a.name.toLowerCase() === initialFile.name.toLowerCase()
      );
      const norm = normalizeAssetBaseName(initialFile.name);
      const fuzzy = norm
        ? folderAssets.find((a) => normalizeAssetBaseName(a.name) === norm)
        : undefined;
      const match = exact || fuzzy;
      if (match) {
        setMode('revision');
        setSelectedTargetId(match.id);
        setStatus(match.status);
      } else {
        setMode('new');
        setSelectedTargetId('');
        setStatus('draft');
      }
    } else {
      setMode('new');
      setSelectedTargetId('');
      setStatus('draft');
    }
  }, [isOpen, initialFile, lockedTargetAsset, folderAssets]);

  if (!isOpen) return null;

  const activeTargetAsset =
    lockedTargetAsset || folderAssets.find((a) => a.id === selectedTargetId) || null;

  const handleFileChosen = (file: File) => {
    setSelectedFile(file);
    setCustomFileName(file.name);
    setErrorMessage(null);
    if (!lockedTargetAsset) {
      const exact = folderAssets.find((a) => a.name.toLowerCase() === file.name.toLowerCase());
      const norm = normalizeAssetBaseName(file.name);
      const fuzzy = norm
        ? folderAssets.find((a) => normalizeAssetBaseName(a.name) === norm)
        : undefined;
      const match = exact || fuzzy;
      if (match) {
        setMode('revision');
        setSelectedTargetId(match.id);
        setStatus(match.status);
      } else {
        setMode('new');
        setSelectedTargetId('');
        setStatus('draft');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setErrorMessage('Pilih file desain terlebih dahulu.');
      return;
    }

    if (mode === 'revision' && !activeTargetAsset) {
      setErrorMessage('Pilih aset tujuan yang akan ditimpa dengan revisi baru.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      if (mode === 'revision' && activeTargetAsset) {
        await onConfirmUploadRevision({
          targetAsset: activeTargetAsset,
          file: selectedFile,
          status,
          note,
          keepForever,
        });
      } else {
        await onConfirmUploadNew({
          file: selectedFile,
          customFileName: customFileName.trim() || selectedFile.name,
          status,
          note,
          keepForever,
        });
      }
      onClose();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Gagal mengunggah file ke Google Drive.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const currentVersionNum = activeTargetAsset?.trackedVersionCount || 1;
  const nextVersionLabel = `v${currentVersionNum + 1}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <GitBranch className="w-4 h-4 text-blue-600 shrink-0" />
            <h2
              id="upload-modal-title"
              className="font-display text-sm font-semibold text-slate-900 truncate"
            >
              {mode === 'revision'
                ? 'Konfirmasi Unggah Revisi Versi Baru'
                : 'Konfirmasi Unggah Aset Baru'}
            </h2>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* File Drop / Picker */}
          <div>
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileChosen(file);
              }}
            />

            {!selectedFile ? (
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) handleFileChosen(f);
                }}
                onClick={() => fileInputRef.current?.click()}
                className="border border-dashed border-slate-300 rounded-lg p-6 text-center bg-slate-50/70 hover:bg-slate-50 hover:border-blue-500 transition-colors cursor-pointer"
              >
                <Upload className="w-5 h-5 text-slate-500 mx-auto mb-2" />
                <p className="text-xs font-medium text-slate-800">
                  Klik untuk memilih file desain atau seret ke sini
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Mendukung PNG, JPG, SVG, PDF, PSD, AI, Figma, ZIP, dan lainnya
                </p>
              </div>
            ) : (
              <div className="border border-slate-200 rounded-md p-3 bg-slate-50/70 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileCheck2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-900 truncate">
                      {selectedFile.name}
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-500">
                      {formatBytes(selectedFile.size)} · {selectedFile.type || 'application/octet-stream'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer shrink-0"
                >
                  Ganti File
                </button>
              </div>
            )}
          </div>

          {/* Auto-Match Banner if matched automatically */}
          {!lockedTargetAsset && autoMatchedAsset && selectedFile && (
            <div className="p-3 rounded-md border border-blue-200 bg-blue-50/70 flex items-start gap-2.5 text-xs text-blue-900">
              <Sparkles className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-medium">
                  Cocok otomatis dengan aset yang sudah ada: <span className="font-mono">{autoMatchedAsset.name}</span>
                </p>
                <p className="text-blue-800/80 text-[11px]">
                  Anda tidak perlu menghapus atau rename manual. File lama akan otomatis tersimpan di riwayat versi Google Drive.
                </p>
              </div>
            </div>
          )}

          {/* Mode Switcher (only when not locked to a specific row) */}
          {!lockedTargetAsset && folderAssets.length > 0 && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => {
                  setMode('revision');
                  if (!selectedTargetId && (autoMatchedAsset || folderAssets[0])) {
                    const fallback = autoMatchedAsset || folderAssets[0];
                    setSelectedTargetId(fallback.id);
                    setStatus(fallback.status);
                  }
                }}
                className={`flex-1 py-1.5 px-3 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'revision'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Timpa Aset Existing (Revisi)
              </button>
              <button
                type="button"
                onClick={() => setMode('new')}
                className={`flex-1 py-1.5 px-3 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'new'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Unggah Sebagai Aset Baru
              </button>
            </div>
          )}

          {/* Target Asset Selector or Clean Filename Input */}
          {mode === 'revision' ? (
            <div className="space-y-2.5">
              {!lockedTargetAsset && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Aset yang Diperbarui
                  </label>
                  <select
                    value={selectedTargetId}
                    onChange={(e) => {
                      setSelectedTargetId(e.target.value);
                      const found = folderAssets.find((a) => a.id === e.target.value);
                      if (found) setStatus(found.status);
                    }}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  >
                    <option value="">-- Pilih aset tujuan --</option>
                    {folderAssets.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({formatBytes(a.size)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {activeTargetAsset && (
                <dl className="border border-slate-200 rounded-md bg-slate-50/70 divide-y divide-slate-200 text-xs">
                  <div className="px-3 py-2 flex items-center justify-between gap-3">
                    <dt className="text-slate-500">Nama file tetap bersih</dt>
                    <dd className="font-mono font-medium text-slate-900 truncate">
                      {activeTargetAsset.name}
                    </dd>
                  </div>
                  <div className="px-3 py-2 flex items-center justify-between gap-3">
                    <dt className="text-slate-500">Transisi versi</dt>
                    <dd className="font-mono tabular-nums font-medium text-blue-700">
                      v{currentVersionNum} → {nextVersionLabel}
                    </dd>
                  </div>
                  <div className="px-3 py-2 flex items-center justify-between gap-3">
                    <dt className="text-slate-500">Tautan permanen Drive</dt>
                    <dd className="text-emerald-700 font-medium">Tetap sama (tidak berubah)</dd>
                  </div>
                </dl>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                Nama File di Folder <span className="font-semibold">{activeFolderName}</span>
              </label>
              <input
                type="text"
                value={customFileName}
                onChange={(e) => setCustomFileName(e.target.value)}
                placeholder="Contoh: Logo-Utama.svg"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              <p className="text-[11px] text-slate-500">
                Tip: Gunakan nama bersih tanpa akhiran <span className="font-mono">_v1</span> atau{' '}
                <span className="font-mono">_final</span> agar revisi selanjutnya tetap rapi.
              </p>
            </div>
          )}

          {/* Status Selector */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Status Aset
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['draft', 'review', 'final'] as AssetStatus[]).map((s) => {
                const active = status === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStatus(s)}
                    className={`py-2 px-3 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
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
          </div>

          {/* Changelog Note */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Catatan Revisi (Changelog)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                mode === 'revision'
                  ? 'Contoh: Perbaiki kerning tipografi dan kontras warna tombol CTA'
                  : 'Contoh: Versi awal aset brand guidelines 2026'
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-none"
            />
          </div>

          {/* Keep Revision Forever */}
          <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={keepForever}
              onChange={(e) => setKeepForever(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
            <span className="leading-relaxed">
              <span className="font-medium text-slate-900 inline-flex items-center gap-1">
                <Lock className="w-3 h-3 text-slate-500" />
                Kunci versi secara permanen di Google Drive
              </span>
              <span className="block text-[11px] text-slate-500">
                Mencegah Google Drive menghapus riwayat versi ini secara otomatis setelah 30 hari.
              </span>
            </span>
          </label>

          {errorMessage && (
            <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-500">
            Perubahan akan langsung disimpan ke Google Drive.
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !selectedFile}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {isSubmitting
                  ? 'Mengunggah...'
                  : mode === 'revision'
                  ? `Konfirmasi Timpa (${nextVersionLabel})`
                  : 'Konfirmasi Unggah'}
              </span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
