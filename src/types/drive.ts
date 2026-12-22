export type AssetStatus = 'draft' | 'review' | 'final';

export type AssetTypeCategory = 'all' | 'image' | 'vector' | 'pdf' | 'source' | 'other';

export interface ChangelogEntry {
  revisionId?: string;
  versionLabel?: string;
  note: string;
  status?: AssetStatus;
  timestamp: string;
  author?: string;
}

export interface DriveAsset {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  modifiedTime: string;
  createdTime?: string;
  thumbnailLink?: string;
  webViewLink?: string;
  webContentLink?: string;
  iconLink?: string;
  parents?: string[];
  version?: string;
  headRevisionId?: string;
  lastModifyingUser?: {
    displayName?: string;
    emailAddress?: string;
    photoLink?: string;
  };
  status: AssetStatus;
  latestNote: string;
  changelog: ChangelogEntry[];
  plainDescription: string;
  trackedVersionCount?: number;
  category: Exclude<AssetTypeCategory, 'all'>;
  isVisualComparable: boolean;
  isImage: boolean;
  isPdf: boolean;
  appProperties?: Record<string, string>;
}

export interface DriveFolderItem {
  id: string;
  name: string;
  parents?: string[];
  modifiedTime?: string;
}

export interface FolderTreeNode {
  id: string;
  name: string;
  parentId: string | null;
  children: FolderTreeNode[];
  isLoaded: boolean;
  isLoading: boolean;
  isExpanded: boolean;
}

export interface BreadcrumbItem {
  id: string;
  name: string;
}

export interface DriveRevision {
  id: string;
  versionNumber: number;
  mimeType: string;
  modifiedTime: string;
  size: number;
  keepForever: boolean;
  originalFilename?: string;
  lastModifyingUser?: {
    displayName?: string;
    emailAddress?: string;
  };
  note?: string;
  status?: AssetStatus;
}

export interface SharePermissionSummary {
  isAnyoneReader: boolean;
  anyonePermissionId?: string;
  totalPermissions: number;
}

export interface PendingConfirmAction {
  title: string;
  description: string;
  detailItems?: Array<{ label: string; value: string }>;
  confirmLabel: string;
  tone: 'primary' | 'danger';
  onConfirm: () => Promise<void>;
}
