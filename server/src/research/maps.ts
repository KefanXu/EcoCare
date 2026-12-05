import type { MapSuggestion, PersonalIntake, PersonalMap } from './model.js';
import { requireThat, validateIntake, validateSuggestions } from './validation.js';

export interface MapProvenance {
  intakeRevision: number;
  eventId: string;
  placement: 'category-derived-display-only';
  relationshipKind: 'communication-display-only-not-an-information-flow-claim';
  sources: Record<string, { origin: 'reported' | 'accepted-ai' | 'derived'; reference: string }>;
  absentBeforeIds: string[];
  effects: PersonalIntake['events'][number]['impacts'];
  connectionChanges: PersonalIntake['events'][number]['connectionChanges'];
  effectBasis: 'expected' | 'uncertain' | 'reported';
}
export type ProvenancedMap = PersonalMap & { provenance: MapProvenance };

export function acceptSuggestions(intake: PersonalIntake, proposals: MapSuggestion[], acceptedIds: string[]): PersonalIntake {
  validateSuggestions(proposals, intake);
  requireThat(new Set(acceptedIds).size === acceptedIds.length && acceptedIds.every(id => proposals.some(s => s.id === id)), 400, 'Unknown or duplicate suggestion');
  const approved = structuredClone(intake);
  for (const suggestion of proposals.filter(s => acceptedIds.includes(s.id))) {
    if (suggestion.factor) approved.factors.push(structuredClone(suggestion.factor));
    if (suggestion.connection) approved.connections.push(structuredClone(suggestion.connection));
    if (suggestion.impact) approved.events.find(e => e.id === suggestion.eventId)!.impacts.push(structuredClone(suggestion.impact));
  }
  // Validating the accepted subset rejects references to rejected suggestions.
  return validateIntake(approved, true);
}

export function buildPersonalMaps(intake: PersonalIntake, revision: number, proposals: MapSuggestion[] = [], acceptedIds: string[] = []): [ProvenancedMap, ProvenancedMap] {
  const approved = acceptSuggestions(intake, proposals, acceptedIds);
  const accepted = proposals.filter(s => acceptedIds.includes(s.id));
  const source = (reference: string, suggestion?: MapSuggestion) => ({ origin: suggestion ? 'accepted-ai' as const : 'reported' as const, reference: suggestion ? `suggestions/${suggestion.id}` : reference });
  const convert = (event: PersonalIntake['events'][number]): ProvenancedMap => {
    const sources: MapProvenance['sources'] = {};
    const present = approved.factors.filter(f => !event.absentBeforeIds.includes(f.id));
    const presentIds = new Set(present.map(f => f.id));
    const effectBasis = event.status === 'upcoming' ? 'expected' : event.status === 'unsure' ? 'uncertain' : 'reported';
    const newIds = new Set(event.impacts.filter(i => i.availability === 'new').map(i => i.factorId));
    const activeIds = new Set([...presentIds, ...newIds]);
    const describeFactor = (f: PersonalIntake['factors'][number]): PersonalMap['entities'][number] => {
      const suggestion = accepted.find(s => s.factor?.id === f.id);
      sources[`factors/${f.id}`] = source(`factors/${f.id}`, suggestion);
      const placement = {
        people: ['stakeholder', 'microsystem'], routines: ['practice', 'individual'], tools: ['component', 'individual'],
        information: ['information', 'individual'], services: ['component', 'exosystem'], circumstances: ['component', 'macrosystem'],
      } as const;
      const impact = event.impacts.find(i => i.factorId === f.id);
      const impactSuggestion = accepted.find(s => s.impact?.factorId === f.id && s.eventId === event.id);
      const effect = impact ? `\nEvent effect (${effectBasis}; ${impactSuggestion ? 'accepted AI suggestion' : 'participant report'}): ${impact.direction}; availability: ${impact.availability}${impact.note ? `. ${impact.note}` : ''}` : '';
      return { id: f.id, label: f.label, category: placement[f.category][0], layer: placement[f.category][1], description: `${suggestion ? 'Accepted AI suggestion' : 'Participant report'}: ${f.description || f.label}${newIds.has(f.id) ? '\nNew after this event; not part of the before-event baseline.' : ''}${effect}` };
    };
    sources['factors/patient'] = { origin: 'derived', reference: 'role' };
    const center: PersonalMap['entities'][number] = { id: 'patient', label: intake.role === 'caregiver' ? 'Person you support' : 'You', category: 'stakeholder', layer: 'individual', description: intake.role === 'caregiver' ? 'The person whose diabetes care is described in this report.' : 'You, the person describing your own diabetes care.' };
    const entities: PersonalMap['entities'] = [center, ...present.map(describeFactor)];
    const addsEntities = approved.factors.filter(f => newIds.has(f.id)).map(describeFactor);
    const describeConnection = (c: PersonalIntake['connections'][number]): PersonalMap['flows'][number] => {
      const suggestion = accepted.find(s => s.connection?.id === c.id);
      sources[`connections/${c.id}`] = source(`connections/${c.id}`, suggestion);
      return { id: c.id, source: c.source, target: c.target, label: c.description, kind: 'communication', content: '', description: `${suggestion ? 'Accepted AI suggestion' : 'Participant report'}: ${c.description}` };
    };
    const flows = approved.connections.filter(c => presentIds.has(c.source) && presentIds.has(c.target)).map(describeConnection);
    const addsFlows = approved.connections.filter(c => activeIds.has(c.source) && activeIds.has(c.target) && (newIds.has(c.source) || newIds.has(c.target))).map(describeConnection);
    const notes: Record<string, { standard: string; easy: string }> = {};
    const effectText = event.impacts.map(i => {
      const suggestion = accepted.find(s => s.impact?.factorId === i.factorId && s.eventId === event.id);
      sources[`events/${event.id}/impacts/${i.factorId}`] = source(`events/${event.id}/impacts/${i.factorId}`, suggestion);
      const label = approved.factors.find(f => f.id === i.factorId)!.label;
      const text = `${suggestion ? 'Accepted AI suggestion' : 'Participant report'} (${effectBasis}): ${label}; ${i.direction}; availability: ${i.availability}${i.note ? `. ${i.note}` : ''}`;
      if (presentIds.has(i.factorId)) notes[i.factorId] = { standard: text, easy: text };
      return text;
    });
    const changes = event.connectionChanges.map(c => `Participant report: ${approved.connections.find(f => f.id === c.connectionId)!.description}; ${c.change}${c.note ? `. ${c.note}` : ''}`);
    const description = [event.description, `Timing: ${event.timing}. Status: ${event.status}.`, event.decision ? `${['settled', 'ongoing'].includes(event.status) ? 'Decision made' : 'Decision or uncertainty'}: ${event.decision}` : '', ...effectText, ...changes, ...addsEntities.map(e => `New after event, not in baseline: ${e.label}. ${e.description}`), ...addsFlows.map(f => `Connection with a new resource: ${f.description}`)].filter(Boolean).join('\n\n');
    sources[`events/${event.id}`] = source(`events/${event.id}`);
    return {
      id: `personal-${event.id}`, name: intake.role === 'caregiver' ? 'The person you support' : 'Your care', condition: 'Diabetes',
      background: [intake.role === 'caregiver' ? 'Diabetes care for the person supported by the caregiver.' : 'Your diabetes care.', event.status === 'upcoming' ? 'Starting point: current care.' : 'Starting point: care before this event.', event.beforeNotes].filter(Boolean).join('\n\n'),
      entities, flows, baselineConflicts: [],
      scenarios: [{ id: event.id, name: event.title, description,
        disruptsEntityIds: event.impacts.filter(i => presentIds.has(i.factorId) && i.direction === 'harder').map(i => i.factorId),
        breaksFlowIds: event.connectionChanges.filter(c => c.change === 'stopped' && flows.some(f => f.id === c.connectionId)).map(c => c.connectionId),
        addsConflicts: [], addsEntities, addsFlows, suggestedPrompts: [], impactNotes: notes,
      }],
      provenance: { intakeRevision: revision, eventId: event.id, placement: 'category-derived-display-only', relationshipKind: 'communication-display-only-not-an-information-flow-claim', sources, absentBeforeIds: [...event.absentBeforeIds], effects: structuredClone(event.impacts), connectionChanges: structuredClone(event.connectionChanges), effectBasis },
    };
  };
  return [convert(approved.events[0]), convert(approved.events[1])];
}
