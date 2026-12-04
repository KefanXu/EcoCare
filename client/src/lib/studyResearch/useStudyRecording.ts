import { useEffect } from 'react';
import { useEcoStore } from '../../store/useEcoStore';
import { attachClickRecording } from './capture';
import { recordResearch, recordingContext } from './journal';

export function useWorkspaceRecording() {
  useEffect(() => {
    const detach = attachClickRecording(document, () => recordingContext('workspace'));
    let timer: ReturnType<typeof setTimeout> | undefined;
    const writeMessages = () => {
      const context = recordingContext('workspace');
      if (!context) return;
      for (const message of useEcoStore.getState().messages) {
        recordResearch(context, 'chat-message', message, `message-${message.id}`);
      }
    };
    const initial = recordingContext('workspace');
    if (initial) recordResearch(initial, 'workspace-opened', {
      patient: useEcoStore.getState().patient, scenarioId: useEcoStore.getState().activeScenarioId,
    });
    writeMessages();
    const unsubscribe = useEcoStore.subscribe((state, previous) => {
      const context = recordingContext('workspace');
      if (!context) return;
      if (state.messages !== previous.messages) {
        // Save final messages immediately; batch intermediate streaming updates.
        clearTimeout(timer);
        if (state.isStreaming) timer = setTimeout(writeMessages, 500);
        else writeMessages();
        if (previous.messages.length && !state.messages.length) recordResearch(context, 'chat-cleared', { messageIds: previous.messages.map(m => m.id) });
      }
      if (state.patient !== previous.patient) recordResearch(context, 'map-changed', { patient: state.patient });
      if (state.selection !== previous.selection) recordResearch(context, 'map-selection', { selection: state.selection });
      if (state.appliedOverlay !== previous.appliedOverlay) recordResearch(context, 'decision-selection', { ideas: state.appliedOverlay });
      if (state.suggestPanel.proposals !== previous.suggestPanel.proposals) recordResearch(context, 'decision-options', { proposals: state.suggestPanel.proposals });
    });
    return () => { clearTimeout(timer); writeMessages(); unsubscribe(); detach(); };
  }, []);
}
