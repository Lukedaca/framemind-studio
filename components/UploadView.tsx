import React, { useState, useCallback, useRef, useEffect } from 'react';
import { UploadIcon } from './icons';
import Header from './Header';
import { isRawFile, processRawFile, RAW_EXTENSIONS_STRING } from '../utils/rawProcessor';
import { pickDirectoryForSave, saveBlobToDirectory, supportsNativeDirectoryPicker, type NativeDirectoryHandle } from '../utils/fileSave';
import { useTranslation } from '../contexts/LanguageContext';

export interface UploadViewProps {
  embedded?: boolean;
  onFilesSelected: (files: File[], importMode?: 'append' | 'replace') => void;
  projectName?: string;
  title: string;
  onToggleSidebar: () => void;
  addNotification?: (message: string, type: 'info' | 'error') => void;
  existingCount?: number;
  defaultImportMode?: 'append' | 'replace';
}

const folderName = (folder: NativeDirectoryHandle) =>
  'desktopPath' in folder ? folder.desktopPath.split(/[\\/]/).filter(Boolean).pop() : folder.name;

const UploadView: React.FC<UploadViewProps> = ({ 
  onFilesSelected, 
  projectName,
  title,
  onToggleSidebar,
  addNotification,
  existingCount = 0,
  embedded = false,
  defaultImportMode = 'append',
}) => {
  const { t, language } = useTranslation();
  const [importMode, setImportMode] = useState<'append' | 'replace'>(defaultImportMode);
  useEffect(() => { setImportMode(defaultImportMode); }, [defaultImportMode]);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStatus, setProcessingStatus] = useState('');
  // RAW soubory čekající na konverzi. showDirectoryPicker vyžaduje čerstvou
  // user activation — z change eventu file inputu ho volat NEJDE (SecurityError),
  // proto mezikrok s tlačítkem: klik = nová aktivace = picker projde.
  const [pending, setPending] = useState<File[] | null>(null);
  const pendingRawFiles = pending?.filter(f => isRawFile(f));
  const otherCount = (pending?.length ?? 0) - (pendingRawFiles?.length ?? 0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDragEnter = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const processFiles = (incomingFiles: File[]) => {
      // Navigate only once, after the RAW choice, even for mixed batches.
      if (incomingFiles.some(f => isRawFile(f))) {
          setPending(incomingFiles);
      } else if (incomingFiles.length > 0) {
          onFilesSelected(incomingFiles, existingCount > 0 ? importMode : 'append');
      }
  };

  const convertRawFiles = async (rawFiles: File[], folder: NativeDirectoryHandle | null) => {
      const batch = pending ?? rawFiles;
      setPending(null);
      setIsProcessing(true);
      const convertedFiles = new Map<File, File>();
      const renamed: string[] = [];
      let errors = 0;

      for (let i = 0; i < rawFiles.length; i++) {
          const file = rawFiles[i];
          setProcessingStatus(`${t.upload_raw_converting}: ${file.name} (${i + 1}/${rawFiles.length})`);
          try {
              const convertedFile = await processRawFile(file);

              if (folder) {
                  const name = await saveBlobToDirectory(folder, convertedFile, convertedFile.name);
                  if (name !== convertedFile.name) renamed.push(name);
              }

              convertedFiles.set(file, convertedFile);
          } catch (error: any) {
              errors++;
              if (addNotification) {
                  addNotification(`${file.name}: ${error.message || 'Konverze selhala'}`, 'error');
              }
          }
      }

      setIsProcessing(false);
      setProcessingStatus('');

      if (convertedFiles.size > 0) {
          if (addNotification) {
              addNotification(
                  folder
                  ? `${convertedFiles.size} RAW → JPEG · ${folderName(folder)}/`
                  : `${convertedFiles.size} RAW → JPEG`,
                  'info'
              );
              if (renamed.length) addNotification(`${t.upload_raw_renamed} ${renamed.slice(0, 3).join(', ')}${renamed.length > 3 ? `… (${renamed.length})` : ''}`, 'info');
          }
      } else if (errors > 0) {
          if (addNotification) {
              addNotification('Konverze RAW souborů selhala.', 'error');
          }
      }
      const ready = batch.flatMap(f => isRawFile(f) ? convertedFiles.get(f) ?? [] : f);
      if (ready.length) {
          onFilesSelected(ready, existingCount > 0 ? importMode : 'append');
      }
  };

  // Klik na tlačítko = čerstvá user activation, tady už picker projde.
  const handleConvertWithFolder = async () => {
      if (!pendingRawFiles) return;
      let folder: NativeDirectoryHandle;
      try {
          folder = await pickDirectoryForSave();
      } catch (e: any) {
          if (e.name === 'AbortError') return; // zrušeno uživatelem, mezikrok zůstává
          if (addNotification) addNotification('Nepodařilo se otevřít složku.', 'error');
          return;
      }
      await convertRawFiles(pendingRawFiles, folder);
  };

  const handleConvertOnly = () => {
      if (!pendingRawFiles) return;
      convertRawFiles(pendingRawFiles, null);
  };

  const folderPickerSupported = supportsNativeDirectoryPicker();

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const files: File[] = Array.from(e.dataTransfer.files);
      processFiles(files);
      e.dataTransfer.clearData();
    }
  };
  
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const files: File[] = Array.from(e.target.files);
      processFiles(files);
    }
    // Reset — jinak opakovaný výběr stejných souborů nevystřelí change event
    e.target.value = '';
  };
  
  const onButtonClick = () => {
    fileInputRef.current?.click();
  };

  return (
    <div className={embedded ? 'flex min-w-0 flex-col' : 'flex h-full w-full flex-col overflow-y-auto'}>
      {!embedded && <Header title={title} eyebrow={projectName} onToggleSidebar={onToggleSidebar} />}
      <div className={'flex w-full flex-1 items-center justify-center ' + (embedded ? '' : 'p-4 sm:p-10')}>
        {isProcessing ? (
          <div className="fm-surface flex flex-col items-center rounded-3xl px-12 py-14 text-center animate-fade-in">
            <span className="fm-spinner mb-6 h-6 w-6" />
            <h3 className="font-display text-3xl text-ink-50">{t.upload_processing}</h3>
            <p className="mt-2 font-mono text-xs text-ink-400">{processingStatus}</p>
          </div>
        ) : pendingRawFiles ? (
          <div className="fm-surface w-full max-w-xl rounded-3xl p-10 text-center animate-fade-in">
            <h3 className="font-display text-3xl text-ink-50">{t.upload_raw_pending_title}</h3>
            <p className="mt-3 text-sm text-ink-300">
              {pendingRawFiles.length}× RAW ({pendingRawFiles.slice(0, 3).map(f => f.name).join(', ')}{pendingRawFiles.length > 3 ? '…' : ''})
            </p>
            <p className="mb-8 mt-2 text-sm leading-relaxed text-ink-400">{t.upload_raw_pending_desc}</p>
            {otherCount > 0 && <p className="mb-4 text-sm">{language === 'cs' ? 'Další fotky v sadě' : 'Other photos in this batch'} · {otherCount}</p>}
            <div className="flex flex-wrap justify-center gap-3">
              {folderPickerSupported && (
                <button onClick={handleConvertWithFolder} className="fm-btn-primary px-5">{t.upload_raw_convert_save}</button>
              )}
              <button onClick={handleConvertOnly} className="fm-btn-ghost">{t.upload_raw_convert_only}</button>
              <button onClick={() => setPending(null)} className="fm-icon-btn w-auto px-4 text-[13px]">{t.upload_raw_cancel}</button>
            </div>
          </div>
        ) : (
          <div className={`flex h-full w-full flex-col justify-center gap-4 ${embedded ? '' : 'max-w-5xl'}`}>
            {existingCount > 0 && (
              <div className="fm-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3.5">
                <p className="text-xs text-ink-300">{t.upload_current_set_banner.replace('{count}', String(existingCount))}</p>
                <div className="fm-seg" role="radiogroup" aria-label={t.nav_upload}>
                  <button type="button" role="radio" aria-checked={importMode === 'append'} className={importMode === 'append' ? 'is-active' : ''} onClick={() => setImportMode('append')}>
                    {t.upload_mode_append.replace('{count}', String(existingCount))}
                  </button>
                  <button type="button" role="radio" aria-checked={importMode === 'replace'} className={importMode === 'replace' ? 'is-active' : ''} onClick={() => setImportMode('replace')}>
                    {t.upload_mode_replace}
                  </button>
                </div>
              </div>
            )}
            <div
              className={`studio-drop ${embedded ? 'flex-1' : ''} ${isDragging ? 'is-dragging' : ''}`}
              onDragEnter={handleDragEnter}
              onDragLeave={handleDragLeave}
              onDragOver={handleDragOver}
              onDrop={handleDrop}
            >
              <UploadIcon className="h-9 w-9 text-[#9cbeff]" />
              <h2 className="mt-4 font-display text-[clamp(22px,2.4vw,34px)] leading-tight text-ink-50">{t.upload_drag}</h2>
              <p className="mt-3 font-mono text-xs text-ink-300">JPEG · PNG · WebP · RAW</p>
              <input ref={fileInputRef} type="file" multiple accept={`image/*,${RAW_EXTENSIONS_STRING}`} onChange={handleFileSelect} className="hidden" />
              <button type="button" onClick={onButtonClick} className="fm-btn-primary mt-7 h-12 px-7 text-[14px]">
                {t.upload_select_files}
              </button>
              <p className="mt-6 text-xs text-ink-400">{t.upload_originals_safe}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default UploadView;
