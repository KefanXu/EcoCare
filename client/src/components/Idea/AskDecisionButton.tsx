import { MessageCircleQuestion } from 'lucide-react';
import { useUiText } from '../../lib/uiText';
import { useEcoStore } from '../../store/useEcoStore';
import type { EcologyProposal } from '../../types/proposals';
import { studyAIAllowed } from '../../lib/personalStudyRuntime';

export function AskDecisionButton({ idea, onDiscuss, expanded = false }: {
  idea: EcologyProposal; onDiscuss?: () => void; expanded?: boolean;
}) {
  const { tr } = useUiText();
  if (!studyAIAllowed()) return null;
  return <button type="button" className={expanded ? 'decision-preview-ask' : 'study-ask-decision'} title={tr('Ask about benefits and risks')} onClick={() => {
    const state = useEcoStore.getState();
    state.setDiscussIdea(idea.id);
    state.requestChatPrompt(tr('Help me understand the idea "{title}" in very simple words. What would it change for {name}? What are the benefits? What are the risks or downsides? What would it take to do it, and what should {name} ask the care team?', { title: idea.title, name: tr(state.patient.name) }));
    onDiscuss?.();
  }}><MessageCircleQuestion size={16} aria-hidden />{tr(expanded ? 'Ask the AI helper' : 'Ask AI')}</button>;
}
