import React, { useState, useEffect, useCallback, useReducer, useRef, Suspense, lazy } from 'react';

// Views (lazy-loaded for faster initial startup)
const DashboardView = lazy(() => import('./components/DashboardView'));
const UploadView = lazy(() => import('./components/UploadView'));
const EditorView = lazy(() => import('./components/EditorView'));
const CullingView = lazy(() => import('./components/CullingView'));
const ProjectsView = lazy(() => import('./components/ProjectsView'));
const ProjectDetailView = lazy(() => import('./components/ProjectDetailView'));
const ClientsView = lazy(() => import('./components/ClientsView'));
const ClientDetailView = lazy(() => import('./components/ClientDetailView'));
const GalleryPreviewView = lazy(() => import('./components/GalleryPreviewView'));

import Sidebar from './components/Sidebar';

import type { UploadedFile, View, EditorAction, Project } from './types';
import { createHistory, historyReducer } from './utils/editorHistory';
import { normalizeImageFile } from './utils/imageProcessor';
import { getRawOriginal } from './utils/rawProvenance';
import { confirmAction } from './utils/confirmAction';
import { useTranslation } from './contexts/LanguageContext';
import { useProject } from './contexts/ProjectContext';

interface Notification {
  id: number;
  message: string;
  type: 'info' | 'error';
}

const Loading = () => (
  <div className="flex flex-1 items-center justify-center">
    <span className="fm-spinner" />
  </div>
);

function App() {
  const { t } = useTranslation();
  const { projects, currentProject, setCurrentProject, updateProject, workspace, saveWorkspace, storageReady, storageStatus, retryStorage } = useProject();
  const [view, setView] = useState<View>('dashboard');
  const [history, dispatchHistory] = useReducer(historyReducer, undefined, () => createHistory());
  const [workspaceProjectId, setWorkspaceProjectId] = useState<string | null>(null);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const { present: { state: files } } = history;

  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [activeAction, setActiveAction] = useState<EditorAction>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [currentClientId, setCurrentClientId] = useState<string | null>(null);
  const [galleryProjectId, setGalleryProjectId] = useState<string | null>(null);
  const filesRef = useRef(files);
  const activeFileIdRef = useRef(activeFileId);
  const workspaceGeneration = useRef(0);
  const clearingWorkspace = useRef(false);
  const [clearPending, setClearPending] = useState(false);
  filesRef.current = files;
  activeFileIdRef.current = activeFileId;

  useEffect(() => {
    if (!storageReady || workspaceReady) return;
    if (workspace) {
      dispatchHistory({ type: 'REPLACE', payload: workspace.history });
      filesRef.current = workspace.history.present.state;
      setWorkspaceProjectId(workspace.projectId);
      setActiveFileId(workspace.activeFileId);
      const project = projects.find(item => item.id === workspace.projectId);
      if (project) setCurrentProject(project);
      const restoredFiles = workspace.history.present.state;
      if (restoredFiles.length || workspace.history.past.length || workspace.history.future.length) {
        const hasEdits = restoredFiles.some(f => f.edits && Object.entries(f.edits).some(([k, v]) => k !== 'watermark' && v !== 0 && v !== undefined));
        const needsCulling = restoredFiles.length > 1 && !hasEdits && restoredFiles.some(f => !f.culling || f.culling.analysisStatus !== 'done');
        setView(needsCulling || (workspace.activeFileId && localStorage.getItem('fm.director') === workspace.activeFileId) ? 'culling' : 'editor');
      }
    }
    setWorkspaceReady(true);
  }, [storageReady, workspaceReady, workspace, projects, setCurrentProject]);

  useEffect(() => {
    if (workspaceReady) saveWorkspace({ projectId: workspaceProjectId, activeFileId, history });
  }, [workspaceReady, workspaceProjectId, activeFileId, history, saveWorkspace]);

  useEffect(() => {
    if (!activeFileId || !files.some(file => file.id === activeFileId)) setActiveFileId(files[0]?.id ?? null);
  }, [files, activeFileId]);

  const loadProjectWorkspace = useCallback((project: Project) => {
    workspaceGeneration.current++;
    const restored = project.editorHistory || createHistory(project.files);
    filesRef.current = restored.present.state;
    dispatchHistory({ type: 'REPLACE', payload: restored });
    setWorkspaceProjectId(project.id);
    setCurrentProject(project);
    setActiveFileId(project.editorActiveFileId && restored.present.state.some(file => file.id === project.editorActiveFileId) ? project.editorActiveFileId : restored.present.state[0]?.id ?? null);
  }, [setCurrentProject]);

  /** Photos of the open set that no project holds. Replacing the set would lose them and their edits. */
  const looseCount = useCallback(() => workspaceProjectId === null ? filesRef.current.length : 0, [workspaceProjectId]);
  const confirmLeavingSet = useCallback(async () =>
    confirmAction(t.crm_open_replaces_set.replace('{count}', String(looseCount()))), [looseCount, t.crm_open_replaces_set]);

  useEffect(() => {
    // Studio je čistě lokální — Gemini klíč uložený staršími verzemi se smaže.
    for (const key of ['fotograf_user_api_key_v1', 'fotograf_api_key_storage_mode_v1', 'fotograf_api_key_session_only_v1']) {
      try { localStorage.removeItem(key); sessionStorage.removeItem(key); } catch { /* úložiště nemusí být dostupné */ }
    }
    document.documentElement.classList.add('dark');
  }, []);

  useEffect(() => {
    if (!workspaceReady) return;
    const syncFromLocation = () => {
      const path = window.location.pathname;
      if (path.startsWith('/projects/')) {
        const id = path.split('/')[2];
        const project = projects.find((item) => item.id === id);
        if (project && workspaceProjectId !== project.id) loadProjectWorkspace(project);
        else if (project) setCurrentProject(project);
        setGalleryProjectId(null);
        setView('project-detail');
      } else if (path === '/projects') {
        setCurrentProject(null);
        setGalleryProjectId(null);
        setView('projects');
      } else if (path.startsWith('/clients/')) {
        setCurrentClientId(path.split('/')[2] || null);
        setGalleryProjectId(null);
        setView('client-detail');
      } else if (path === '/clients') {
        setCurrentProject(null);
        setGalleryProjectId(null);
        setView('clients');
      } else if (path.startsWith('/gallery/')) {
        setGalleryProjectId(path.split('/')[2] || null);
        setView('gallery-preview');
      }
    };
    const onPopState = async () => {
      if (window.location.pathname.startsWith('/projects/') && looseCount() && !await confirmLeavingSet()) {
        window.history.pushState({}, '', '/');
        return;
      }
      syncFromLocation();
    };
    syncFromLocation();
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [projects, setCurrentProject, workspaceReady, workspaceProjectId, loadProjectWorkspace, looseCount, confirmLeavingSet]);

  const setFiles = useCallback((newState: UploadedFile[] | ((prevState: UploadedFile[]) => UploadedFile[]), actionName: string) => {
    const newFiles = typeof newState === 'function' ? newState(filesRef.current) : newState;
    filesRef.current = newFiles;
    dispatchHistory({ type: 'SET', payload: { state: newFiles, actionName } });
    const currentActive = activeFileIdRef.current;
    if (newFiles.length > 0 && (!currentActive || !newFiles.find((f) => f.id === currentActive))) {
      setActiveFileId(newFiles[0].id);
    }
    if (newFiles.length === 0) setActiveFileId(null);
  }, []);

  const addNotification = useCallback((message: string, type: 'info' | 'error' = 'info') => {
    const id = Date.now() + Math.random();
    setNotifications((n) => [...n, { id, message, type }]);
    setTimeout(() => setNotifications((n) => n.filter((item) => item.id !== id)), 5000);
  }, []);

  const handleClearWorkspace = useCallback(async () => {
    if (clearingWorkspace.current) return;
    clearingWorkspace.current = true;
    setClearPending(true);
    try {
      if (!await confirmAction(t.workspace_clear_confirm)) return;
      workspaceGeneration.current++;
      const empty = createHistory();
      filesRef.current = [];
      activeFileIdRef.current = null;
      dispatchHistory({ type: 'REPLACE', payload: empty });
      setActiveFileId(null);
      setWorkspaceProjectId(null);
      setCurrentProject(null);
      setActiveAction(null);
      // Detach from a saved project's route before autosave can restore that project.
      window.history.pushState({}, '', '/');
      saveWorkspace({ projectId: null, activeFileId: null, history: empty }, { discardUnusedPhotos: true });
      setView('upload');
      setIsSidebarOpen(false);
    } catch (error) {
      console.error('Could not clear workspace.', error);
      addNotification(t.workspace_clear_failed, 'error');
    } finally {
      clearingWorkspace.current = false;
      setClearPending(false);
    }
  }, [t.workspace_clear_confirm, t.workspace_clear_failed, setCurrentProject, saveWorkspace, addNotification]);

  const prepareUploadedFiles = useCallback(async (selectedFiles: File[]) => {
    // U formátů, které skutečně vyžadují převod, držíme nízký souběh.
    // JPEG má v normalizeImageFile rychlou bezztrátovou cestu a canvas vůbec nepoužije.
    const results: Array<UploadedFile | null> = new Array(selectedFiles.length).fill(null);
    let nextIndex = 0;
    const workers = Array.from({ length: Math.min(2, selectedFiles.length) }, async () => {
      while (nextIndex < selectedFiles.length) {
        const index = nextIndex++;
        const file = selectedFiles[index];
        if (file.size === 0) {
          addNotification(`${file.name}: ${t.upload_empty_file}`, 'error');
          continue;
        }
        try {
          const rawOriginal = getRawOriginal(file);
          const normalizedFile = await normalizeImageFile(file);
          const previewUrl = URL.createObjectURL(normalizedFile);
          results[index] = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
            file: normalizedFile,
            originalFile: rawOriginal ?? file,
            baseFile: normalizedFile,
            cullingSource: rawOriginal ? 'embedded-jpeg-preview' : 'image',
            previewUrl,
            originalPreviewUrl: previewUrl,
          };
        } catch (error) {
          console.error('File processing error:', error);
          addNotification(`${t.msg_error}: ${file.name}`, 'error');
        }
      }
    });
    await Promise.all(workers);
    return results.filter((result): result is UploadedFile => result !== null);
  }, [addNotification, t.msg_error, t.upload_empty_file]);

  const syncFilesToCurrentProject = useCallback((newFiles: UploadedFile[], description: string) => {
    if (!currentProject || newFiles.length === 0) return;
    updateProject(currentProject.id, {
      status: 'editing',
      activity: [
        ...currentProject.activity,
        { id: `a-${Date.now()}`, type: 'uploaded', timestamp: new Date().toISOString(), description },
      ],
    });
  }, [currentProject, updateProject]);

  const handleNavigate = useCallback(async ({ view: newView, action, id }: { view: View; action?: string; id?: string }) => {
    if ((newView === 'editor' || newView === 'culling') && filesRef.current.length === 0) {
      addNotification(t.editor_no_image, 'error');
      return;
    }
    if (newView === 'project-detail' && looseCount() && !await confirmLeavingSet()) return;
    const push = (path: string) => window.history.pushState({}, '', path);
    if (newView === 'projects' || newView === 'clients') {
      setCurrentProject(null);
      setCurrentClientId(null);
      setGalleryProjectId(null);
      push(`/${newView}`);
    }
    if (newView === 'project-detail' && id) {
      const project = projects.find((item) => item.id === id);
      if (project) {
        loadProjectWorkspace(project);
      }
      push(`/projects/${id}`);
    }
    if (newView === 'client-detail' && id) {
      setCurrentClientId(id);
      push(`/clients/${id}`);
    }
    if (newView === 'gallery-preview' && id) {
      setGalleryProjectId(id);
      push(`/gallery/${id}`);
    }
    if (newView === 'dashboard' || newView === 'upload' || newView === 'editor' || newView === 'culling') {
      if (window.location.pathname !== '/') push('/');
    }
    if (newView === 'editor' || action === 'audit') localStorage.removeItem('fm.director');
    setView(newView);
    setActiveAction(action ? { action, timestamp: Date.now() } : null);
  }, [addNotification, t.editor_no_image, projects, setCurrentProject, loadProjectWorkspace, looseCount, confirmLeavingSet]);

  // Po importu: víc fotek → nejdřív výběr, jedna fotka → rovnou úpravy.
  const handleFilesSelected = useCallback(async (selectedFiles: File[], importMode: 'append' | 'replace' = 'append') => {
    const generation = workspaceGeneration.current;
    const validFiles = await prepareUploadedFiles(selectedFiles);
    if (generation !== workspaceGeneration.current) {
      for (const file of validFiles) URL.revokeObjectURL(file.previewUrl);
      return;
    }
    if (validFiles.length === 0) return;
    const replacing = importMode === 'replace' && filesRef.current.length > 0;
    const total = replacing ? validFiles.length : filesRef.current.length + validFiles.length;
    if (replacing) {
      setWorkspaceProjectId(null);
      setCurrentProject(null);
      window.history.pushState({}, '', '/');
      setFiles(() => validFiles, `Import ${validFiles.length}`);
    } else {
      setFiles((current) => [...current, ...validFiles], `Import ${validFiles.length}`);
    }
    addNotification(`${validFiles.length} ${t.notify_upload_success}`, 'info');
    if (!replacing) syncFilesToCurrentProject(validFiles, `${validFiles.length} ${t.notify_upload_success}`);
    if (total > 1) {
      setView('culling');
      setActiveAction({ action: 'analyze-import', timestamp: Date.now() });
    } else {
      setActiveFileId(validFiles[0].id);
      setView('editor');
      setActiveAction({ action: 'base-edit', timestamp: Date.now() });
    }
  }, [addNotification, prepareUploadedFiles, setCurrentProject, setFiles, syncFilesToCurrentProject, t.notify_upload_success]);

  const toggleSidebar = () => setIsSidebarOpen((prev) => !prev);

  const renderView = () => {
    switch (view) {
      case 'upload':
        return (
          <UploadView
            title={t.nav_upload}
            onToggleSidebar={toggleSidebar}
            onFilesSelected={handleFilesSelected}
            addNotification={addNotification}
            projectName={currentProject?.name}
            existingCount={files.length}
            defaultImportMode={activeAction?.action === 'new-set' ? 'replace' : 'append'}
          />
        );
      case 'editor':
        return (
          <EditorView
            files={files}
            activeFileId={activeFileId}
            onSetFiles={setFiles}
            onSetActiveFileId={setActiveFileId}
            activeAction={activeAction}
            addNotification={addNotification}
            history={history}
            onUndo={() => dispatchHistory({ type: 'UNDO' })}
            onRedo={() => dispatchHistory({ type: 'REDO' })}
            onNavigate={handleNavigate}
            onToggleSidebar={toggleSidebar}
          />
        );
      case 'culling':
        return (
          <CullingView
            title={t.pipeline_step_culling}
            startAudit={activeAction?.action === 'audit'}
            startAfterImport={activeAction?.action === 'analyze-import'}
            resumeId={activeAction?.action !== 'audit' && localStorage.getItem('fm.director') === activeFileId ? activeFileId : null}
            onPosition={id => { setActiveFileId(id); localStorage.setItem('fm.director', id); }}
            onToggleSidebar={toggleSidebar}
            files={files}
            onSetFiles={setFiles}
            addNotification={addNotification}
            onUndo={() => dispatchHistory({ type: 'UNDO' })}
            canUndo={history.past.length > 0}
            onDone={() => {
              localStorage.removeItem('fm.director');
              setView('editor');
              setActiveAction({ action: 'base-edit', timestamp: Date.now() });
            }}
          />
        );
      case 'projects':
      case 'project-detail': {
        // `projects` does not contain the new project yet, so it has to come from the caller.
        const startNewProject = async (project: Project) => {
          const loose = looseCount();
          if (!loose) {
            loadProjectWorkspace(project);
            handleNavigate({ view: 'upload' });
          } else if (await confirmAction(t.crm_new_takes_set.replace('{count}', String(loose)))) {
            setWorkspaceProjectId(project.id);
            setCurrentProject(project);
            window.history.pushState({}, '', `/projects/${project.id}`);
            setView('project-detail');
          }
        };
        return view === 'project-detail' && currentProject ? (
          <ProjectDetailView
            title={t.nav_projects}
            onToggleSidebar={toggleSidebar}
            projectId={currentProject.id}
            onStartUpload={() => handleNavigate({ view: 'upload' })}
            onOpenEditor={(fileId) => {
              setActiveFileId(fileId);
              handleNavigate({ view: 'editor', action: 'base-edit' });
            }}
            onOpenGalleryPreview={() => handleNavigate({ view: 'gallery-preview', id: currentProject.id })}
          />
        ) : (
          <ProjectsView
            title={t.nav_projects}
            onToggleSidebar={toggleSidebar}
            onOpenProject={(id) => handleNavigate({ view: 'project-detail', id })}
            onProjectCreated={startNewProject}
          />
        );
      }
      case 'clients':
      case 'client-detail':
        return view === 'client-detail' && currentClientId ? (
          <ClientDetailView
            title={t.nav_clients}
            onToggleSidebar={toggleSidebar}
            clientId={currentClientId}
            onOpenProject={(id) => handleNavigate({ view: 'project-detail', id })}
          />
        ) : (
          <ClientsView title={t.nav_clients} onToggleSidebar={toggleSidebar} onOpenClient={(id) => handleNavigate({ view: 'client-detail', id })} />
        );
      default:
        return <DashboardView onNavigate={handleNavigate} onToggleSidebar={toggleSidebar} files={files}
          onFilesSelected={handleFilesSelected} addNotification={addNotification} projectName={currentProject?.name} />;
    }
  };

  if (!workspaceReady) {
    return storageStatus === 'error' ? (
      <div className="flex h-screen flex-col items-center justify-center gap-4 p-8 text-center text-ink-100" role="alert">
        <p>{t.storage_load_failed}</p>
        <button className="fm-btn-primary" onClick={retryStorage}>{t.storage_retry}</button>
      </div>
    ) : <Loading />;
  }

  if (view === 'gallery-preview' && galleryProjectId) {
    return (
      <Suspense fallback={<Loading />}>
        <GalleryPreviewView projectId={galleryProjectId} />
      </Suspense>
    );
  }

  return (
    <div className={'studio-shell flex h-[100dvh] w-screen overflow-hidden font-sans '+(view==='editor'||view==='culling'?'studio-active':'')}>
      <Sidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        onNavigate={handleNavigate}
        currentView={view}
        activeAction={activeAction}
        fileCount={files.length}
        culledCount={files.filter(file => file.culling?.analysisStatus === 'done').length}
        hasWorkspace={files.length > 0 || history.past.length > 0 || history.future.length > 0}
        onClearWorkspace={handleClearWorkspace}
        clearPending={clearPending}
      />
      <main className="flex min-w-0 flex-1 flex-col lg:pl-72">
        <Suspense fallback={<Loading />}>{renderView()}</Suspense>
      </main>

      <div className="pointer-events-none fixed right-3 top-20 z-[250] w-[calc(100%-2rem)] max-w-sm space-y-2" aria-live="polite">
        {notifications.map((n) => (
          <div
            key={n.id}
            className={`fm-surface flex items-start gap-3 rounded-xl px-4 py-3 text-[13px] animate-fade-in ${
              n.type === 'error' ? 'text-[#ffb3c0]' : 'text-ink-100'
            }`}
          >
            <span className={`mt-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full ${n.type === 'error' ? 'bg-fm-red' : 'bg-fm-green'}`} />
            <span className="flex-1 leading-relaxed">{n.message}</span>
            <button
              onClick={() => setNotifications((current) => current.filter((item) => item.id !== n.id))}
              className="pointer-events-auto -mr-1 text-ink-500 hover:text-ink-100"
              aria-label="×"
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default App;
