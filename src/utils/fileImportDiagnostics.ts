export function logFullFileDiagnostics(
  source: 'selected' | 'dropped',
  filesArray: File[],
  dataTransfer?: DataTransfer
): void {
  if (!import.meta.env.DEV) return;

  const inspectedFiles = filesArray.map((file, index) => {
    const ownProps: Record<string, any> = {};
    try {
      for (const key of Object.getOwnPropertyNames(file)) {
        const val = (file as any)[key];
        if (typeof val !== 'function') ownProps[key] = val;
      }
    } catch (err) {
      console.warn('[MediaSearch] Diagnostic file ownProps inspection error:', err);
    }

    const protoProps: Record<string, any> = {};
    try {
      const proto = Object.getPrototypeOf(file);
      if (proto) {
        for (const key of Object.getOwnPropertyNames(proto)) {
          if (key === 'constructor') continue;
          try {
            const val = (file as any)[key];
            if (typeof val !== 'function') protoProps[key] = val;
          } catch (propErr) {
            console.warn(`[MediaSearch] Diagnostic prototype property read error (${key}):`, propErr);
          }
        }
      }
    } catch (err) {
      console.warn('[MediaSearch] Diagnostic file prototype inspection error:', err);
    }

    return {
      index,
      source,
      name: file.name,
      size: file.size,
      type: file.type,
      lastModified: file.lastModified,
      lastModifiedISO: file.lastModified ? new Date(file.lastModified).toISOString() : null,
      webkitRelativePath: file.webkitRelativePath,
      nativePath: (file as any).path ?? null,
      constructorName: file?.constructor?.name ?? null,
      isFileInstance: file instanceof File,
      isBlobInstance: file instanceof Blob,
      ownProps,
      protoProps,
      rawFile: file,
    };
  });

  console.group(`[Diagnostic Import] Inspecting ${filesArray.length} ${source} File object(s) BEFORE parser runs`);
  console.table(
    inspectedFiles.map(({ index, source: src, name, size, type, lastModified, webkitRelativePath, nativePath, constructorName }) => ({
      index,
      source: src,
      name,
      size,
      type: type || '(empty)',
      lastModified,
      webkitRelativePath: webkitRelativePath || '(empty)',
      nativePath: nativePath ?? '(none)',
      constructorName,
    }))
  );
  inspectedFiles.forEach((entry) => {
    console.log(`[Diagnostic Import] File[${entry.index}] full inspection:`, entry);
  });
  if (dataTransfer) {
    const itemsSummary = Array.from(dataTransfer.items || []).map((item, idx) => {
      let entryFullPath: string | null = null;
      try {
        const webkitEntry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
        entryFullPath = webkitEntry?.fullPath ?? null;
      } catch (err) {
        console.warn('[MediaSearch] webkitGetAsEntry inspection failed:', err);
      }
      return { index: idx, kind: item.kind, type: item.type, entryFullPath };
    });
    console.log('[Diagnostic Import] DataTransfer metadata:', {
      dropEffect: dataTransfer.dropEffect,
      effectAllowed: dataTransfer.effectAllowed,
      types: Array.from(dataTransfer.types || []),
      items: itemsSummary,
    });
  }
  console.groupEnd();
}
