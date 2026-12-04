import { SquarePen } from 'lucide-react';
import { useEcoStore } from '../../store/useEcoStore';
import { useUiText } from '../../lib/uiText';

export function NewChatButton() {
  const { tr } = useUiText();
  const disabled = useEcoStore(s => s.isStreaming || s.messages.length === 0);
  return <button type="button" className="map-panel-action disabled:opacity-30" disabled={disabled}
    title={tr('Start a new chat')} aria-label={tr('Start a new chat')}
    onClick={() => useEcoStore.getState().resetChat()}><SquarePen size={18} aria-hidden /></button>;
}
