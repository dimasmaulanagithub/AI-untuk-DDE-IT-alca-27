import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Columns2,
  SlidersHorizontal,
  Grid,
  ZoomIn,
  ZoomOut,
  Loader2,
  AlertCircle,
  Download,
} from 'lucide-react';
import type { DriveAsset, DriveRevision } from '../types/drive';
import {
  formatBytes,
  formatTimestamp,
} from '../services/driveApi';
import {
  clientFetchRevisionBlob,
  clientListRevisions,
  type DriveConnection,
} from '../services/driveClient';

interface VisualDiffModalProps {
  asset: DriveAsset | null;
  initialRevisions?: DriveRevision[];
  initialLeftRevId?: string;
  initialRightRevId?: string;
  connection: DriveConnection | null;
  onClose: () => void;
  onAuthExpired: () => void;
}

export const VisualDiffModal: React.FC<VisualDiffModalProps> = ({
  asset,
  initialRevisions,
  initialLeftRevId,
  initialRightRevId,
  connection,
  onClose,
  onAuthExpired,
}) => {
  const [revisions, setRevisions] = useState<DriveRevision[]>(initialRevisions || []);
  const [isLoadingList, setIsLoadingList] = useState(false);

  const [leftRevId, setLeftRevId] = useState<string>('');
  const [rightRevId, setRightRevId] = useState<string>('');

  const [leftBlobUrl, setLeftBlobUrl] = useState<string | null>(null);
  const [rightBlobUrl, setRightBlobUrl] = useState<string | null>(null);
  const [isLoadingLeft, setIsLoadingLeft] = useState(false);
  const [isLoadingRight, setIsLoadingRight] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'side-by-side' | 'slider'>('side-by-side');
  const [checkerboard, setCheckerboard] = useState<boolean>(true);
  const [zoom, setZoom] = useState<number>(100);
  const [sliderPercent, setSliderPercent] = useState<number>(50);
  const sliderContainerRef = useRef<HTMLDivElement | null>(null);
  const isDraggingSliderRef = useRef<boolean>(false);

  // Load revisions list if not already supplied
  useEffect(() => {
    if (!asset || !connection) return;
    let cancelled = false;

    const init = async () => {
      let list = initialRevisions && initialRevisions.length > 0 ? initialRevisions : [];
      if (list.length === 0) {
        setIsLoadingList(true);
        try {
          list = await clientListRevisions(asset.id, connection, asset.changelog);
        } catch (err: any) {
          if (err?.name === 'DriveAuthError') {
            onAuthExpired();
            return;
          }
          setErrorMessage(err?.message || 'Gagal memuat daftar versi file.');
        } finally {
          if (!cancelled) setIsLoadingList(false);
        }
      }
      if (cancelled) return;
      setRevisions(list);

      if (list.length >= 2) {
        setLeftRevId(initialLeftRevId || list[1].id);
        setRightRevId(initialRightRevId || list[0].id);
      } else if (list.length === 1) {
        setLeftRevId(list[0].id);
        setRightRevId(list[0].id);
      }

      if (asset.isPdf) {
        setViewMode('side-by-side');
      }
    };

    init();
    return () => {
      cancelled = true;
    };
  }, [asset?.id, initialRevisions, initialLeftRevId, initialRightRevId, connection]);

  // Fetch Left Revision Blob
  useEffect(() => {
    if (!asset || !leftRevId || !connection) return;
    let cancelled = false;
    let objectUrl: string | null = null;

    const load = async () => {
      setIsLoadingLeft(true);
      setErrorMessage(null);
      try {
        const blob = await clientFetchRevisionBlob(asset.id, leftRevId, connection);
        if (cancelled) return;
        const typedBlob =
          asset.isPdf && blob.type !== 'application/pdf'
            ? new Blob([blob], { type: 'application/pdf' })
            : blob;
        objectUrl = URL.createObjectURL(typedBlob);
        setLeftBlobUrl(objectUrl);
      } catch (err: any) {
        if (cancelled) return;
        if (err?.name === 'DriveAuthError') {
          onAuthExpired();
          return;
        }
        setErrorMessage(err?.message || 'Gagal memuat pratinjau versi kiri.');
      } finally {
        if (!cancelled) setIsLoadingLeft(false);
      }
    };

    load();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [asset?.id, asset?.isPdf, leftRevId, connection]);

  // Fetch Right Revision Blob
  useEffect(() => {
    if (!asset || !rightRevId || !connection) return;
    let cancelled = false;
    let objectUrl: string | null = null;

    const load = async () => {
      setIsLoadingRight(true);
      setErrorMessage(null);
      try {
        const blob = await clientFetchRevisionBlob(asset.id, rightRevId, connection);
        if (cancelled) return;
        const typedBlob =
          asset.isPdf && blob.type !== 'application/pdf'
            ? new Blob([blob], { type: 'application/pdf' })
            : blob;
        objectUrl = URL.createObjectURL(typedBlob);
        setRightBlobUrl(objectUrl);
      } catch (err: any) {
        if (cancelled) return;
        if (err?.name === 'DriveAuthError') {
          onAuthExpired();
          return;
        }
        setErrorMessage(err?.message || 'Gagal memuat pratinjau versi kanan.');
      } finally {
        if (!cancelled) setIsLoadingRight(false);
      }
    };

    load();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [asset?.id, asset?.isPdf, rightRevId, connection]);

  // Pointer drag handler for Before/After Slider
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!isDraggingSliderRef.current || !sliderContainerRef.current) return;
      const rect = sliderContainerRef.current.getBoundingClientRect();
      const raw = ((e.clientX - rect.left) / rect.width) * 100;
      setSliderPercent(Math.max(2, Math.min(98, raw)));
    };
    const handlePointerUp = () => {
      isDraggingSliderRef.current = false;
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, []);

  if (!asset) return null;

  const leftRev = revisions.find((r) => r.id === leftRevId);
  const rightRev = revisions.find((r) => r.id === rightRevId);

  const canvasBgClass = checkerboard ? 'checkerboard-bg' : 'bg-slate-100';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-white"
      role="dialog"
      aria-modal="true"
      aria-label={`Perbandingan visual ${asset.name}`}
    >
      {/* Top Bar */}
      <div className="h-14 px-5 border-b border-slate-200 bg-white flex items-center justify-between gap-4 shrink-0">
        <div className="min-w-0">
          <h2 className="font-display text-sm font-semibold text-slate-900 truncate">
            Perbandingan Visual: {asset.name}
          </h2>
          <p className="text-[11px] text-slate-500">
            {revisions.length < 2
              ? 'Baru tersedia 1 versi. Unggah revisi baru untuk membandingkan perubahan antar versi.'
              : 'Pilih dua versi di bawah untuk membandingkan detail desain secara langsung.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {asset.isImage && (
            <>
              {/* Mode Switcher */}
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                <button
                  type="button"
                  onClick={() => setViewMode('side-by-side')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    viewMode === 'side-by-side'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Columns2 className="w-3.5 h-3.5" />
                  <span>Berdampingan</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('slider')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    viewMode === 'slider'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Slider Geser</span>
                </button>
              </div>

              {/* Checkerboard Toggle */}
              <button
                type="button"
                onClick={() => setCheckerboard((prev) => !prev)}
                title="Ubah latar transparansi papan catur"
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                  checkerboard
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Grid className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Transparansi</span>
              </button>

              {/* Zoom */}
              <div className="hidden sm:flex items-center border border-slate-200 rounded-md bg-white">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(50, z - 25))}
                  className="p-1.5 text-slate-600 hover:text-slate-900 cursor-pointer"
                  title="Perkecil"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="px-2 font-mono text-[11px] tabular-nums text-slate-700 border-x border-slate-200">
                  {zoom}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(200, z + 25))}
                  className="p-1.5 text-slate-600 hover:text-slate-900 cursor-pointer"
                  title="Perbesar"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          )}

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" />
            <span>Tutup</span>
          </button>
        </div>
      </div>

      {/* Version Selector Strip */}
      <div className="px-5 py-2.5 border-b border-slate-200 bg-slate-50/80 grid grid-cols-1 sm:grid-cols-2 gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-semibold text-slate-600 whitespace-nowrap">
            Sebelum (Kiri):
          </span>
          <select
            value={leftRevId}
            onChange={(e) => setLeftRevId(e.target.value)}
            disabled={isLoadingList || revisions.length === 0}
            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded focus:outline-none focus:border-blue-600"
          >
            {revisions.map((r) => (
              <option key={r.id} value={r.id}>
                v{r.versionNumber} · {formatTimestamp(r.modifiedTime)} ({formatBytes(r.size)})
              </option>
            ))}
          </select>
          {leftBlobUrl && leftRev && (
            <a
              href={leftBlobUrl}
              download={`v${leftRev.versionNumber}_${asset.name}`}
              title="Unduh versi kiri"
              className="p-1.5 text-slate-500 hover:text-slate-900 bg-white border border-slate-200 rounded"
            >
              <Download className="w-3.5 h-3.5" />
            </a>
          )}
        </div>

        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-semibold text-blue-700 whitespace-nowrap">
            Sesudah (Kanan):
          </span>
          <select
            value={rightRevId}
            onChange={(e) => setRightRevId(e.target.value)}
            disabled={isLoadingList || revisions.length === 0}
            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded focus:outline-none focus:border-blue-600"
          >
            {revisions.map((r) => (
              <option key={r.id} value={r.id}>
                v{r.versionNumber} · {formatTimestamp(r.modifiedTime)} ({formatBytes(r.size)})
              </option>
            ))}
          </select>
          {rightBlobUrl && rightRev && (
            <a
              href={rightBlobUrl}
              download={`v${rightRev.versionNumber}_${asset.name}`}
              title="Unduh versi kanan"
              className="p-1.5 text-slate-500 hover:text-slate-900 bg-white border border-slate-200 rounded"
            >
              <Download className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>

      {/* Main Comparison Viewport */}
      <div className="flex-1 overflow-hidden relative flex flex-col">
        {errorMessage && (
          <div className="m-4 p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {isLoadingList ? (
          <div className="flex-1 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Memuat riwayat versi dari Google Drive...</span>
          </div>
        ) : asset.isPdf ? (
          /* Dual PDF Side-by-Side */
          <div className="flex-1 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 h-full">
            <div className="flex flex-col h-full">
              <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                <span className="font-mono font-semibold text-slate-800">
                  {leftRev ? `v${leftRev.versionNumber}` : 'Versi Kiri'}
                </span>
                <span className="text-slate-500 truncate ml-2">
                  {leftRev?.note || 'Tanpa catatan revisi'}
                </span>
              </div>
              <div className="flex-1 bg-slate-100 relative">
                {isLoadingLeft || !leftBlobUrl ? (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Loader2 className="w-5 h-5 text-slate-500 animate-spin" />
                  </div>
                ) : (
                  <iframe
                    src={leftBlobUrl}
                    title={`PDF ${leftRev ? `v${leftRev.versionNumber}` : 'kiri'}`}
                    className="w-full h-full border-0"
                  />
                )}
              </div>
            </div>

            <div className="flex flex-col h-full">
              <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                <span className="font-mono font-semibold text-blue-700">
                  {rightRev ? `v${rightRev.versionNumber}` : 'Versi Kanan'}
                </span>
                <span className="text-slate-500 truncate ml-2">
                  {rightRev?.note || 'Tanpa catatan revisi'}
                </span>
              </div>
              <div className="flex-1 bg-slate-100 relative">
                {isLoadingRight || !rightBlobUrl ? (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Loader2 className="w-5 h-5 text-slate-500 animate-spin" />
                  </div>
                ) : (
                  <iframe
                    src={rightBlobUrl}
                    title={`PDF ${rightRev ? `v${rightRev.versionNumber}` : 'kanan'}`}
                    className="w-full h-full border-0"
                  />
                )}
              </div>
            </div>
          </div>
        ) : viewMode === 'side-by-side' ? (
          /* Side-by-Side Image / SVG View */
          <div className="flex-1 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 overflow-hidden">
            {/* Left pane */}
            <div className="flex flex-col overflow-hidden">
              <div className="px-4 py-2 bg-white border-b border-slate-200 flex items-center justify-between text-xs">
                <span className="font-mono font-semibold text-slate-800">
                  {leftRev ? `v${leftRev.versionNumber}` : '—'}
                </span>
                <span className="text-slate-500 truncate ml-3">
                  {leftRev?.note || formatTimestamp(leftRev?.modifiedTime)}
                </span>
              </div>
              <div className={`flex-1 overflow-auto p-6 flex items-center justify-center ${canvasBgClass}`}>
                {isLoadingLeft ? (
                  <Loader2 className="w-5 h-5 text-slate-500 animate-spin" />
                ) : leftBlobUrl ? (
                  <img
                    src={leftBlobUrl}
                    alt={`Versi ${leftRev?.versionNumber}`}
                    style={{
                      transform: `scale(${zoom / 100})`,
                      transformOrigin: 'center center',
                    }}
                    className="max-w-full max-h-full object-contain transition-transform duration-150"
                  />
                ) : null}
              </div>
            </div>

            {/* Right pane */}
            <div className="flex flex-col overflow-hidden">
              <div className="px-4 py-2 bg-white border-b border-slate-200 flex items-center justify-between text-xs">
                <span className="font-mono font-semibold text-blue-700">
                  {rightRev ? `v${rightRev.versionNumber}` : '—'}
                </span>
                <span className="text-slate-500 truncate ml-3">
                  {rightRev?.note || formatTimestamp(rightRev?.modifiedTime)}
                </span>
              </div>
              <div className={`flex-1 overflow-auto p-6 flex items-center justify-center ${canvasBgClass}`}>
                {isLoadingRight ? (
                  <Loader2 className="w-5 h-5 text-slate-500 animate-spin" />
                ) : rightBlobUrl ? (
                  <img
                    src={rightBlobUrl}
                    alt={`Versi ${rightRev?.versionNumber}`}
                    style={{
                      transform: `scale(${zoom / 100})`,
                      transformOrigin: 'center center',
                    }}
                    className="max-w-full max-h-full object-contain transition-transform duration-150"
                  />
                ) : null}
              </div>
            </div>
          </div>
        ) : (
          /* Interactive Before / After Slider View */
          <div className={`flex-1 overflow-auto p-6 flex items-center justify-center ${canvasBgClass}`}>
            {isLoadingLeft || isLoadingRight || !leftBlobUrl || !rightBlobUrl ? (
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Menyiapkan perbandingan geser...</span>
              </div>
            ) : (
              <div
                ref={sliderContainerRef}
                onPointerDown={(e) => {
                  isDraggingSliderRef.current = true;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const raw = ((e.clientX - rect.left) / rect.width) * 100;
                  setSliderPercent(Math.max(2, Math.min(98, raw)));
                }}
                className="relative inline-block max-w-full max-h-full select-none cursor-ew-resize border border-slate-300 shadow-sm overflow-hidden"
                style={{
                  transform: `scale(${zoom / 100})`,
                  transformOrigin: 'center center',
                }}
              >
                {/* Right (After) Base Layer */}
                <img
                  src={rightBlobUrl}
                  alt={`Sesudah v${rightRev?.versionNumber}`}
                  draggable={false}
                  className="block max-w-[82vw] max-h-[68vh] object-contain pointer-events-none"
                />

                {/* Left (Before) Clipped Layer */}
                <img
                  src={leftBlobUrl}
                  alt={`Sebelum v${leftRev?.versionNumber}`}
                  draggable={false}
                  style={{
                    clipPath: `inset(0 ${100 - sliderPercent}% 0 0)`,
                  }}
                  className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                />

                {/* Vertical Divider Handle */}
                <div
                  style={{ left: `${sliderPercent}%` }}
                  className="absolute top-0 bottom-0 w-0.5 bg-blue-600 pointer-events-none"
                >
                  <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-blue-600 text-white shadow-md flex items-center justify-center">
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                  </div>
                </div>

                {/* Corner Version Captions */}
                <div className="absolute top-3 left-3 px-2 py-1 rounded bg-slate-900/75 text-white font-mono text-[11px] pointer-events-none">
                  v{leftRev?.versionNumber} (Sebelum)
                </div>
                <div className="absolute top-3 right-3 px-2 py-1 rounded bg-blue-600/85 text-white font-mono text-[11px] pointer-events-none">
                  v{rightRev?.versionNumber} (Sesudah)
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
