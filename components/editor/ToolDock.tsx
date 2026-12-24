import React from 'react';
import { useTranslation } from '../../contexts/LanguageContext';
import type { RetouchTool } from './CanvasViewport';

export type ActiveRetouchTool = Exclude<RetouchTool, 'none'>;

const ICONS: Record<ActiveRetouchTool, React.ReactNode> = {
  brush: <><path d="M20 4 10.5 13.5" /><path d="M9.5 12.5c-2.6 0-3.6 1.7-3.8 3.6-.1 1.300-.9 2.200-2.200 2.600 3.900 1.700 8.500.6 8.500-3.700" /></>,
  lasso: <><path d="M8 4H6a2 2 0 0 0-2 2v2M16 4h2a2 2 0 0 1 2 2v2M8 20H6a2 2 0 0 1-2-2v-2M16 20h2a2 2 0 0 0 2-2v-2" /><path d="M12 7.500c2.600 0 4.300 1.800 4.300 4.300S14.800 16.500 12 16.500s-4.300-2.200-4.300-4.700S9.400 7.500 12 7.500Z" /></>,
  clone: <><rect x="4" y="4" width="10.500" height="10.500" rx="2" /><path d="M18 9.500h.5a1.500 1.500 0 0 1 1.500 1.500v7.500a1.500 1.500 0 0 1-1.500 1.500H11a1.500 1.500 0 0 1-1.500-1.500V18" /></>,
  insert: <><path d="M20 12.500V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h5.500" /><path d="M17.500 3v7M14 6.500h7" /><circle cx="10.500" cy="13" r="3" /></>,
  heal: <><rect x="2.800" y="8" width="18.400" height="8" rx="4" transform="rotate(-45 12 12)" /><path d="M12 10.200v3.600M10.200 12h3.600" /></>,
};

/** Nástroje retuše u levé hrany plátna: ikona i název, aby se nic nemuselo hledat. */
const ToolDock: React.FC<{ value: ActiveRetouchTool; onChange: (tool: ActiveRetouchTool) => void; disabled: boolean }> = ({ value, onChange, disabled }) => {
  const { t } = useTranslation();
  const tools: { id: ActiveRetouchTool; label: string }[] = [
    { id: 'brush', label: t.retouch_tool_brush },
    { id: 'lasso', label: t.retouch_tool_lasso },
    { id: 'clone', label: t.retouch_tool_clone },
    { id: 'heal', label: t.retouch_tool_heal },
    { id: 'insert', label: t.retouch_tool_insert },
  ];
  return (
    <div className="tool-dock" role="radiogroup" aria-label={t.retouch_tool}>
      {tools.map(({ id, label }) => (
        <button key={id} role="radio" aria-checked={id === value} disabled={disabled} onClick={() => onChange(id)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{ICONS[id]}</svg>
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
};

export default ToolDock;
