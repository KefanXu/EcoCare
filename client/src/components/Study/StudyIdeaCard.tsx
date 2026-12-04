import { useEffect, useState } from 'react';
import { useEcoStore, useScenarioImpact } from '../../store/useEcoStore';
import { decisionImpact } from '../../lib/decisionAssessment';
import { useUiText } from '../../lib/uiText';
import type { EcologyProposal } from '../../types/proposals';
import { DecisionPreview } from './DecisionPreview';
import './studyIdeaCard.css';

/** The map preview's information stays inside the decision that triggered it. */
export function StudyIdeaCard({ idea, expanded, visible, id }: {
  idea: EcologyProposal; expanded: boolean; visible: boolean; id: string;
}) {
  const { tr } = useUiText();
  const selected = useEcoStore(s => s.appliedOverlay[0]?.id === idea.id);
  const impact = useScenarioImpact();
  const count = decisionImpact(idea, impact);
  const [visited, setVisited] = useState(visible);
  useEffect(() => { if (visible) setVisited(true); }, [visible]);

  return <div id={id} className={`study-inline-impact study-decision-panel is-decision-preview${visible ? ' is-visible' : ''}${expanded ? ' is-expanded' : ''}`}
    aria-hidden={!visible} {...(!visible ? { inert: '' } : {})}>
    <div className="study-inline-impact-clip">
      <div className="study-inline-impact-heading">
        <span>{tr(selected ? 'Selected decision' : 'Decision preview · not selected')}</span>
        <span>{tr(selected ? 'still affected on map' : 'would remain affected')} <strong>{count.remaining}<small> / {impact.total}</small></strong></span>
      </div>
      <div className="study-inline-impact-progress" aria-hidden><span style={{ width: `${impact.total ? count.helped / impact.total * 100 : 0}%` }} /></div>
      {(visible || visited) && <DecisionPreview idea={idea} expanded={expanded} />}
    </div>
  </div>;
}
