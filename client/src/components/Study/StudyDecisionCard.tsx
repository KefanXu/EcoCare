import { useId, useRef } from 'react';
import { Check, ChevronDown, PenLine } from 'lucide-react';
import type { EcologyProposal } from '../../types/proposals';
import { useEcoStore } from '../../store/useEcoStore';
import { useUiText } from '../../lib/uiText';
import { AskDecisionButton } from '../Idea/AskDecisionButton';
import { RefineDecisionButton } from '../Idea/RefineDecisionButton';
import { StudyIdeaCard } from './StudyIdeaCard';

export function StudyDecisionCard({ idea, own = false, expanded, previewed, onExpand, onPreview, onLeave, onDiscuss }: {
  idea: EcologyProposal; own?: boolean; expanded: boolean; previewed: boolean;
  onExpand: (id: string | null) => void; onPreview: (id: string) => void;
  onLeave: (id: string) => void; onDiscuss: () => void;
}) {
  const { tr } = useUiText();
  const selected = useEcoStore(s => s.appliedOverlay[0]?.id === idea.id);
  const detailsId = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  function collapse() { onExpand(null); toggle.current?.focus({ preventScroll: true }); }

  return <article id={own ? 'study-option-own' : `study-option-${idea.id}`} data-tour={own ? 'own-decision' : undefined}
    className={`study-compact-option study-chat-decision${own ? ' study-own-option' : ''}${selected ? ' is-selected' : ''}${expanded ? ' is-expanded' : ''}`}
    aria-label={own ? tr('Your own decision') : idea.title}
    onMouseEnter={() => { if (window.matchMedia('(hover: hover)').matches) onPreview(idea.id); }}
    onMouseLeave={() => onLeave(idea.id)}
    onFocus={event => { if (!event.currentTarget.contains(event.relatedTarget)) onPreview(idea.id); }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) onLeave(idea.id); }}
    onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); collapse(); onLeave(idea.id); } }}>
    <h3>{own && <PenLine size={17} aria-hidden />}{own ? tr('Your own decision') : idea.title}</h3>
    <p className="study-chat-decision-rationale">{idea.rationale}</p>
    <div className="study-chat-decision-footer">
      <AskDecisionButton idea={idea} onDiscuss={onDiscuss} />
      <div className="study-compact-actions">
        <button type="button" className="study-idea-select" aria-pressed={selected} onClick={() => {
          if (selected) useEcoStore.getState().clearIdea();
          else { useEcoStore.getState().selectIdea(idea.id); onExpand(idea.id); }
        }}>{selected && <Check size={14} aria-hidden />}{tr(selected ? 'Selected' : own ? 'Select this decision' : 'Use this idea')}</button>
        <RefineDecisionButton id={idea.id} compact onOpen={() => { onExpand(null); onLeave(idea.id); }} />
        <button ref={toggle} type="button" aria-expanded={expanded} aria-controls={detailsId} onClick={() => expanded ? collapse() : onExpand(idea.id)}>{tr(expanded ? 'Collapse' : 'Expand')}<ChevronDown size={15} aria-hidden /></button>
      </div>
    </div>
    <StudyIdeaCard idea={idea} id={detailsId} visible={previewed || expanded || selected} expanded={expanded} />
  </article>;
}
