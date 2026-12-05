
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { LanguageProvider } from './contexts/LanguageContext';
import { ProjectProvider } from './contexts/ProjectContext';
import ErrorBoundary from './components/ErrorBoundary';
// Fonty jsou přibalené v aplikaci (OFL-1.1) — žádné spojení na Google Fonts.
import '@fontsource-variable/inter/opsz.css';
import '@fontsource-variable/manrope';
import '@fontsource-variable/geist-mono';
import './styles.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <LanguageProvider>
        <ProjectProvider>
          <App />
        </ProjectProvider>
      </LanguageProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
