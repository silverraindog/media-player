import type { SambaConfig, SambaShareNode } from '../../types';
import { getFileCategory, getFileExtension } from '../../utils/mediaExtractor';

export interface FolderPreviewFile {
  name: string;
  size?: string;
  ext: string;
  category: string;
}

export function getMountPathForConfig(pathStr: string, sambaConfig: SambaConfig): string {
  let cleanSub = (pathStr || '').replace(/\\/g, '/').trim();

  // Strip leading smb:// or smb:\\ or // or \\
  cleanSub = cleanSub.replace(/^(smb:)?\/\/([^\/]+)\/([^\/]+)\/?/i, '');
  cleanSub = cleanSub.replace(/^\\\\([^\\]+)\\([^\\]+)\\\/?/i, '');

  // Strip leading /Volumes/<share>/ or /mnt/<share>/
  const share = sambaConfig.share || 'media';
  const volumeRegex = new RegExp(`^\\/?Volumes\\/${share}\\/`, 'i');
  const mntRegex = new RegExp(`^\\/?mnt\\/${share}\\/`, 'i');
  cleanSub = cleanSub.replace(volumeRegex, '');
  cleanSub = cleanSub.replace(mntRegex, '');

  // Prepend the actual configured base mount path (respecting Volume vs Volumes)
  const baseMount = sambaConfig.mountPath || sambaConfig.baseMountPath || `/Volumes/${share}`;
  const cleanBase = baseMount.replace(/\/+$/, '');
  cleanSub = cleanSub.replace(/^\/+/, '');

  return `${cleanBase}/${cleanSub}`;
}

export function countAllFiles(nodes: SambaShareNode[]): number {
  let count = 0;
  const walk = (nodesList: SambaShareNode[]) => {
    nodesList.forEach((n) => {
      if (n.type === 'file') count++;
      if (n.children) walk(n.children);
    });
  };
  walk(nodes);
  return count;
}

export function getFolderPreviewFiles(node: SambaShareNode): FolderPreviewFile[] {
  const files: FolderPreviewFile[] = [];
  const collect = (current: SambaShareNode) => {
    if (files.length >= 5) return;
    if (current.type === 'file') {
      const ext = getFileExtension(current.name);
      const category = getFileCategory(current.name);
      files.push({
        name: current.name,
        size: current.size,
        ext,
        category,
      });
    } else if (current.children) {
      for (const child of current.children) {
        collect(child);
        if (files.length >= 5) break;
      }
    }
  };
  if (node.children) {
    for (const child of node.children) {
      collect(child);
      if (files.length >= 5) break;
    }
  }
  return files;
}

export function countTotalFilesInFolder(node: SambaShareNode): number {
  let count = 0;
  const walk = (n: SambaShareNode) => {
    if (n.type === 'file') count++;
    if (n.children) n.children.forEach(walk);
  };
  if (node.children) node.children.forEach(walk);
  return count;
}

export function countTotalFoldersInFolder(node: SambaShareNode): number {
  let count = 0;
  const walk = (n: SambaShareNode) => {
    if (n.type === 'folder') count++;
    if (n.children) n.children.forEach(walk);
  };
  if (node.children) node.children.forEach(walk);
  return count;
}
