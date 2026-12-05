import type { ParticipantRole } from '../../lib/participantRoles';
import type { UiMode } from '../../store/useEcoStore';

export interface TourStep {
  id: string;
  phase: 'Before you begin' | 'Meet the tool' | 'Your study task';
  title: string;
  body: string;
  points?: string[];
  note?: string;
  target?: string;
}

import { personalStudy, personalDecisionPrompt, studyAIAllowed } from '../../lib/personalStudyRuntime';
export const FIRST_TOOL_STEP = 3;
export const MAP_FOCUS_STEPS = new Set(['map', 'layers', 'hover', 'flows', 'details', 'edit']);

export const DECISION_TEXT: Record<ParticipantRole, string> = {
  patient: 'Imagine you are Jordan. Explain what you would do to cope with this event and why that choice could fit your daily life.',
  caregiver: "Imagine you are Jordan's caregiver. Explain how you would help Jordan cope, considering your own time, abilities, and limits.",
  clinician: 'Imagine Jordan is your patient. Explain how you would adjust the care plan, what is feasible in daily life, and what you would need to check first.',
};

export function getTourSteps(role: ParticipantRole, mode: UiMode, inStudy = false, trial: 1 | 2 = 1): TourStep[] {
  if (inStudy) return ([
    {
      id: 'tool-welcome', phase: 'Meet the tool', title: 'Meet EcoCare',
      body: 'EcoCare is a visualization and AI system that helps you explore how a life change affects care and consider possible responses.',
      note: personalStudy() ? personalDecisionPrompt(trial) : trial === 2
        ? 'You are now considering a different situation. Read this event and make a new decision for it.'
        : 'This is your first situation. Later, you will consider a different event using a text description.',
    },
    {
      id: 'map', phase: 'Meet the tool', title: 'Explore people and connections',
      body: 'Hover over a person, thing, or line to read about it. On a touch screen, tap it. Red rings mark affected items; broken lines mark interrupted connections.',
      note: studyAIAllowed() ? 'Click an item to include it in your AI questions. Click it again to remove it. You can try this now.' : 'Explore the items and connections at your own pace. Ask your researcher if anything needs correcting.',
      target: '[data-tour="map"]',
    },
    {
      id: 'layers', phase: 'Meet the tool', title: 'Take a closer look',
      body: 'Click an empty part of a layer to open a row of larger cards. Scroll sideways to read them, then close the row to return to the map.',
      note: 'The magnifying glass finds items. Key explains the map symbols. Both are in the bottom toolbar.',
      target: '[data-tour="map"]',
    },
    {
      id: 'ai', phase: 'Meet the tool', title: 'Ask the AI helper',
      body: 'Type a question or choose a suggestion in the chat. Ask about what changed, possible responses, or their benefits and drawbacks. You can ask follow-up questions.',
      note: personalStudy() ? 'AI can be wrong. Check its answers against your experience. Avoid identifying details. This tool is not medical advice.' : 'AI can be wrong. Check what fits Jordan’s situation. Do not share private health details. This tool is not medical advice.',
      target: '[data-tour="study-assistant"]',
    },
    {
      id: 'ideas', phase: 'Your study task', title: 'Compare or write a decision',
      body: studyAIAllowed() ? 'Open Decisions at the top of the AI helper. Hover over an idea to preview changes on the map and see impact counts in its card. Expand it for details, or use it to select it. You can write your own decision or refine any option with the pencil. Minimize Decisions to return to your chat.' : 'Open Decisions and choose Write a decision. Describe your choice in your own words. You can use the pencil to revise it after exploring the map.',
      note: studyAIAllowed() ? 'The counts describe possible map changes, not proven results. You do not have to agree with the AI.' : 'AI is off for this session, as you requested.',
      target: '[data-tour="study-decisions"]',
    },
    {
      id: 'finish', phase: 'Your study task', title: 'Use your selected decision',
      body: 'When ready, choose Use the selected decision below. Your choice is copied into a text box where you can edit it. Then respond to 16 statements about that decision.',
      note: personalStudy() ? personalDecisionPrompt(trial) : DECISION_TEXT[role],
    },
  ] satisfies TourStep[]).filter(step => studyAIAllowed() || step.id !== 'ai');
  const easy = mode === 'easy';
  const steps: TourStep[] = [
    {
      id: 'welcome', phase: 'Before you begin', title: 'Welcome to EcoCare',
      body: 'Explore how a major life change can affect everyday care. You will work with Jordan, a fictional person with type 2 diabetes and a foot ulcer, and explain what you would do in their situation.',
      note: 'This is a research prototype, not medical advice. We are learning about the tool, not testing your knowledge.',
    },
    {
      id: 'session', phase: 'Before you begin', title: 'What happens in your session',
      body: 'You will take part individually with a researcher. Allow about 60 to 75 minutes for the whole session, including setup.',
      note: 'The researcher handles consent, questionnaires, and recording arrangements separately. You can ask questions or request a break at any time.',
    },
    {
      id: 'ready', phase: 'Before you begin', title: 'First, finish the task without EcoCare',
      body: 'Tell the researcher your first decision and complete the first questionnaire before exploring this tool. Then the researcher will give you a different life-changing event for the EcoCare task.',
      points: ['Use the event assigned for this part of the session.', 'Start this tour when the researcher says it is time to use EcoCare.'],
      note: 'Nothing in this tour submits a questionnaire or records consent.',
    },
    {
      id: 'map', phase: 'Meet the tool', title: "See the pieces of Jordan's care",
      body: 'The map brings together people, tools, routines, and information that support care. Together, these make up a care ecology. Lines show how information moves between them.',
      points: ['Jordan is at the center. The surrounding layers place care in the context of everyday life and wider systems.', 'The map key explains the colors and line styles.'],
      note: 'The tool stays active during these steps. Try each action, then choose Next when you are ready.',
      target: '[data-tour="map"]',
    },
    {
      id: 'layers', phase: 'Meet the tool', title: 'Open a layer for a closer look',
      body: 'Click or tap an empty part of a layer once. A row of larger cards opens over the map. Scroll sideways, or use the arrows, to read about each item and its connections.',
      note: 'Close the row to return to the full map. You can also zoom and move around the map.',
      target: '[data-tour="map"]',
    },
    {
      id: 'hover', phase: 'Meet the tool', title: 'Read about a person or thing',
      body: 'Move your pointer over a person or thing on the map. Read its details and notice the connected items. On a touch screen, tap the item instead.',
      target: '[data-tour="map"]',
    },
    {
      id: 'flows', phase: 'Meet the tool', title: 'Follow a connection',
      body: 'Move your pointer over a line, or tap it. Read what information moves between its two ends and whether that connection is affected by the event.',
      target: '[data-tour="map"]',
    },
    {
      id: 'details', phase: 'Meet the tool', title: 'Inspect something that interests you',
      body: 'Click or tap an item to select it. It becomes context for your AI questions. Try selecting a second item, then select either item again to remove it.',
      target: '[data-tour="map"]',
    },
    {
      id: 'search', phase: 'Meet the tool', title: 'Find something on the map',
      body: easy ? 'Use the search at the top to find an item by name. Try pharmacy, then clear the search to see the whole map again.' : 'Open the magnifying glass and search for pharmacy. Clear the search to see the whole map again.',
      target: '[data-tour="search"]',
    },
    {
      id: 'event', phase: 'Meet the tool', title: 'Look at what the new event changes',
      body: easy ? 'Choose the event the researcher assigned in step 1 of the guide. Step 2 shows what it affects. A red ring marks an affected item; a broken connection marks an interrupted flow.' : 'Choose the event the researcher assigned from the top bar. A red ring marks an affected item; a broken connection marks an interrupted flow. Use Play or the timeline to replay the changes.',
      note: 'A life-changing event is a major change that disrupts daily life or care. The no-event view shows everyday care, not the first study task.',
      target: easy ? '[data-tour="guide"]' : '[data-tour="event"]',
    },
    {
      id: 'ai', phase: 'Meet the tool', title: 'Ask questions in your own words',
      body: 'Open the AI assistant and type a question, or choose a suggested question. You can ask what an event affects, how things connect, or what information is missing. Ask follow-up questions if an answer is unclear.',
      points: [role === 'patient' ? 'For example: What could make this change hard to manage day to day?' : role === 'caregiver' ? 'For example: How does this change the support the caregiver can realistically provide?' : 'For example: Which assumptions in the care plan need to be checked after this event?'],
      note: 'The AI can be wrong or leave things out. Question its suggestions. Do not enter names, records, or other private health details.',
      target: '[data-tour="assistant"]',
    },
    {
      id: 'ideas', phase: 'Meet the tool', title: 'Explore a possible response',
      body: easy ? 'In step 3 of the guide, ask for ideas or write your own. Use an idea to see its proposed changes on the map. You can ask the AI about its benefits, risks, and what might make it hard to carry out.' : 'Open the ideas panel beside the editing tools to ask for options or describe your own idea. Use an idea to see its proposed changes on the map and ask the AI about benefits, risks, and practical limits.',
      note: 'Only one idea is shown on the map at a time. Remove it or choose another to compare. These are possible changes, not predictions or real care actions.',
      target: easy ? '[data-tour="guide"]' : '[data-tour="editing"]',
    },
    {
      id: 'edit', phase: 'Meet the tool', title: 'Adjust the map when useful',
      body: 'The bottom toolbar lets you add an item, connect two items, mark something as affected, or edit its details. Use these only when they help you express an idea. You do not need to try every control.',
      note: 'Export, import, and reset are under the extra actions. Reset can clear your work, so check with the researcher first.',
      target: '[data-tour="editing"]',
    },
    {
      id: 'decision', phase: 'Your study task', title: 'Explore, then explain your decision',
      body: DECISION_TEXT[role],
      points: ['Think aloud: say what you notice, what you wonder about, and why it matters.', 'Consider the options, what matters most, and what support or information is still missing.', 'If asked, share just the EcoCare window with the researcher.'],
      note: 'You may use the map, the AI, or both. You do not have to agree with an AI suggestion.',
    },
    {
      id: 'finish', phase: 'Your study task', title: 'After you have explored',
      body: 'Tell the researcher your decision and reasoning, then complete the second questionnaire they provide. Finally, discuss your experience in a short interview.',
      points: ['Describe how informed, supported, or unsure you felt about the decision.', 'Share what helped, what was confusing, and how this compares with your usual approach.'],
      note: 'Opening or finishing this tour does not complete the study. Reopen Study & tool tour any time for these reminders.',
    },
  ];
  return steps;
}

export const SESSION_PHASES = [
  { title: 'Talk about your experience', text: 'Discuss changes that have affected care and how you usually respond.' },
  { title: 'Make a first decision', text: 'Read the first scenario without EcoCare, explain your choice, and complete questionnaire 1.' },
  { title: 'Explore a different event', text: 'Use EcoCare for the second event. Think aloud while exploring, then explain your decision.' },
  { title: 'Reflect on the experience', text: 'Complete questionnaire 2 and talk with the researcher about the tool.' },
];

export interface TourRect { left: number; top: number; width: number; height: number }

/** A study iframe can be taller than the part currently visible in the page. */
export function visibleTourViewport(width: number, height: number, frameTop = 0, parentHeight = height) {
  const top = Math.min(height, Math.max(0, -frameTop));
  return { width, top, height: Math.max(1, Math.min(height, parentHeight - frameTop) - top) };
}

/** Prefer an unoccupied side of the highlighted control; constrain short screens. */
export function placeTourCard(view: { width: number; height: number }, target: TourRect | null, measuredHeight: number, wide = false) {
  const margin = 12;
  const width = Math.min(wide ? 600 : 410, view.width - margin * 2);
  const maxHeight = Math.min(measuredHeight, view.height - margin * 2);
  let left = (view.width - width) / 2;
  let top = (view.height - maxHeight) / 2;
  if (target && view.width >= 760) {
    const right = target.left + target.width + 18;
    if (right + width <= view.width - margin) { left = right; top = target.top; }
    else if (target.left - width - 18 >= margin) { left = target.left - width - 18; top = target.top; }
    else if (target.top + target.height + maxHeight + 18 <= view.height - margin) { top = target.top + target.height + 18; left = target.left; }
    else if (target.top - maxHeight - 18 >= margin) { top = target.top - maxHeight - 18; left = target.left; }
    else { left = view.width - width - 24; top = view.height - maxHeight - 24; }
  } else if (target) {
    top = target.top - maxHeight - 18 >= margin ? target.top - maxHeight - 18 : view.height - maxHeight - margin;
  }
  return { width, maxHeight, left: Math.max(margin, Math.min(left, view.width - width - margin)), top: Math.max(margin, Math.min(top, view.height - maxHeight - margin)) };
}
