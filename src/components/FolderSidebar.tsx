import React, { useState } from 'react';
import {
  ChevronRight,
  ChevronDown,
  Folder,
  FolderOpen,
  FolderPlus,
  Loader2,
  Settings2,
  Image as ImageIcon,
  PenTool,
  FileText,
  Layers,
  File,
  LayoutGrid,
} from 'lucide-react';
import type { AssetStatus, AssetTypeCategory, FolderTreeNode } from '../types/drive';
import {
  DEFAULT_ROOT_FOLDER_ID,
  extractFolderIdFromInput,
} from '../services/driveApi';

interface FolderSidebarProps {
  rootFolderId: string;
  rootNode: FolderTreeNode | null;
  activeFolderId: string;
  typeFilter: AssetTypeCategory;
  statusFilter: AssetStatus | 'all';
  assetCountsByType: Record<AssetTypeCategory, number>;
  assetCountsByStatus: Record<AssetStatus | 'all', number>;
  onSelectFolder: (folderId: string) => void;
  onToggleExpandFolder: (folderId: string) => void;
  onSelectTypeFilter: (category: AssetTypeCategory) => void;
  onSelectStatusFilter: (status: AssetStatus | 'all') => void;
  onRequestCreateSubfolder: () => void;
  onChangeRootFolderId: (newRootId: string) => void;
}

const TYPE_ITEMS: Array<{
  key: AssetTypeCategory;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'all', label: 'Semua Tipe', icon: LayoutGrid },
  { key: 'image', label: 'Gambar (PNG/JPG)', icon: ImageIcon },
  { key: 'vector', label: 'Vektor & SVG', icon: PenTool },
  { key: 'pdf', label: 'Dokumen PDF', icon: FileText },
  { key: 'source', label: 'Desain Sumber', icon: Layers },
  { key: 'other', label: 'Lainnya', icon: File },
];

export const FolderSidebar: React.FC<FolderSidebarProps> = ({
  rootFolderId,
  rootNode,
  activeFolderId,
  typeFilter,
  statusFilter,
  assetCountsByType,
  assetCountsByStatus,
  onSelectFolder,
  onToggleExpandFolder,
  onSelectTypeFilter,
  onSelectStatusFilter,
  onRequestCreateSubfolder,
  onChangeRootFolderId,
}) => {
  const [isEditingRoot, setIsEditingRoot] = useState(false);
  const [rootInput, setRootInput] = useState(rootFolderId);
  const [rootError, setRootError] = useState<string | null>(null);

  const handleSubmitRoot = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = extractFolderIdFromInput(rootInput);
    if (!parsed) {
      setRootError('Tautan atau ID folder tidak valid.');
      return;
    }
    setRootError(null);
    setIsEditingRoot(false);
    onChangeRootFolderId(parsed);
  };

  const renderTreeNode = (node: FolderTreeNode, depth = 0) => {
    const isActive = node.id === activeFolderId;
    const hasChildren = node.children.length > 0;
    const showExpandBtn = !node.isLoaded || hasChildren;

    return (
      <div key={node.id}>
        <div
          className={`group flex items-center gap-1 pr-2 py-1.5 rounded-md text-[13px] transition-colors cursor-pointer ${
            isActive
              ? 'bg-blue-50 text-blue-700 font-medium'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          onClick={() => onSelectFolder(node.id)}
        >
          <button
            type="button"
            aria-label={node.isExpanded ? 'Tutup subfolder' : 'Buka subfolder'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleExpandFolder(node.id);
            }}
            className={`w-4 h-4 flex items-center justify-center rounded text-slate-400 hover:text-slate-700 shrink-0 ${
              showExpandBtn ? 'visible' : 'invisible'
            }`}
          >
            {node.isLoading ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : node.isExpanded ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
          </button>

          {isActive || node.isExpanded ? (
            <FolderOpen
              className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-600' : 'text-slate-500'}`}
            />
          ) : (
            <Folder className="w-4 h-4 shrink-0 text-slate-400 group-hover:text-slate-600" />
          )}

          <span className="truncate flex-1 ml-1">{node.name}</span>
        </div>

        {node.isExpanded && node.children.length > 0 && (
          <div className="mt-0.5">
            {node.children.map((child) => renderTreeNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className="w-64 shrink-0 border-r border-slate-200 bg-slate-50/70 flex flex-col h-full select-none">
      {/* Sidebar Root Strip */}
      <div className="h-11 px-4 border-b border-slate-200 flex items-center justify-between gap-2 bg-white">
        <span className="text-xs font-semibold text-slate-700 truncate">
          Struktur Folder Drive
        </span>
        <button
          type="button"
          title="Ganti Folder Utama Google Drive"
          onClick={() => {
            setRootInput(rootFolderId);
            setRootError(null);
            setIsEditingRoot((prev) => !prev);
          }}
          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors cursor-pointer shrink-0"
        >
          <Settings2 className="w-3.5 h-3.5" />
          <span>Ganti</span>
        </button>
      </div>

      {/* Inline Root Folder Switcher */}
      {isEditingRoot && (
        <form
          onSubmit={handleSubmitRoot}
          className="p-3 border-b border-slate-200 bg-white space-y-2"
        >
          <label className="block text-[11px] font-medium text-slate-600">
            Tautan / ID Folder Google Drive
          </label>
          <input
            type="text"
            value={rootInput}
            onChange={(e) => setRootInput(e.target.value)}
            placeholder="Tempel link folder Drive..."
            className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
          {rootError && <p className="text-[11px] text-red-600">{rootError}</p>}
          <div className="flex items-center gap-1.5">
            <button
              type="submit"
              className="px-2.5 py-1 text-[11px] font-medium bg-slate-900 text-white rounded hover:bg-slate-800 cursor-pointer"
            >
              Muat
            </button>
            {rootFolderId !== DEFAULT_ROOT_FOLDER_ID && (
              <button
                type="button"
                onClick={() => {
                  setRootInput(DEFAULT_ROOT_FOLDER_ID);
                  setIsEditingRoot(false);
                  onChangeRootFolderId(DEFAULT_ROOT_FOLDER_ID);
                }}
                className="px-2 py-1 text-[11px] font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                Default
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsEditingRoot(false)}
              className="px-2 py-1 text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer ml-auto"
            >
              Batal
            </button>
          </div>
        </form>
      )}

      {/* Scrollable Navigation Sections */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {/* Subfolder Tree */}
        <div>
          <div className="flex items-center justify-between px-2 mb-2">
            <span className="text-xs font-semibold text-slate-500">Folder Drive</span>
            <button
              type="button"
              onClick={onRequestCreateSubfolder}
              title="Buat subfolder baru di folder aktif"
              className="flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>Baru</span>
            </button>
          </div>

          {rootNode ? (
            renderTreeNode(rootNode, 0)
          ) : (
            <div className="px-2 py-2 space-y-2">
              <div className="h-6 bg-slate-200/70 rounded animate-pulse" />
              <div className="h-6 bg-slate-200/50 rounded animate-pulse ml-4" />
            </div>
          )}
        </div>

        {/* Status Quick Filters */}
        <div className="border-t border-slate-200 pt-4">
          <div className="px-2 mb-2">
            <span className="text-xs font-semibold text-slate-500">Status Aset</span>
          </div>
          <div className="space-y-0.5">
            {(
              [
                { key: 'all', label: 'Semua Status', tone: 'text-slate-700' },
                { key: 'final', label: 'Final', tone: 'text-emerald-700' },
                { key: 'review', label: 'Revisi', tone: 'text-amber-700' },
                { key: 'draft', label: 'Draft', tone: 'text-slate-600' },
              ] as const
            ).map((item) => {
              const active = statusFilter === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onSelectStatusFilter(item.key)}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-[13px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-200/80 text-slate-900 font-medium'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <span className={active ? 'text-slate-900' : item.tone}>{item.label}</span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-500">
                    {assetCountsByStatus[item.key] ?? 0}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* File Type Filters */}
        <div className="border-t border-slate-200 pt-4">
          <div className="px-2 mb-2">
            <span className="text-xs font-semibold text-slate-500">Tipe File</span>
          </div>
          <div className="space-y-0.5">
            {TYPE_ITEMS.map(({ key, label, icon: Icon }) => {
              const active = typeFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onSelectTypeFilter(key)}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-[13px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-200/80 text-slate-900 font-medium'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Icon className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">{label}</span>
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-500 ml-2">
                    {assetCountsByType[key] ?? 0}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Footer ID Reference */}
      <div className="px-4 py-2.5 border-t border-slate-200 bg-white text-[11px] text-slate-500 flex items-center justify-between gap-2">
        <span className="truncate">ID Root</span>
        <span className="font-mono text-[10px] text-slate-600 truncate max-w-[140px]" title={rootFolderId}>
          {rootFolderId}
        </span>
      </div>
    </aside>
  );
};
