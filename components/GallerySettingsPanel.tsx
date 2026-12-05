import React from 'react';
import type { Project } from '../types';
import { useTranslation } from '../contexts/LanguageContext';

const STUDIO_GITHUB_URL = 'https://github.com/Lukedaca/framemind-studio';

interface GallerySettingsPanelProps {
  project: Project;
  onUpdate: (updates: Partial<Project>) => void;
}

const GallerySettingsPanel: React.FC<GallerySettingsPanelProps> = ({ project, onUpdate }) => {
  const { t } = useTranslation();

  const selectedCount = project.gallery.selectedFileIds.length;
  const totalFiles = project.files.length;

  const handleSelectAll = () => {
    const allIds = project.files.map((file) => file.id);
    onUpdate({
      gallery: {
        ...project.gallery,
        selectedFileIds: allIds,
      },
    });
  };

  const handleClearSelection = () => {
    onUpdate({
      gallery: {
        ...project.gallery,
        selectedFileIds: [],
      },
    });
  };

  return (
    <div className="bg-surface/40 border border-border-subtle rounded-3xl p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-bold text-white">{t.crm_gallery_settings}</h3>
          <p className="text-xs text-text-secondary">{t.crm_gallery_settings_desc}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs text-text-secondary">
        <span>{t.crm_selected}: {selectedCount}/{totalFiles}</span>
        <button onClick={handleSelectAll} className="px-3 py-1 rounded-full border border-border-subtle hover:border-accent/40">
          {t.crm_select_all}
        </button>
        <button onClick={handleClearSelection} className="px-3 py-1 rounded-full border border-border-subtle hover:border-accent/40">
          {t.crm_clear_selection}
        </button>
      </div>

      <div className="flex items-center gap-3">
        <label className="flex items-center gap-2 text-xs text-text-primary">
          <input
            type="checkbox"
            checked={project.gallery.allowDownload}
            onChange={(event) =>
              onUpdate({
                gallery: { ...project.gallery, allowDownload: event.target.checked },
              })
            }
          />
          {t.crm_allow_download}
        </label>
      </div>

      {/* Studio nic nezveřejňuje: klient dostane export, aplikace je ke stažení na GitHubu. */}
      <div className="bg-black/40 border border-border-subtle rounded-2xl p-4 space-y-2 text-xs">
        <p className="text-text-secondary">{t.crm_gallery_local_note}</p>
        <div className="flex items-center gap-2">
          <span className="flex-1 font-mono text-accent break-all select-all">{STUDIO_GITHUB_URL}</span>
          <button onClick={() => void navigator.clipboard?.writeText(STUDIO_GITHUB_URL)}
            className="px-3 py-1 rounded-full border border-border-subtle hover:border-accent/40 text-text-primary">
            {t.crm_copy_link}
          </button>
        </div>
      </div>
    </div>
  );
};

export default GallerySettingsPanel;


