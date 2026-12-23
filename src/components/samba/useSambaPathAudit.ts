import { useEffect, useRef } from 'react';
import { SambaConfig, SambaShareNode } from '../../types';
import { checkPathDirtyState } from '../../utils/sambaExplorerHelpers';
import { sanitizeSambaPath } from '../../utils/pathSanitizer';
import { sanitizationTracker } from '../../utils/sanitizationTracker';
import { pathDebugLogger } from '../../utils/debugPathLogger';
import { logger } from '../../utils/loggerService';
import { getMountPathForConfig } from './sambaTreeUtils';

export function useSambaPathAudit(
  sambaTree: SambaShareNode[],
  sambaConfig: SambaConfig
): void {
  const lastAuditedTreeRef = useRef<SambaShareNode[] | null>(null);

  useEffect(() => {
    if (!sambaTree || sambaTree.length === 0 || lastAuditedTreeRef.current === sambaTree) return;
    lastAuditedTreeRef.current = sambaTree;

    const timer = setTimeout(() => {
      let recorded = 0;
      let dirtyCount = 0;
      const MAX_AUDIT_NODES = 120;

      const logNodesRecursive = (nodes: SambaShareNode[]) => {
        for (const node of nodes) {
          if (recorded >= MAX_AUDIT_NODES) return;
          const dirtyCheck = checkPathDirtyState(node.path);
          if (dirtyCheck.isDirty || recorded < 40) {
            const resolved = getMountPathForConfig(node.path, sambaConfig);
            sanitizationTracker.recordTransform(node.path, {
              nodeName: node.name,
              nodeType: node.type,
              source: 'Folder Traversal',
            });
            if (dirtyCheck.isDirty) {
              dirtyCount++;
              pathDebugLogger.log({
                eventType: 'scan_node',
                rawPath: node.path,
                resolvedPath: resolved,
                sanitizedPath: sanitizeSambaPath(node.path),
                isDirty: dirtyCheck.isDirty,
                dirtyReason: dirtyCheck.reason,
                nodeName: node.name,
                nodeType: node.type,
                details: {
                  id: node.id,
                  size: node.size,
                  hasNfo: node.hasNfo,
                  matchedMedia: node.matchedMedia,
                },
              });
            }
            recorded++;
          }
          if (node.children && node.children.length > 0) logNodesRecursive(node.children);
        }
      };

      logNodesRecursive(sambaTree);
      if (dirtyCount > 0) {
        logger.debug(
          `Path audit inspected ${recorded} nodes (${dirtyCount} dirty paths flagged).`,
          'Scanner'
        );
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [sambaTree, sambaConfig]);
}
