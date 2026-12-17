import React from 'react';
import { useTranslation } from '../contexts/LanguageContext';
import { useProject } from '../contexts/ProjectContext';
import type { View, UploadedFile } from '../types';
import { getEffectiveDecision } from '../utils/cullingEngine';
import { auditQueue } from '../utils/cullingAudit';
import Header from './Header';
import UploadView, { type UploadViewProps } from './UploadView';
import { ScenePreview } from './ScenePreview';

interface DashboardViewProps extends Pick<UploadViewProps, 'onFilesSelected' | 'addNotification' | 'onToggleSidebar' | 'projectName'> {
  onNavigate: (payload: { view: View; action?: string; id?: string }) => void;
  files: UploadedFile[];
}

const DashboardView = ({ onNavigate, files, ...upload }: DashboardViewProps) => {
  const { t, language } = useTranslation();
  const cs = language === 'cs';
  const { projects } = useProject();
  const recent = [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4);
  const counts = { keep: 0, review: 0, reject: 0 };
  for (const file of files) {
    const decision = getEffectiveDecision(file.culling);
    if (decision) counts[decision]++;
  }
  const scored = counts.keep + counts.review + counts.reject;
  const needsSelection = files.length > 1 && scored < files.length;
  const pending = auditQueue(files).length;
  const cover = files.find(f => f.culling?.manualDecision === 'keep') ?? files[0];
  const photoCount = (n: number) => n + ' ' + (cs ? n === 1 ? 'fotka' : n >= 2 && n <= 4 ? 'fotky' : 'fotek' : n === 1 ? 'photo' : 'photos');

  return <>
    <Header title={t.nav_overview} onToggleSidebar={upload.onToggleSidebar}
      actions={cover && <button className="fm-btn-ghost" onClick={() => onNavigate({ view: 'upload', action: 'new-set' })}>+ {t.dash_new_set}</button>} />
    <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto">
      <div className="studio-home">
        <div className="studio-start">
          {cover ? <section className="studio-set">
            <div className="studio-contact">
              <img src={cover.previewUrl} alt={cover.file.name} />
              {files.length > 1 && <div aria-hidden>
                {files.slice(0, 4).filter(f => f !== cover).slice(0, 3).map(f => <img key={f.id} src={f.previewUrl} alt="" />)}
              </div>}
            </div>
            <div className="p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-xl">{t.dash_current_set}</h2>
                <span className="text-sm text-ink-300">{photoCount(files.length)}</span>
              </div>
              {scored > 0 && <dl className="mt-4 flex flex-wrap gap-4 text-xs tabular-nums">
                {(['keep', 'review', 'reject'] as const).map(d => <div key={d} className="flex gap-2">
                  <dt className="text-ink-300">{t[`cull_decision_${d}`]}</dt>
                  <dd className={d === 'keep' ? 'text-fm-green' : d === 'review' ? 'text-amber-400' : 'text-fm-red'}>{counts[d]}</dd>
                </div>)}
              </dl>}
              <div className="mt-5 flex flex-wrap gap-3">
                {!needsSelection && pending > 0 && <button className="fm-btn-primary" onClick={() => onNavigate({view:'culling', action:'audit'})}>
                  {cs ? 'Prověřit návrhy' : 'Check suggestions'} · {pending}
                </button>}
                <button className={!needsSelection && pending ? 'fm-btn-ghost' : 'fm-btn-primary'} onClick={() => onNavigate(needsSelection ? {view:'culling'} : {view:'editor', action:'base-edit'})}>
                  {needsSelection ? (cs ? 'Pokračovat ve výběru' : 'Continue selection') : (cs ? 'Pokračovat v úpravách' : 'Continue editing')} →
                </button>
                <button className="fm-btn-ghost" onClick={() => onNavigate({ view: 'upload' })}>{cs ? 'Přidat fotky' : 'Add photos'}</button>
              </div>
            </div>
          </section> : <UploadView embedded title={t.nav_upload} {...upload} />}
          <button className="studio-art" onClick={() => onNavigate({view:'graphics'})}>
            <ScenePreview scene="peaks" />
            <span className="flex items-center justify-between gap-3 font-display text-xl">
              {cs ? 'Otevřít grafiku' : 'Open graphics'} <span aria-hidden>→</span>
            </span>
            <span className="text-sm text-ink-300">{cs ? 'Příspěvky, náhledy a plakáty' : 'Social posts, thumbnails and posters'}</span>
          </button>
        </div>
        <section className="mt-9">
          <div className="mb-3 flex items-center justify-between gap-4">
            <h2 className="font-display text-lg">{t.dash_recent_projects}</h2>
            <button onClick={() => onNavigate({ view: 'projects' })} className="py-2 text-sm text-[#9cbeff] hover:text-white">
              {recent.length ? t.dash_show_all : cs ? 'Otevřít projekty' : 'Open projects'} →
            </button>
          </div>
          {recent.length === 0 && <p className="border-t border-hairline py-5 text-sm text-ink-400">
            {cs ? 'Tady se zobrazí naposledy upravené projekty.' : 'Your recently edited projects will appear here.'}
          </p>}
          {recent.map(p => <button key={p.id} onClick={() => onNavigate({view:'project-detail',id:p.id})}
            className="flex w-full items-center gap-4 border-t border-hairline py-4 text-left text-sm hover:bg-white/[0.04]">
            <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
            <span className="text-ink-300">{photoCount(p.files.length)}</span>
            <span className="hidden w-28 text-right tabular-nums text-ink-400 sm:block">{new Date(p.updatedAt).toLocaleDateString(cs ? 'cs-CZ' : 'en-GB')}</span>
            <span aria-hidden>→</span>
          </button>)}
        </section>
      </div>
    </div>
  </>;
};

export default DashboardView;
