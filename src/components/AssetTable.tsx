import React, { useState } from 'react';
import {
  Folder,
  FileImage,
  PenTool,
  FileText,
  Layers,
  File as FileIcon,
  Upload,
  Columns2,
  Link2,
  History,
  ArrowUpDown,
  UploadCloud,
} from 'lucide-react';
import type { DriveAsset, DriveFolderItem } from '../types/drive';
import {
  formatBytes,
  formatTimestamp,
  getFileExtension,
  statusLabel,
} from '../services/driveApi';

export type SortField = 'name' | 'modifiedTime' | 'size' | 'status';
export type SortDirection = 'asc' | 'desc';

interface AssetTableProps {
  folders: DriveFolderItem[];
  assets: DriveAsset[];
  isLoading: boolean;
  selectedAssetId: string | null;
  hasActiveFilters: boolean;
  sortField: SortField;
  sortDirection: SortDirection;
  onToggleSort: (field: SortField) => void;
  onOpenFolder: (folder: DriveFolderItem) => void;
  onSelectAsset: (asset: DriveAsset) => void;
  onDropRevisionOnAsset: (asset: DriveAsset, file: File) => void;
  onClickUploadRevision: (asset: DriveAsset) => void;
  onClickCompareAsset: (asset: DriveAsset) => void;
  onCopyPermanentLink: (asset: DriveAsset) => void;
  onClickUploadNew: () => void;
  onResetFilters: () => void;
}

function AssetIcon({ asset }: { asset: DriveAsset }) {
  const [imgFailed, setImgFailed] = useState(false);

  if (asset.thumbnailLink && !imgFailed && (asset.isImage || asset.isPdf)) {
    return (
      <img
        src={asset.thumbnailLink}
        alt={asset.name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="w-7 h-7 rounded object-cover border border-slate-200 bg-slate-50 shrink-0"
      />
    );
  }

  const iconClass = 'w-4 h-4 shrink-0';
  let inner: React.ReactNode;
  switch (asset.category) {
    case 'image':
      inner = <FileImage className={`${iconClass} text-blue-600`} />;
      break;
    case 'vector':
      inner = <PenTool className={`${iconClass} text-violet-600`} />;
      break;
    case 'pdf':
      inner = <FileText className={`${iconClass} text-red-600`} />;
      break;
    case 'source':
      inner = <Layers className={`${iconClass} text-amber-600`} />;
      break;
    default:
      inner = <FileIcon className={`${iconClass} text-slate-500`} />;
      break;
  }

  return (
    <div className="w-7 h-7 rounded border border-slate-200 bg-slate-50 flex items-center justify-center shrink-0">
      {inner}
    </div>
  );
}

function StatusText({ status }: { status: DriveAsset['status'] }) {
  const colorClass =
    status === 'final'
      ? 'text-emerald-700 font-medium'
      : status === 'review'
      ? 'text-amber-700 font-medium'
      : 'text-slate-600';

  return <span className={`text-xs whitespace-nowrap ${colorClass}`}>{statusLabel(status)}</span>;
}

export const AssetTable: React.FC<AssetTableProps> = ({
  folders,
  assets,
  isLoading,
  selectedAssetId,
  hasActiveFilters,
  sortField,
  sortDirection,
  onToggleSort,
  onOpenFolder,
  onSelectAsset,
  onDropRevisionOnAsset,
  onClickUploadRevision,
  onClickCompareAsset,
  onCopyPermanentLink,
  onClickUploadNew,
  onResetFilters,
}) => {
  const [dragOverAssetId, setDragOverAssetId] = useState<string | null>(null);

  const renderSortIndicator = (field: SortField) => {
    const active = sortField === field;
    return (
      <ArrowUpDown
        className={`w-3 h-3 inline ml-1 transition-opacity ${
          active ? 'text-slate-900 opacity-100' : 'text-slate-400 opacity-60'
        }`}
      />
    );
  };

  if (isLoading) {
    return (
      <div className="w-full overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500 h-9">
              <th className="pl-5 pr-3">Nama Aset</th>
              <th className="px-3 w-20 text-right">Versi</th>
              <th className="px-3 w-24">Status</th>
              <th className="px-3 w-20">Format</th>
              <th className="px-3 w-24 text-right">Ukuran</th>
              <th className="px-3 w-40 text-right">Diperbarui</th>
              <th className="px-3">Catatan Terakhir</th>
              <th className="pl-3 pr-5 w-44 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {Array.from({ length: 8 }).map((_, i) => (
              <tr key={i} className="h-[44px]">
                <td className="pl-5 pr-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded bg-slate-100 animate-pulse shrink-0" />
                    <div className="h-3.5 w-48 bg-slate-100 rounded animate-pulse" />
                  </div>
                </td>
                <td className="px-3">
                  <div className="h-3.5 w-8 ml-auto bg-slate-100 rounded animate-pulse" />
                </td>
                <td className="px-3">
                  <div className="h-3.5 w-12 bg-slate-100 rounded animate-pulse" />
                </td>
                <td className="px-3">
                  <div className="h-3.5 w-10 bg-slate-100 rounded animate-pulse" />
                </td>
                <td className="px-3">
                  <div className="h-3.5 w-14 ml-auto bg-slate-100 rounded animate-pulse" />
                </td>
                <td className="px-3">
                  <div className="h-3.5 w-28 ml-auto bg-slate-100 rounded animate-pulse" />
                </td>
                <td className="px-3">
                  <div className="h-3.5 w-40 bg-slate-100 rounded animate-pulse" />
                </td>
                <td className="pl-3 pr-5">
                  <div className="h-3.5 w-28 ml-auto bg-slate-100 rounded animate-pulse" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const totalItems = folders.length + assets.length;

  if (totalItems === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-20 text-center">
        <div className="w-11 h-11 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center mb-4">
          <UploadCloud className="w-5 h-5 text-slate-500" />
        </div>
        {hasActiveFilters ? (
          <>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Tidak ada aset yang cocok dengan filter
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm">
              Coba ubah kata kunci pencarian, status aset, atau filter tipe file Anda.
            </p>
            <button
              type="button"
              onClick={onResetFilters}
              className="mt-4 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Reset Filter
            </button>
          </>
        ) : (
          <>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Folder ini belum memiliki aset desain
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm">
              Unggah file logo, gambar, vektor, atau template pertama Anda ke folder ini, atau seret
              file langsung ke halaman.
            </p>
            <button
              type="button"
              onClick={onClickUploadNew}
              className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
            >
              Unggah Aset Pertama
            </button>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <thead className="sticky top-0 z-10 bg-slate-50/95 backdrop-blur-xs border-b border-slate-200">
          <tr className="text-[11px] font-semibold text-slate-500 h-9 select-none">
            <th className="pl-5 pr-3">
              <button
                type="button"
                onClick={() => onToggleSort('name')}
                className="hover:text-slate-900 cursor-pointer whitespace-nowrap"
              >
                Nama Aset
                {renderSortIndicator('name')}
              </button>
            </th>
            <th className="px-3 w-20 text-right whitespace-nowrap">Versi</th>
            <th className="px-3 w-24">
              <button
                type="button"
                onClick={() => onToggleSort('status')}
                className="hover:text-slate-900 cursor-pointer whitespace-nowrap"
              >
                Status
                {renderSortIndicator('status')}
              </button>
            </th>
            <th className="px-3 w-20 whitespace-nowrap">Format</th>
            <th className="px-3 w-24 text-right">
              <button
                type="button"
                onClick={() => onToggleSort('size')}
                className="hover:text-slate-900 cursor-pointer whitespace-nowrap"
              >
                Ukuran
                {renderSortIndicator('size')}
              </button>
            </th>
            <th className="px-3 w-40 text-right">
              <button
                type="button"
                onClick={() => onToggleSort('modifiedTime')}
                className="hover:text-slate-900 cursor-pointer whitespace-nowrap"
              >
                Diperbarui
                {renderSortIndicator('modifiedTime')}
              </button>
            </th>
            <th className="px-3 min-w-[180px] whitespace-nowrap">Catatan Terakhir</th>
            <th className="pl-3 pr-5 w-44 text-right whitespace-nowrap">Aksi</th>
          </tr>
        </thead>

        <tbody className="divide-y divide-slate-100 text-[13px]">
          {/* Subfolder rows (shown only when no type/status filter hides them, or always at top when browsing) */}
          {folders.map((folder) => (
            <tr
              key={`folder-${folder.id}`}
              onClick={() => onOpenFolder(folder)}
              className="h-[42px] hover:bg-slate-50/90 transition-colors cursor-pointer group"
            >
              <td className="pl-5 pr-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded border border-slate-200 bg-slate-50 flex items-center justify-center shrink-0">
                    <Folder className="w-4 h-4 text-slate-600" />
                  </div>
                  <span className="font-medium text-slate-900 truncate group-hover:text-blue-700">
                    {folder.name}
                  </span>
                </div>
              </td>
              <td className="px-3 text-right font-mono text-xs text-slate-400">—</td>
              <td className="px-3 text-xs text-slate-400">Folder</td>
              <td className="px-3 font-mono text-[11px] text-slate-400">—</td>
              <td className="px-3 text-right font-mono text-xs text-slate-400">—</td>
              <td className="px-3 text-right font-mono text-xs tabular-nums text-slate-500">
                {formatTimestamp(folder.modifiedTime)}
              </td>
              <td className="px-3 text-xs text-slate-400">Buka subfolder</td>
              <td className="pl-3 pr-5 text-right">
                <span className="text-xs font-medium text-slate-500 group-hover:text-blue-600">
                  Buka
                </span>
              </td>
            </tr>
          ))}

          {/* Design Asset Rows */}
          {assets.map((asset) => {
            const isSelected = asset.id === selectedAssetId;
            const isDragTarget = asset.id === dragOverAssetId;
            const ext = getFileExtension(asset.name).toUpperCase() || 'FILE';
            const versionDisplay = asset.trackedVersionCount
              ? `v${asset.trackedVersionCount}`
              : asset.version
              ? `r${asset.version}`
              : 'v1';

            return (
              <tr
                key={asset.id}
                onClick={() => onSelectAsset(asset)}
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes('Files')) {
                    e.preventDefault();
                    e.stopPropagation();
                    setDragOverAssetId(asset.id);
                  }
                }}
                onDragLeave={(e) => {
                  e.stopPropagation();
                  if (dragOverAssetId === asset.id) {
                    setDragOverAssetId(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setDragOverAssetId(null);
                  const droppedFile = e.dataTransfer.files?.[0];
                  if (droppedFile) {
                    onDropRevisionOnAsset(asset, droppedFile);
                  }
                }}
                className={`h-[44px] transition-colors cursor-pointer group ${
                  isDragTarget
                    ? 'bg-blue-50 ring-1 ring-inset ring-blue-500'
                    : isSelected
                    ? 'bg-slate-100/90'
                    : 'hover:bg-slate-50/90'
                }`}
              >
                <td className="pl-5 pr-3 max-w-[300px]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AssetIcon asset={asset} />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-slate-900 truncate" title={asset.name}>
                        {isDragTarget ? `Lepas file untuk revisi: ${asset.name}` : asset.name}
                      </div>
                    </div>
                  </div>
                </td>

                <td className="px-3 text-right font-mono text-xs tabular-nums text-slate-700 font-medium whitespace-nowrap">
                  {versionDisplay}
                </td>

                <td className="px-3">
                  <StatusText status={asset.status} />
                </td>

                <td className="px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                  {ext}
                </td>

                <td className="px-3 text-right font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                  {formatBytes(asset.size)}
                </td>

                <td className="px-3 text-right font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                  {formatTimestamp(asset.modifiedTime)}
                </td>

                <td className="px-3 max-w-[240px]">
                  <span
                    className="block truncate text-xs text-slate-500"
                    title={asset.latestNote || undefined}
                  >
                    {asset.latestNote || '—'}
                  </span>
                </td>

                <td
                  className="pl-3 pr-5 text-right whitespace-nowrap"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="inline-flex items-center justify-end gap-1">
                    <button
                      type="button"
                      title="Unggah revisi baru (timpa tanpa rename)"
                      onClick={() => onClickUploadRevision(asset)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 hover:text-blue-700 hover:bg-blue-50 rounded transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span className="hidden xl:inline">Revisi</span>
                    </button>

                    {asset.isVisualComparable && (
                      <button
                        type="button"
                        title="Bandingkan versi secara visual"
                        onClick={() => onClickCompareAsset(asset)}
                        className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded transition-colors cursor-pointer"
                      >
                        <Columns2 className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      title="Salin tautan permanen versi terbaru"
                      onClick={() => onCopyPermanentLink(asset)}
                      className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded transition-colors cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      title="Lihat riwayat versi"
                      onClick={() => onSelectAsset(asset)}
                      className={`p-1.5 rounded transition-colors cursor-pointer ${
                        isSelected
                          ? 'text-blue-700 bg-blue-50'
                          : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                      }`}
                    >
                      <History className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
