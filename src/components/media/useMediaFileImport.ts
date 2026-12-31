import { useRef, useState } from 'react';
import { logFullFileDiagnostics } from '../../utils/fileImportDiagnostics';

export function useMediaFileImport(onImportFiles?: (files: File[] | string[]) => Promise<void> | void) {
  const [isDragging, setIsDragging] = useState(false);
  const [isDiagnosticImportArmed, setIsDiagnosticImportArmed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const diagnosticFileInputRef = useRef<HTMLInputElement>(null);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const filesArray = Array.from(e.dataTransfer.files) as File[];
      if (isDiagnosticImportArmed) logFullFileDiagnostics('dropped', filesArray, e.dataTransfer);
      if (onImportFiles) await onImportFiles(filesArray);
    }
  };

  const handleDiagnosticDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDiagnosticDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    setIsDiagnosticImportArmed(true);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const filesArray = Array.from(e.dataTransfer.files) as File[];
      logFullFileDiagnostics('dropped', filesArray, e.dataTransfer);
      if (onImportFiles) await onImportFiles(filesArray);
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const filesArray = Array.from(e.target.files) as File[];
      if (isDiagnosticImportArmed) logFullFileDiagnostics('selected', filesArray);
      if (onImportFiles) await onImportFiles(filesArray);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDiagnosticFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const filesArray = Array.from(e.target.files) as File[];
      logFullFileDiagnostics('selected', filesArray);
      if (onImportFiles) await onImportFiles(filesArray);
      if (diagnosticFileInputRef.current) diagnosticFileInputRef.current.value = '';
    }
  };

  return {
    isDragging,
    isDiagnosticImportArmed,
    setIsDiagnosticImportArmed,
    fileInputRef,
    diagnosticFileInputRef,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    handleDiagnosticDragOver,
    handleDiagnosticDrop,
    handleFileInputChange,
    handleDiagnosticFileInputChange,
  };
}
