import { useRef, type ReactNode } from 'react';
import { ChevronDown, ListChecks, MessageCircle } from 'lucide-react';
import { useUiText } from '../../lib/uiText';
import { NewChatButton } from '../ChatPanel/NewChatButton';
import { studyAIAllowed } from '../../lib/personalStudyRuntime';

/** Both views stay mounted so minimizing decisions preserves the conversation and drafts. */
export function StudyAssistantStack({ open, onOpen, onClose, chat, decisions }: {
  open: boolean; onOpen: () => void; onClose: () => void; chat: ReactNode; decisions: ReactNode;
}) {
  const { t, tr, profile } = useUiText();
  const openButton = useRef<HTMLButtonElement>(null);
  function minimize() {
    onClose();
    requestAnimationFrame(() => openButton.current?.focus({ preventScroll: true }));
  }
  return <div id="study-ai-assistant" className={`study-assistant-stack${open ? ' has-decisions' : ''}`}>
    <aside className="study-persistent-assistant study-chat-layer map-panel" data-tour="study-assistant"
      aria-labelledby="study-assistant-heading" aria-hidden={open} ref={element => { if (element) element.inert = open; }}>
      <header className="map-panel-header study-assistant-header">
        <div className="study-assistant-heading"><h2 id="study-assistant-heading" className="map-panel-title"><MessageCircle size={17} aria-hidden />{t('chatTitle')}</h2></div>
        <div className="study-assistant-actions">
          <button ref={openButton} type="button" className="study-decisions-trigger" data-tour="study-decisions" onClick={onOpen} aria-expanded={open} aria-controls="study-decisions-panel" title={tr('View decisions')}><ListChecks size={17} aria-hidden /><span>{tr('Decisions')}</span></button>
          {studyAIAllowed() && <NewChatButton />}
        </div>
        <p>{tr("Answering from the {role}'s point of view", { role: profile.label.toLowerCase() })}</p>
      </header>
      <div className="min-h-0 flex-1">{studyAIAllowed() ? chat : <p className="p-5 text-base leading-relaxed">{tr('AI is off for this study because permission was not given. You can explore the map and write your own decision in Decisions.')}</p>}</div>
    </aside>
    <aside id="study-decisions-panel" className="study-persistent-assistant study-decisions-layer map-panel"
      aria-labelledby="study-chat-options-heading" aria-hidden={!open} ref={element => { if (element) element.inert = !open; }}
      onKeyDown={event => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); minimize(); } }}>
      <header className="map-panel-header study-assistant-header">
        <h2 id="study-chat-options-heading" className="map-panel-title" tabIndex={-1}><ListChecks size={18} aria-hidden />{tr('Decisions to consider')}</h2>
        <button type="button" className="study-minimize-decisions" onClick={minimize} aria-label={tr('Minimize decisions and return to chat')} title={tr('Minimize decisions and return to chat')}><MessageCircle size={16} aria-hidden /><span>{tr('Chat')}</span><ChevronDown size={16} aria-hidden /></button>
        <p>{tr('Compare ideas or write your own decision.')}</p>
      </header>
      <div className="study-decisions-scroll">{decisions}</div>
    </aside>
  </div>;
}
