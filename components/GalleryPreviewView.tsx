import React, { useMemo, useState, useEffect } from 'react';
import { useProject } from '../contexts/ProjectContext';
import { useTranslation } from '../contexts/LanguageContext';
import { XIcon, ChevronDoubleLeftIcon } from './icons';
import { AnimatePresence, motion } from 'framer-motion';

interface GalleryPreviewViewProps {
  projectId: string;
}

const GalleryPreviewView: React.FC<GalleryPreviewViewProps> = ({ projectId }) => {
  const { t } = useTranslation();
  const { projects } = useProject();
  const project = useMemo(() => projects.find((item) => item.id === projectId), [projects, projectId]);
  
  // Local preview of the selected photos only; nothing is published or synced.
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);

  if (!project) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center text-gray-500">
        {t.crm_gallery_missing}
      </div>
    );
  }

  const selectedIds = project.gallery.selectedFileIds.length > 0 ? project.gallery.selectedFileIds : project.files.map((file) => file.id);
  const visibleFiles = project.files.filter((file) => selectedIds.includes(file.id));

  const selectedImageIndex = visibleFiles.findIndex(f => f.id === selectedImageId);

  const navigateImage = (direction: 'next' | 'prev') => {
      if (selectedImageIndex === -1) return;
      let newIndex = direction === 'next' ? selectedImageIndex + 1 : selectedImageIndex - 1;
      if (newIndex >= visibleFiles.length) newIndex = 0;
      if (newIndex < 0) newIndex = visibleFiles.length - 1;
      setSelectedImageId(visibleFiles[newIndex].id);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
      if (!selectedImageId) return;
      if (e.key === 'ArrowRight') navigateImage('next');
      if (e.key === 'ArrowLeft') navigateImage('prev');
      if (e.key === 'Escape') setSelectedImageId(null);
  };

  useEffect(() => {
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedImageId]);

  return (
    <div className="min-h-screen bg-black text-white font-sans selection:bg-pink-500 selection:text-white">
      
      {/* Header */}
      <header className="fixed top-0 w-full z-40 bg-gradient-to-b from-black/80 to-transparent p-6 flex justify-between items-center backdrop-blur-sm">
          <div>
              <h1 className="text-xl font-bold tracking-tight">{project.name}</h1>
              <p className="text-xs text-gray-400 mt-0.5">{t.crm_gallery_count}: {visibleFiles.length}</p>
          </div>
      </header>

      {/* Masonry Grid */}
      <main className="fm-page pt-24 pb-20">
          <div className="columns-1 sm:columns-2 md:columns-3 xl:columns-4 gap-4 space-y-4">
              {visibleFiles.map((file) => (
                  <div 
                    key={file.id} 
                    className="relative group break-inside-avoid cursor-zoom-in rounded-lg overflow-hidden"
                    onClick={() => setSelectedImageId(file.id)}
                  >
                      <img 
                        src={file.previewUrl} 
                        className="w-full h-auto transform transition-transform duration-700 group-hover:scale-105" 
                        loading="lazy"
                      />
                      
                      {/* Hover Overlay */}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-end p-4">
                          <span className="text-xs font-mono text-gray-300">{file.file.name}</span>
                      </div>
                      
                  </div>
              ))}
          </div>
      </main>

      {/* Lightbox */}
      <AnimatePresence>
          {selectedImageId && (
              <motion.div 
                initial={{ opacity: 0 }} 
                animate={{ opacity: 1 }} 
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-50 bg-black/95 backdrop-blur-xl flex items-center justify-center"
                onClick={() => setSelectedImageId(null)}
              >
                  {/* Close Button */}
                  <button onClick={() => setSelectedImageId(null)} className="absolute top-6 right-6 p-3 bg-white/10 rounded-full hover:bg-white/20 transition-colors z-50">
                      <XIcon className="w-6 h-6 text-white" />
                  </button>

                  {/* Navigation */}
                  <button onClick={(e) => { e.stopPropagation(); navigateImage('prev'); }} className="absolute left-6 top-1/2 -translate-y-1/2 p-4 text-white/50 hover:text-white transition-colors z-50">
                      <ChevronDoubleLeftIcon className="w-10 h-10" />
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); navigateImage('next'); }} className="absolute right-6 top-1/2 -translate-y-1/2 p-4 text-white/50 hover:text-white transition-colors z-50">
                      <ChevronDoubleLeftIcon className="w-10 h-10 rotate-180" />
                  </button>

                  {/* Main Image */}
                  <div className="relative max-w-[90vw] max-h-[90vh]" onClick={(e) => e.stopPropagation()}>
                      <motion.img 
                        key={selectedImageId}
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.3 }}
                        src={visibleFiles[selectedImageIndex].previewUrl} 
                        className="max-w-full max-h-[85vh] object-contain shadow-2xl rounded-sm"
                      />
                      
                  </div>

              </motion.div>
          )}
      </AnimatePresence>

    </div>
  );
};

export default GalleryPreviewView;