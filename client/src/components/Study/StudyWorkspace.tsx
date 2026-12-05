import { createElement, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, Check, ChevronDown, ChevronRight, CircleAlert, FileText, GitBranch, Heart, Info, Map, MessageCircle, PanelBottomClose, PanelBottomOpen, PenLine, Plus, Stethoscope, Unplug, Users } from 'lucide-react';
import { useActiveScenario, useBrokenFlowIds, useDisruptedEntityIds, useEcoStore, useReportedPatient } from '../../store/useEcoStore';
import { useUiText } from '../../lib/uiText';
import { ChatPanel } from '../ChatPanel/ChatPanel';
import { EasyIdeasList } from '../EasyGuide/EasyIdeasList';
import { SpeakButton } from '../common/SpeakButton';
import { revealElement } from '../../lib/revealElement';
import { StudyDecisionCard } from './StudyDecisionCard';
import { StudyToolLayout } from './StudyToolLayout';
import { StudyAssistantStack } from './StudyAssistantStack';
import { iconFor, iconForScenario } from '../../lib/entityIcons';
import { guideNextAction, guidePagination, guidePointerTarget, STUDY_DECISION_INSTRUCTIONS, STUDY_REVIEW_DECISION, STUDY_SHOW_CHAT, type StudyGuideStep, type StudyGuidePage } from './studyGuidance';
import { StudyGuidePointer } from './StudyGuidePointer';
import { useOnboardingStore } from '../Onboarding/useOnboardingStore';
import './studyWorkspace.css';
import type { EcologyProposal } from '../../types/proposals';
import { decisionText } from '../../lib/decisionRefinement';
import { MapPreviewContext } from '../../store/MapPreviewContext';
import { useWorkspaceRecording } from '../../lib/studyResearch/useStudyRecording';
import { findPreviewProposal } from '../Overlay/findPreviewProposal';
import { personalStudy, studyAIAllowed } from '../../lib/personalStudyRuntime';

/** The shell hosts the guide while this workspace retains its live map state. */
export function StudyWorkspace({ map }: { map: ReactNode }) {
  useWorkspaceRecording();
  const { tr, profile, easy, role } = useUiText();
  const aiAllowed = studyAIAllowed();
  const decisionInstructions = aiAllowed ? STUDY_DECISION_INSTRUCTIONS : [
    { title: 'Explore', text: 'Look through the map and check what fits your experience.' },
    { title: 'Write', text: 'Open Decisions and choose Write a decision. Explain your choice in your own words.' },
    { title: 'Choose', text: 'Select your decision. You can use the pencil to revise it before continuing.' },
  ];
  const scenario = useActiveScenario();
  const patient = useReportedPatient();
  const affected = useDisruptedEntityIds();
  const reportedEvent = personalStudy()?.events.find(event => event.id === scenario?.id);
  const guideAffected = reportedEvent ? new Set(reportedEvent.impacts.map(impact => impact.factorId)) : affected;
  const broken = useBrokenFlowIds();
  const selection = useEcoStore(s => s.selection);
  const guideOpen = useEcoStore(s => s.guideOpen);
  const [step, setStep] = useState<StudyGuideStep>(1);
  const [page, setPage] = useState<StudyGuidePage>(1);
  const [decisionsVisited, setDecisionsVisited] = useState(false);
  const [decisionPanelOpen, setDecisionPanelOpen] = useState(false);
  const messages = useEcoStore(s => s.messages);
  const pendingPrompt = useEcoStore(s => s.pendingChatPrompt);
  const appliedOverlay = useEcoStore(s => s.appliedOverlay);
  const [details, setDetails] = useState<string | null>(null);
  const [hoverDetails, setHoverDetails] = useState<string | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout>>();
  const previewOwner = useRef<string | null>(null);
  function keepPreview() { clearTimeout(hoverTimer.current); }
  function closePreview() { keepPreview(); previewOwner.current = null; setDetails(null); setHoverDetails(null); }
  function leavePreview(id: string) {
    // A blur from the previous card must not cancel the next card's pointer preview.
    if (previewOwner.current !== id) return;
    keepPreview();
    previewOwner.current = null;
    hoverTimer.current = setTimeout(() => setHoverDetails(current => current === id ? null : current), 140);
  }
  function showDetails(id: string | null) {
    keepPreview();
    previewOwner.current = id ? null : details;
    setHoverDetails(id ? null : details);
    setDetails(id);
  }
  function previewIdea(id: string) {
    keepPreview();
    if (details === 'own') return;
    previewOwner.current = id;
    hoverTimer.current = setTimeout(() => setHoverDetails(id), 250);
  }
  useEffect(() => () => keepPreview(), []);
  const detailIdea = useEcoStore(s => findPreviewProposal(s.messages, hoverDetails ?? details ?? '', s.suggestPanel)
    ?? s.appliedOverlay.find(p => p.id === (hoverDetails ?? details)));
  const guideHost = window.frameElement?.ownerDocument.getElementById('study-guide-host');
  const contentRef = useRef<HTMLDivElement>(null);
  const guideContentRef = useRef<HTMLDivElement>(null);
  const hideGuideRef = useRef<HTMLButtonElement>(null);
  const showGuideRef = useRef<HTMLButtonElement>(null);
  const pointerOrigin = useRef<HTMLButtonElement>(null);
  const pointerTarget = guidePointerTarget(step, page);
  const tourOpen = useOnboardingStore(s => s.open);
  const editingDecisionOrMap = useEcoStore(s => Boolean(s.refiningIdeaId || s.entityForm.open || s.flowForm.open));
  const [pointerDismissed, setPointerDismissed] = useState(false);
  const showPointer = guideOpen && pointerTarget && !pointerDismissed && !tourOpen && !editingDecisionOrMap;
  useEffect(() => {
    if (!showPointer) return;
    // Clicks in the embedded workspace don't bubble into the outer study page.
    const documents = new Set([document, guideHost?.ownerDocument ?? document]);
    const dismiss = (event: MouseEvent) => {
      if (!event.composedPath().includes(pointerOrigin.current!)) setPointerDismissed(true);
    };
    documents.forEach(doc => doc.addEventListener('click', dismiss, true));
    return () => documents.forEach(doc => doc.removeEventListener('click', dismiss, true));
  }, [showPointer, guideHost]);
  const selected = useEcoStore(s => s.appliedOverlay[0]);
  const mapPreview = decisionPanelOpen && detailIdea && detailIdea.id !== selected?.id ? detailIdea : null;
  const previousSelection = useRef(selected?.id);
  useEffect(() => {
    if (previousSelection.current === selected?.id) return;
    previousSelection.current = selected?.id;
    keepPreview();
    previewOwner.current = null;
    setHoverDetails(null);
    setDetails(selected?.id ?? null);
  }, [selected?.id]);
  const labels = [tr('Read the situation'), tr('Explore the map'), tr('Consider a decision')];
  const icons = [FileText, Map, PenLine];
  const StepIcon = icons[step - 1];
  const RoleIcon = { patient: Heart, caregiver: Users, clinician: Stethoscope }[role];
  const PageIcon = step === 1 ? page === 1 ? iconForScenario(scenario?.id ?? '') : RoleIcon : page === 1 ? CircleAlert : page === 2 ? Map : page === 3 ? Plus : MessageCircle;
  function toggleGuide(open: boolean) {
    const state = useEcoStore.getState();
    if (open) state.openGuide();
    else state.closeGuide();
    state.setHoveredEntity(null);
    requestAnimationFrame(() => (open ? hideGuideRef : showGuideRef).current?.focus({ preventScroll: true }));
  }
  function go(next: StudyGuideStep, nextPage: StudyGuidePage = 1) {
    closePreview();
    if (step !== next || page !== nextPage) setPointerDismissed(false);
    setStep(next);
    setPage(nextPage);
    setDetails(null);
    guideContentRef.current?.scrollTo({ top: 0 });
    useEcoStore.getState().setHoveredEntity(null);
    contentRef.current?.scrollTo({ top: 0 });
    contentRef.current?.closest('.study-tool-layout')?.scrollTo({ top: 0 });
    if (next === 3) openDecisions();
    else minimizeDecisions();
  }
  const story = scenario ? tr(easy ? scenario.easyStory ?? scenario.description : scenario.description) : '';
  const action = guideNextAction(step, Boolean(selected), page);
  const pagination = guidePagination(step, page);
  const actionLabel = action === 'perspective' ? 'Continue' : action === 'explore' ? 'Explore the map' : action === 'affected' ? 'Look more closely' : action === 'add' ? 'Add to the map' : action === 'ai' ? aiAllowed ? 'Try the AI helper' : 'Check your information' : action === 'consider' ? 'Consider a decision' : 'Use the selected decision';
  const caution = tr(!aiAllowed ? 'AI is off for this session. Tell your researcher if anything needs correcting.' : personalStudy() ? 'AI suggestions may be wrong. Check what fits the care information you shared.' : 'AI suggestions may be wrong. Check what fits Jordan’s situation.');
  const affectedText = tr(guideAffected.size === 1 ? '{n} thing is affected by this event' : '{n} things are affected by this event', { n: guideAffected.size });
  const brokenText = tr(broken.size === 1 ? '{n} connection is broken.' : '{n} connections are broken.', { n: broken.size });
  const mapSymbols = tr(reportedEvent ? 'Red rings mark reported difficulties. Other changes and uncertainties are described in the item details. Broken lines mark connections reported as stopped.' : 'On the map, affected things have a red ring. Broken connections have a red ✕.');
  const pageTitle = step === 1
    ? page === 1 ? tr(scenario?.easyName ?? scenario?.name ?? '') : tr('Your point of view')
    : page === 1 ? tr('What has changed?') : page === 2 ? tr('Look more closely') : page === 3 ? tr('Add what may be missing') : tr(aiAllowed ? 'Explore with the AI helper' : 'Check your information');
  const inspectInstruction = tr('Hover over a person, thing, or line to learn about it. Click a layer to see its items up close.');
  const addInstruction = tr('Use the menu at the bottom of the map to add a person, thing, or connection that is missing.');
  const aiInstruction = tr(aiAllowed ? 'Select an item on the map. In the AI helper, type a question about it or try the question below.' : 'Check the people, resources, and changes on your map. Tell your researcher about anything missing or uncertain before describing your decision.');
  const aiCaution = tr('AI can be wrong. Check its answers against the situation.');
  const aiQuestion = tr(personalStudy() ? 'Help me understand this situation and the decision involved. What should I check?' : 'What could help Jordan in this situation, and what should I check first?');
  const affectedEntities = patient.entities.filter(entity => guideAffected.has(entity.id));
  const spokenText = step === 3 ? decisionInstructions.map(item => `${tr(item.title)}. ${tr(item.text)}`).join(' ') : step === 1
    ? page === 1 ? story : `${profile.focus}. ${caution}`
    : page === 1 ? `${affectedText}. ${brokenText} ${mapSymbols}`
      : page === 2 ? `${inspectInstruction} ${affectedEntities.map(entity => tr(easy ? entity.easyLabel ?? entity.label : entity.label)).join(', ')}`
      : page === 3 ? addInstruction : `${aiInstruction} ${aiQuestion} ${aiCaution}`;
  function continueGuide() {
    if (pagination.next) go(pagination.next.step, pagination.next.page);
    else if (action === 'review' && useEcoStore.getState().appliedOverlay[0]) window.parent.postMessage({ type: STUDY_REVIEW_DECISION }, window.location.origin);
  }
  function minimizeDecisions() {
    keepPreview();
    previewOwner.current = null;
    setHoverDetails(null);
    setDecisionPanelOpen(false);
  }
  function openDecisions(id?: string) {
    setDecisionsVisited(true);
    setDecisionPanelOpen(true);
    useEcoStore.getState().openSuggestPanel();
    requestAnimationFrame(() => {
      const layout = document.querySelector<HTMLElement>('.study-tool-layout');
      if (layout && window.matchMedia('(max-width: 760px)').matches) {
        layout.scrollTo({ top: layout.scrollHeight, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
      }
      if (!id) document.getElementById('study-chat-options-heading')?.focus({ preventScroll: true });
    });
    if (id) {
      showDetails(id);
      requestAnimationFrame(() => {
        const card = document.getElementById(`study-option-${id}`);
        revealElement(card);
        card?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
      });
    }
  }
  useEffect(() => { if (pendingPrompt) minimizeDecisions(); }, [pendingPrompt]);
  function reviewDecision() {
    if (useEcoStore.getState().appliedOverlay[0]) window.parent.postMessage({ type: STUDY_REVIEW_DECISION }, window.location.origin);
  }
  function discuss() {
    minimizeDecisions();
    requestAnimationFrame(() => {
    const assistant = document.querySelector<HTMLElement>('[data-tour="study-assistant"]');
    revealElement(assistant);
    assistant?.querySelector('textarea')?.focus({ preventScroll: true });
    });
  }
  useEffect(() => {
    window.addEventListener(STUDY_SHOW_CHAT, discuss);
    return () => window.removeEventListener(STUDY_SHOW_CHAT, discuss);
  }, []);

  function renderDecision(idea: EcologyProposal, own = false) {
    return <StudyDecisionCard idea={idea} own={own} expanded={details === idea.id} previewed={hoverDetails === idea.id}
      onExpand={showDetails} onPreview={previewIdea} onLeave={leavePreview} onDiscuss={discuss} />;
  }
  const decisionOptions = decisionsVisited ? <section className="study-options study-chat-options" aria-labelledby="study-chat-options-heading">
    <EasyIdeasList additionalIdeas={[...messages.flatMap(message => message.proposals ?? []), ...appliedOverlay]} renderIdea={renderDecision} leading={<OwnDecision editing={details === 'own'} renderSaved={idea => renderDecision(idea, true)} onPreview={showDetails} onEdit={() => { keepPreview(); setHoverDetails(null); setDetails(details === 'own' ? null : 'own'); }} onClose={closePreview} />} onDiscuss={discuss} />
  </section> : undefined;

  const compactInstruction = step === 1 ? page === 1 ? story : profile.focus
    : step === 2 ? page === 1 ? mapSymbols : page === 2 ? inspectInstruction : page === 3 ? addInstruction : aiInstruction
    : tr(aiAllowed ? 'Compare ideas, write your own, or refine a decision with AI.' : 'Write your own decision. You can revise it after exploring the map.');
  const guide = <section className={`study-guide-shell${guideOpen ? '' : ' is-collapsed'}`} data-tour="guide" aria-label={tr('Explore and decide')}>
      <h1 className="sr-only" tabIndex={-1}>{tr('Explore and decide')}</h1>
      <div className="study-guide-collapsed" hidden={guideOpen}>
        <div className="study-guide-resume">
          <span className="study-guide-resume-icon"><StepIcon size={20} aria-hidden /></span>
          <div><div className="study-guide-resume-title"><strong>{step === 3 ? labels[2] : pageTitle}</strong><small>{pagination.current} / {pagination.total}</small></div><p>{compactInstruction}</p></div>
        </div>
        <div className="study-guide-compact-actions">
          <button type="button" ref={showGuideRef} className="study-guide-toggle" aria-expanded={guideOpen} aria-controls="study-guide-content" title={tr('Show guide')} onClick={() => toggleGuide(true)}><PanelBottomOpen size={18} aria-hidden /><span>{tr('Show guide')}</span></button>
          <nav className="study-reading-tools" aria-label={tr('Guide pages')}>
            <button type="button" disabled={!pagination.previous} title={tr('Previous page')} aria-label={tr('Previous page')} onClick={() => { if (pagination.previous) go(pagination.previous.step, pagination.previous.page); }}><ArrowLeft size={18} aria-hidden /></button>
            {pagination.next && <button type="button" className="study-guide-next-arrow" title={tr('Next page')} aria-label={tr('Next page')} onClick={continueGuide}><ArrowRight size={18} aria-hidden /></button>}
          </nav>
          {selected ? <button type="button" className="study-tool-primary" onClick={reviewDecision}>{tr('Use the selected decision')}<ArrowRight size={17} aria-hidden /></button>
            : step === 3 && <button type="button" className="study-tool-primary is-awaiting-decision" onClick={() => openDecisions()}>{tr('View decisions')}<ChevronRight size={17} aria-hidden /></button>}
        </div>
      </div>
      <div id="study-guide-content" className="study-top-guide" hidden={!guideOpen}>
      <header className="study-guidance-header">
        <nav className="study-guide-nav" aria-label={tr('Explore and decide')}>
          {labels.map((label, i) => { const Icon = icons[i]; return <button type="button" key={label} data-tour={i === 2 ? 'study-decide' : undefined} aria-current={step === i + 1 ? 'step' : undefined} onClick={() => go((i + 1) as StudyGuideStep)}><Icon size={18} strokeWidth={1.75} aria-hidden /><span>{i + 1}. {label}</span></button>; })}
        </nav>
      </header>
      <div className="study-guidance-body">
      <div className="study-guide-page-toolbar">
        {pointerTarget && <button type="button" ref={pointerOrigin} className="study-guide-chat-link" onClick={() => {
          setPointerDismissed(value => !value);
          if (pointerTarget === 'decisions') openDecisions();
          else if (pointerTarget === 'assistant') discuss();
          else {
            const menu = document.querySelector<HTMLElement>('.study-map-editing');
            revealElement(menu);
            menu?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
          }
        }}>{pointerTarget === 'editing' ? <Plus size={16} aria-hidden /> : <MessageCircle size={16} aria-hidden />}<span>{tr(pointerTarget === 'editing' ? 'Show map menu' : pointerTarget === 'assistant' ? 'Show AI helper' : 'View decisions')}</span></button>}
        <SpeakButton key={`${step}-${page}`} text={spokenText} size="sm" />
        <nav className="study-reading-tools" aria-label={tr('Guide pages')}>
          <span className="study-reading-count" role="status"><span className="sr-only">{tr('Page {page} of {total}', { page: pagination.current, total: pagination.total })}</span><span aria-hidden>{pagination.current} / {pagination.total}</span></span>
          <button type="button" disabled={!pagination.previous} title={tr('Previous page')} aria-label={tr('Previous page')} onClick={() => { if (pagination.previous) go(pagination.previous.step, pagination.previous.page); }}><ArrowLeft size={19} aria-hidden /></button>
          <button type="button" className="study-guide-next-arrow" disabled={!action} title={tr(pagination.next ? 'Next page' : action ? 'Use the selected decision' : 'Choose an idea or write your own decision.')} aria-label={tr(pagination.next ? 'Next page' : 'Use the selected decision')} onClick={continueGuide}><ArrowRight size={19} aria-hidden /></button>
        </nav>
      </div>
      <div ref={guideContentRef} className="study-guidance-content" id="study-guide-page">
        {step !== 3 && <article className="study-reading-page" aria-labelledby="study-reading-title">
          <div className="study-reading-header">
            <div className="study-reading-heading"><span className="study-reading-icon"><PageIcon size={22} strokeWidth={1.75} aria-hidden /></span><h2 id="study-reading-title">{pageTitle}</h2></div>
          </div>
          <div key={`${step}-${page}`} className="study-reading-copy">
            {step === 1 && <>
              <p className={page === 2 ? 'study-reading-task' : undefined}>{page === 1 ? story : profile.focus}</p>
              {page === 2 && <p className="study-guide-caution"><Info size={19} aria-hidden /><span>{caution}</span></p>}
            </>}
            {step === 2 && page === 1 && <>
              <div className="study-impact-summary" role="status">
                <div><span className="study-impact-icon"><CircleAlert size={22} aria-hidden /></span><strong>{guideAffected.size}</strong><span>{tr(reportedEvent ? 'Items with reported changes' : 'Affected items')}</span></div>
                <div><span className="study-impact-icon"><Unplug size={22} aria-hidden /></span><strong>{broken.size}</strong><span>{tr('Broken connections')}</span></div>
              </div>
              <p className="study-guide-note">{mapSymbols}</p>
              <details className="study-situation-recap"><summary><FileText size={17} aria-hidden />{tr('Situation details')}<ChevronDown size={17} aria-hidden /></summary><p>{story}</p></details>
            </>}
            {step === 2 && page === 2 && <>
              <p className="study-guide-focus">{inspectInstruction}</p>
              <div className="study-affected-items" role="group" aria-label={tr('Affected items')} tabIndex={0}>{affectedEntities.map(entity => <button type="button" key={entity.id} aria-pressed={selection.some(s => s.kind === 'entity' && s.id === entity.id)} onMouseEnter={() => useEcoStore.getState().setHoveredEntity(entity.id)} onMouseLeave={() => useEcoStore.getState().setHoveredEntity(null)} onFocus={() => useEcoStore.getState().setHoveredEntity(entity.id)} onBlur={() => useEcoStore.getState().setHoveredEntity(null)} onClick={() => {
                const state = useEcoStore.getState();
                state.clearSelection(); state.toggleSelection({ id: entity.id, kind: 'entity' }); state.pingOnMap([entity.id]);
              }}><span className="study-affected-icon">{createElement(iconFor(entity.id, entity.category), { size: 19, 'aria-hidden': true })}</span><span>{tr(easy ? entity.easyLabel ?? entity.label : entity.label)}</span>{selection.some(s => s.kind === 'entity' && s.id === entity.id) && <Check className="study-affected-check" size={18} aria-hidden />}</button>)}</div>
              {affectedEntities.length === 0 && <p className="study-guide-note">{tr(reportedEvent ? 'No affected items were marked in the report. Tell the researcher if anything is missing.' : 'No items are currently affected.')}</p>}
            </>}
            {step === 2 && page === 3 && <>
              <p>{addInstruction}</p>
              <div className="study-guide-tools">
                <button type="button" onClick={() => useEcoStore.getState().openEntityForm()}><Plus size={19} aria-hidden />{tr('Add a person or thing')}</button>
                <button type="button" onClick={() => useEcoStore.getState().startConnectMode()}><GitBranch size={19} aria-hidden />{tr('Add a connection')}</button>
              </div>
            </>}
            {step === 2 && page === 4 && <>
              <p>{aiInstruction}</p>
              {aiAllowed && <div className="study-guide-tools study-guide-ai-prompt"><button type="button" onClick={() => {
                useEcoStore.getState().requestChatPrompt(aiQuestion);
                discuss();
              }}><MessageCircle size={19} aria-hidden /><span>{aiQuestion}</span><ArrowRight size={17} aria-hidden /></button></div>}
              <p className="study-guide-ai-caution"><Info size={15} aria-hidden />{aiAllowed ? aiCaution : caution}</p>
            </>}
          </div>
        </article>}
        {step === 3 && selected && <span className="sr-only" role="status">{tr('One decision selected')}</span>}
        {step === 3 && <ol className="study-decision-instructions" aria-label={tr('How to choose a decision')}>
          {decisionInstructions.map((item, index) => { const Icon = [Map, PenLine, Check][index]; return <li key={item.title}><span className="study-instruction-icon"><Icon size={19} aria-hidden /></span><div><strong>{tr(item.title)}</strong><p>{tr(item.text)}</p></div></li>; })}
        </ol>}
      </div>
      </div>
      <footer className="study-guide-next">
        <button type="button" ref={hideGuideRef} className="study-guide-toggle" aria-expanded={guideOpen} aria-controls="study-guide-content" aria-label={tr('Hide guide')} title={tr('Hide guide')} onClick={() => toggleGuide(false)}><PanelBottomClose size={18} aria-hidden /><span>{tr('Hide guide')}</span></button>
        <div className="study-guide-forward">{action ? <button type="button" className="study-tool-primary" onClick={continueGuide}>{tr(actionLabel)}<ArrowRight size={16} aria-hidden /></button> : <span>{tr('Choose an idea or write your own decision.')}</span>}</div>
      </footer>
      </div>
      </section>;

  return <>
    {guideHost ? createPortal(guide, guideHost) : guide}
    {showPointer && <StudyGuidePointer key={pointerTarget} target={pointerTarget!} origin={pointerOrigin} />}
    <div className="study-decision-workspace">
    <StudyToolLayout assistant={<StudyAssistantStack open={decisionPanelOpen} onOpen={() => openDecisions()} onClose={minimizeDecisions}
      decisions={decisionOptions} chat={<ChatPanel variant="drawer" renderDecision={idea => <button type="button" className="study-chat-decision-link" onClick={() => openDecisions(idea.id)}><PenLine size={17} aria-hidden /><span>{idea.title}<small>{tr('View decision')}</small></span><ChevronRight size={17} aria-hidden /></button>} />} />}>
      <div className="study-tool-main">
        <div ref={contentRef} className="study-tool-content">
          <div className="study-map-area map-workspace relative" data-preview-idea={mapPreview?.id}>
            <MapPreviewContext.Provider value={mapPreview}>{map}</MapPreviewContext.Provider>
          </div>
        </div>
      </div>
    </StudyToolLayout>
    </div>
  </>;
}

function OwnDecision({ editing, renderSaved, onEdit, onClose, onPreview }: { editing: boolean; renderSaved: (idea: EcologyProposal) => ReactNode; onEdit: () => void; onClose: () => void; onPreview: (id: string) => void }) {
  const { tr, profile } = useUiText();
  const saved = useEcoStore(s => s.suggestPanel.proposals.find(p => s.suggestPanel.userStrategyIds.includes(p.id)));
  const [text, setText] = useState(saved?.rationale ?? '');
  useEffect(() => { if (saved) setText(decisionText(saved)); }, [saved]);
  const selectedId = useEcoStore(s => s.appliedOverlay[0]?.id);
  function save() {
    const decision = text.trim();
    if (!decision) return;
    useEcoStore.getState().saveOwnDecision(decision);
    const savedDecision = useEcoStore.getState().appliedOverlay[0];
    if (savedDecision) onPreview(savedDecision.id);
    else onClose();
  }
  const selected = Boolean(saved) && saved?.id === selectedId;
  if (saved && !editing) return renderSaved(saved);
  return <>
    <article id="study-option-own" className={`study-compact-option study-own-option ${selected ? 'is-selected' : ''}`} data-tour="own-decision" aria-label={tr('Your own decision')}>
      <h3><PenLine size={16} aria-hidden />{tr('Your own decision')}</h3>
      {!editing && <p>{text.trim() || tr('What would you do, and why? You do not need to choose an AI suggestion.')}</p>}
      {!editing && <div className="study-compact-actions"><button type="button" className="study-idea-select" aria-expanded={editing} onClick={onEdit}><PenLine size={14} aria-hidden />{tr(text.trim() ? 'Edit decision' : 'Write a decision')}</button></div>}
    {editing && <div className="study-chat-own-editor" role="group" aria-label={tr('Write my own decision')}>
    <label htmlFor="study-own-decision">{tr('My decision and reasons')}</label>
    <textarea id="study-own-decision" autoFocus rows={4} value={text} onChange={event => setText(event.target.value)} placeholder={profile.strategyPlaceholder} />
    <div className="study-compact-actions"><button type="button" onClick={onClose}>{tr('Cancel')}</button><button type="button" className="study-idea-select" disabled={!text.trim()} onClick={save}>{selected ? <Check size={16} aria-hidden /> : <PenLine size={16} aria-hidden />}{tr(selected ? 'My decision is selected' : 'Use my own decision')}</button></div>
    <p className="study-own-note">{tr('Your words will be kept. You can edit them in the next step.')}</p>
  </div>}
    </article>
  </>;
}
