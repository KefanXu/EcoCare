import { GitBranch, Info, Users } from 'lucide-react';
import type { EcologyProposal } from '../../types/proposals';
import { useEcoStore, useScenarioImpact } from '../../store/useEcoStore';
import { useDecisionAssessment } from '../../lib/useDecisionAssessment';
import { decisionImpact } from '../../lib/decisionAssessment';
import { useUiText } from '../../lib/uiText';
import { DecisionAssessmentDetails } from '../Idea/DecisionAssessmentDetails';
import './decisionPreview.css';

export function DecisionPreview({ idea, expanded }: { idea: EcologyProposal; expanded: boolean }) {
  const { tr } = useUiText();
  const patient = useEcoStore(s => s.patient);
  const selected = useEcoStore(s => s.appliedOverlay[0]?.id === idea.id);
  const impact = useScenarioImpact();
  const review = useDecisionAssessment(idea);
  const count = decisionImpact(idea, impact);
  return <div className="decision-preview">
    <div className="decision-preview-summary">
      <dl>
        <div><dt><Users size={16} aria-hidden />{tr('People and things still affected')}</dt><dd>{count.entityIds.length}<small>{tr('of {total}', { total: impact.entityIds.size })}</small></dd></div>
        <div><dt><GitBranch size={16} aria-hidden />{tr('Connections still affected')}</dt><dd>{count.flowIds.length}<small>{tr('of {total}', { total: impact.flowIds.size })}</small></dd></div>
      </dl>
      <p><Info size={13} aria-hidden />{tr(idea.decisionOnly && !review.assessment ? 'Current map only. This decision has not been assessed yet.' : !selected ? 'Temporary map preview. Your selected decision has not changed. These are possible changes, not confirmed results.' : 'Possible changes in this map, not confirmed results or a score for your decision.')}</p>
    </div>
    <div className="decision-preview-details" aria-hidden={!expanded} {...(!expanded ? { inert: '' } : {})}>
      <div className="decision-preview-details-clip"><DecisionAssessmentDetails preview idea={idea} {...review} impact={impact} patient={patient} /></div>
    </div>
  </div>;
}
