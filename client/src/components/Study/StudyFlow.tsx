import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronDown, Download, FileText, FlaskConical, Heart, PanelsTopLeft, Shuffle, LockKeyhole, Pause, Play, Stethoscope, Users } from 'lucide-react';
import { samplePatient } from '../../data/samplePatient';
import { PARTICIPANT_ROLES, ROLE_PROFILES, type ParticipantRole } from '../../lib/participantRoles';
import { readStudyConfig } from '../../lib/studyConfig';
import { useEcoStore } from '../../store/useEcoStore';
import { translate } from '../../i18n';
import { TextCaseView } from './TextCaseView';
import { StudyIntakeForm } from './StudyIntakeForm';
import { STUDY_REVIEW_DECISION } from './studyGuidance';
import { STUDY_KEY, RESPONSE_LABELS, advance, answered, decisionFromIdea, exportSession, importSelectedIdea, parseSession, questionnaire, readSelectedIdea, startSession, validEvents, type Answer, type StudySession } from './studyModel';
import { conditionAt, drawFirstCondition, interactiveTrial, studySteps, type Condition, type OrderSource } from './studyOrder';
import './study.css';
import './studyWorkspace.css';
import { StudySubmission } from './StudySubmission';
import { attachClickRecording } from '../../lib/studyResearch/capture';
import { attachResearchBridge, clearResearch, readResearch, readSubmission, recordingContext, recordingKey, RECORDING_WARNING } from '../../lib/studyResearch/journal';
import { researchExport, type SubmissionDraft } from '../../lib/studyResearch/submissionModel';
import { personalStudy, personalDecisionPrompt } from '../../lib/personalStudyRuntime';
import { researchApi } from '../Research/researchApi';

const RECORDING_NOTICE = 'During the study, EcoCare records your answers, decisions, clicks and their screen positions, map changes, and AI conversations. At the end, enter the code from your researcher and choose Submit study to send this data to the research project in Firebase. A recovery copy stays in this browser until you clear the session. Messages sent to AI are also processed by the AI service. Please do not enter real names or identifying health details. You can pause or stop at any time.';


const ROLE_ICONS = { patient: Heart, caregiver: Users, clinician: Stethoscope };
const DECISION_PROMPTS = {
  patient: 'Imagine you are in Jordan’s situation. What would you choose to do next, and why?',
  caregiver: 'Imagine you support Jordan. What would you choose to do next to help, and why?',
  clinician: 'Imagine Jordan is your patient. What care plan would you choose next, and why?',
};

function savedDraft() {
  try { const raw = sessionStorage.getItem(STUDY_KEY) ?? (personalStudy()?.progress ? JSON.stringify(personalStudy()!.progress) : null); return { raw, session: parseSession(raw), error: '' }; }
  catch { return { raw: null, session: null, error: 'This browser cannot save your progress. Download a copy before leaving.' }; }
}
function download(data: string, filename: string) {
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function StudyFlow() {
  const personal = personalStudy();
  const cases = personal?.maps.flatMap(map => map.scenarios) ?? samplePatient.scenarios;
  const [draft] = useState(savedDraft);
  const [config] = useState(() => readStudyConfig());
  const [session, setSession] = useState<StudySession | null>(draft.session);
  const [paused, setPaused] = useState(Boolean(draft.session && draft.session.phase !== 'complete'));
  const [storageError, setStorageError] = useState(draft.error);
  const [researchStorageError, setResearchStorageError] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [error, setError] = useState('');
  const [importError, setImportError] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [role, setRole] = useState<ParticipantRole>(personal?.role ?? config.role ?? 'patient');
  const [language, setLanguage] = useState<'en' | 'zh'>(personal?.language ?? config.lang ?? 'en');
  const [baseline, setBaseline] = useState(personal?.maps[0].scenarios[0].id ?? config.baselineEventId ?? cases.find(sc => sc.id !== config.eventId)!.id);
  const [event, setEvent] = useState(personal?.maps[1].scenarios[0].id ?? config.eventId ?? cases.find(sc => sc.id !== (config.baselineEventId ?? cases[0].id))!.id);
  const [firstCondition, setFirstCondition] = useState<Condition>(personal?.firstCondition ?? 'text-description');
  const [orderSource, setOrderSource] = useState<OrderSource>(personal?.orderSource ?? 'researcher');
  const [researcherReady, setResearcherReady] = useState(false);
  const [workspaceOpened, setWorkspaceOpened] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const workspace = useRef<HTMLIFrameElement>(null);
  const lang = session?.language ?? language;
  const tr = (text: string) => translate(lang, text);
  const steps = studySteps(session ? session.firstCondition : firstCondition);
  const stage = session?.phase === 'complete' ? steps.length : steps.findIndex(step => step.phase === session?.phase);
  const stepLabel = session?.phase === 'complete' ? 'Study tasks complete' : session?.phase === 'intake' ? 'Background questionnaire' : steps[Math.min(stage, steps.length - 1)]?.label;
  const review = session?.phase === 'decision2';
  const edited = session?.interactiveDecisionEdited ?? session?.decision2Edited;
  const survey = session?.phase === 'survey1' || session?.phase === 'survey2';
  const trial = steps[stage]?.trial ?? 0;
  const activeEvent = cases.find(sc => sc.id === (session ? trial === 1 ? session.event : session.baseline : baseline))!;
  const [cloudError, setCloudError] = useState('');
  const latestProgress = useRef<StudySession | null>(null);
  const progressSending = useRef(false);
  async function syncProgress() {
    if (!personal || progressSending.current) return;
    progressSending.current = true;
    try {
      while (latestProgress.current) {
        const progress = latestProgress.current;
        await researchApi('saveStudy', { id: personal.id, progress });
        if (latestProgress.current === progress) latestProgress.current = null;
      }
      setCloudError('');
    } catch { setCloudError('Progress could not be saved online. Your copy is still in this tab. Check your connection and retry.'); }
    finally { progressSending.current = false; }
  }
  useEffect(() => {
    if (!personal || !session) return;
    latestProgress.current = session;
    const timer = window.setTimeout(() => void syncProgress(), 700);
    return () => window.clearTimeout(timer);
  }, [session]);

  useEffect(() => { useEcoStore.getState().setLanguage(lang); }, [lang]);
  useEffect(() => {
    const warn = () => setResearchStorageError(true);
    window.addEventListener(RECORDING_WARNING, warn);
    return () => window.removeEventListener(RECORDING_WARNING, warn);
  }, []);
  useEffect(() => {
    if (!session) return;
    try { sessionStorage.setItem(recordingKey(session.id), JSON.stringify({ sessionId: session.id, phase: session.phase, trial: trial + 1, role: session.role, enabled: Boolean(session.researchNoticeAcceptedAt) && !paused && session.phase !== 'complete' })); }
    catch { setResearchStorageError(true); }
    return () => { try { sessionStorage.removeItem(recordingKey(session.id)); } catch { /* The storage warning remains visible. */ } };
  }, [session?.id, session?.phase, session?.researchNoticeAcceptedAt, paused, trial]);
  useEffect(() => attachClickRecording(document, () => recordingContext('study')), []);
  useEffect(() => session ? attachResearchBridge(session.id) : undefined, [session?.id]);
  useEffect(() => {
    if (session?.phase === 'explore' && !paused) setWorkspaceOpened(true);
  }, [session?.phase, paused]);
  useEffect(() => {
    // A resumed picture-task draft now receives text. Do not relabel completed trials.
    if (session?.phase === 'case' && !paused && session.readingCondition !== 'text-description') {
      setSession(current => current ? { ...current, readingCondition: 'text-description' } : current);
    }
  }, [session?.phase, session?.readingCondition, paused]);
  useEffect(() => {
    if (!session) return;
    try { sessionStorage.setItem(STUDY_KEY, JSON.stringify(session)); setStorageError(''); }
    catch { setStorageError('This browser cannot save your progress. Download a copy before leaving.'); }
  }, [session]);
  useEffect(() => {
    const target = heading.current ?? (session?.phase === 'explore' && !paused ? document.querySelector<HTMLElement>('#study-guide-host h1') : null);
    target?.focus(); setError(''); setConfirmRestore(false); window.scrollTo(0, 0);
  }, [session?.phase, session?.page, paused]);
  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== workspace.current?.contentWindow || event.data?.type !== STUDY_REVIEW_DECISION || !session || paused || session.phase !== 'explore') return;
      // The workspace renders the action only for a selection; verify again at the boundary.
      try { if (!readSelectedIdea(sessionStorage, session)) return; } catch { return; }
      next();
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [session, paused]);

  function next() {
    if (!session) return;
    let current = session;
    if (session.phase === 'explore') {
      let idea: ReturnType<typeof readSelectedIdea>;
      try { idea = readSelectedIdea(sessionStorage, session); } catch { /* Browser storage may be unavailable. */ }
      setImportError(idea === undefined);
      current = importSelectedIdea(session, idea);
    }
    const result = advance(current);
    if (result === session) { setError('Write your decision, or choose “I cannot decide yet”.'); return; }
    setSession(result);
  }
  function recordDecision(value: string) {
    if (!session) return;
    const decisions = [...session.decisions] as [string, string];
    decisions[trial] = value;
    setSession({ ...session, decisions, ...(review ? { interactiveDecisionEdited: true } : {}) });
    setConfirmRestore(false);
    setError('');
  }
  function restoreSelectedIdea() {
    if (!session?.selectedIdea) return;
    setSession(importSelectedIdea(session, session.selectedIdea, true));
    setConfirmRestore(false);
    setError('');
    document.getElementById('study-decision')?.focus();
  }
  function recordAnswer(number: number, value: Answer) {
    if (!session) return;
    const answers = [...session.answers] as StudySession['answers'];
    answers[trial] = { ...answers[trial], [number]: value };
    setSession({ ...session, answers }); setError('');
  }
  function nextSurveyPage() {
    if (!session) return;
    const missing = Array.from({ length: 4 }, (_, i) => session.page * 4 + i + 1).find(i => !answered(session.answers[trial][i]));
    if (missing) {
      setError('Choose one response for each statement.');
      document.querySelector<HTMLInputElement>(`#study-q-${missing} input`)?.focus();
      return;
    }
    if (session.page < 3) setSession({ ...session, page: session.page + 1 });
    else next();
  }
  async function saveCopy() {
    if (!session) return;
    try {
      const saved = await readSubmission<SubmissionDraft>(session.id).catch(() => undefined);
      const data = saved ? { ...JSON.parse(saved.payload), submissionReceipt: saved.receipt ?? null } : researchExport(session, await readResearch(session.id));
      download(JSON.stringify(data, null, 2), `EcoCare-study-${session.id}.json`);
    } catch { setStorageError('This browser cannot save your progress. Download a copy before leaving.'); download(JSON.stringify(exportSession(session), null, 2), `EcoCare-responses-only-${session.id}.json`); }
  }
  async function clearSession() {
    if (!session || uploadBusy || !window.confirm(tr('Clear this study session? Download the responses first. This cannot be undone.'))) return;
    try {
      if (await readSubmission(session.id)) {
        const { signOutStudy } = await import('../../lib/studyResearch/firebase');
        await signOutStudy();
      }
      await clearResearch(session.id);
      sessionStorage.removeItem(recordingKey(session.id));
      sessionStorage.removeItem(STUDY_KEY);
      for (const key of [`ecocare:workspace:${session.id}`, 'ecocare:study-shell']) {
        sessionStorage.removeItem(key); sessionStorage.removeItem(`${key}:tour`); sessionStorage.removeItem(`${key}:tour-seen`);
      }
    }
    catch { setError('The saved session could not be cleared. Please ask the researcher for help.'); return; }
    window.location.assign('?study=1');
  }
  const workspaceUrl = session ? `?${new URLSearchParams({ studyWorkspace: '1', session: session.id, role: session.role, event: interactiveTrial(session.firstCondition) === 0 ? session.baseline : session.event, trial: String(interactiveTrial(session.firstCondition) + 1), lang: session.language, mode: 'easy', ...(personal ? { personalSession: personal.id } : {}) })}` : '';
  const decision = session && <div className="study-decision">
    <label htmlFor="study-decision"><strong>{tr(personal ? personalDecisionPrompt(trial + 1) : DECISION_PROMPTS[session.role])}</strong></label>
    {personal?.events[trial].decision && <details className="study-decision-summary"><summary>{tr('The decision you described before the interview')}</summary><p>{personal.events[trial].decision}</p></details>}
    <p className="study-muted">{tr('A few sentences are enough. There is no right or wrong answer. Please do not include real names or private health details.')}</p>
    {review && session.selectedIdea && <div className="study-idea-import" id="study-import-note">
      <p>{tr(edited ? 'Your edits are kept below. You can keep editing or start again from your selected EcoCare idea.' : 'Your selected EcoCare idea is copied below. You can change it before continuing.')}</p>
      {session.decisions[trial] !== decisionFromIdea(session.selectedIdea, lang) && (confirmRestore ? <div className="study-restore-confirm" role="group" aria-label={tr('Replace your edits?')}>
        <p>{tr('Replace your current decision with the idea selected in EcoCare? Your edits here will be replaced.')}</p>
        <div><button type="button" autoFocus onClick={() => { setConfirmRestore(false); window.requestAnimationFrame(() => document.getElementById('study-restore-idea')?.focus()); }}>{tr('Keep my edits')}</button><button type="button" onClick={restoreSelectedIdea}>{tr('Replace decision')}</button></div>
      </div> : <button type="button" id="study-restore-idea" className="study-text-button" onClick={() => setConfirmRestore(true)}>{tr('Use selected idea again')}</button>)}
    </div>}
    {review && importError && <p className="study-alert" role="alert">{tr('We could not load your selected idea. You can write your decision here or return to EcoCare.')}</p>}
    <textarea id="study-decision" rows={review ? 7 : 4} maxLength={personal ? 6000 : 12000} value={session.decisions[trial]} onChange={e => recordDecision(e.target.value)} aria-describedby={review && session.selectedIdea ? 'study-import-note' : undefined} aria-invalid={Boolean(error)} />
    <button type="button" className="study-text-button" onClick={() => recordDecision(tr('I cannot decide yet.'))}>{tr('I cannot decide yet.')}</button>
    <p className="study-muted">{tr('Your decision will be kept as it is when you continue to the questions.')}</p>
  </div>;

  return <div className={`study-shell ${session?.phase === 'explore' && !paused ? 'study-shell-exploring' : ''}`} lang={lang}>
    <header className={`study-header ${session && !paused ? 'study-header-with-progress' : ''}`}>
      <a className="study-brand" href="/" aria-label="EcoCare">EcoCare <span><FlaskConical size={14} aria-hidden />{tr('Study mode')}</span></a>
      {session && !paused && stage >= 0 && <nav className="study-progress-compact" aria-label={tr('Study progress')}><details><summary><span className="study-progress-count">{Math.min(stage + 1, steps.length)} / {steps.length}</span><strong>{tr(stepLabel!)}</strong><ChevronDown size={14} aria-hidden /></summary><ol>{steps.map(({ label }, i) => <li key={label} aria-current={stage === i ? 'step' : undefined} className={stage > i ? 'is-done' : ''}><span>{stage > i ? <Check size={14} aria-hidden /> : i + 1}</span>{tr(label)}</li>)}</ol></details><div className="study-progress-track" aria-hidden>{steps.map(({ label }, i) => <span key={label} className={stage >= i ? 'is-done' : ''} />)}</div></nav>}
      <div className="study-header-actions">
        {session ? <>
          <span className="study-role">{tr(ROLE_PROFILES[session.role].label)}</span>
          <button type="button" onClick={saveCopy} title={tr('Download responses')} aria-label={tr('Download responses')}><Download size={18} /></button>
          {session.phase !== 'complete' && !paused && <button type="button" title={tr('Pause')} aria-label={tr('Pause')} onClick={() => setPaused(true)}><Pause size={16} aria-hidden /><span className="study-pause-label">{tr('Pause')}</span></button>}
        </> : personal ? <span className="study-role">{tr(ROLE_PROFILES[personal.role].label)} · {language === 'zh' ? '简体中文' : 'English'}</span> : <label className="study-language"><span>{tr('Language')}</span><select value={language} onChange={e => setLanguage(e.target.value as 'en' | 'zh')}><option value="en">English</option><option value="zh">简体中文</option></select></label>}
      </div>
    </header>
    {storageError && <p className="study-alert" role="alert">{tr(storageError)}</p>}
    {cloudError && <p className="study-alert" role="alert">{tr(cloudError)} <button type="button" onClick={() => void syncProgress()}>{tr('Retry')}</button></p>}
    {researchStorageError && <p className="study-alert" role="alert">{tr('Some interaction records could not be saved in this browser. Keep this tab open, download a recovery copy, and tell the researcher.')}</p>}

    {!session && personal && <main className="study-main study-setup">
      <p className="study-eyebrow">{tr('Before we begin')}</p><h1 ref={heading} tabIndex={-1}>{tr('Your care. Two life changes.')}</h1>
      <p className="study-lead">{tr('This session uses the care information you shared and the maps reviewed with your researcher. You will read about one event and explore the other with EcoCare. After each decision, respond to 16 statements.')}</p>
      <ol className="study-overview">{personal.events.map((item, index) => <li key={item.id}><span>{index + 1}</span><div><strong>{item.title}</strong><p>{tr(conditionAt(personal.firstCondition, index) === 'EcoCare' ? 'Interactive EcoCare' : 'Text description')}</p><p>{item.timing}</p></div></li>)}</ol>
      <p>{tr('For an event that already happened, tell us about the decision you made. For a current or upcoming event, tell us what you would choose. There are no right or wrong answers.')}</p>
      <div className="study-privacy"><LockKeyhole size={18} aria-hidden /><p>{tr('Your study responses are saved to the research project. EcoCare also records clicks, map changes, and AI conversations. At the end, submit the interaction record using your assigned code. Please avoid real names or identifying details. You can pause at any time.')}</p></div>
      <label className="study-ready"><input type="checkbox" checked={researcherReady} onChange={e => setResearcherReady(e.target.checked)} /><span>{tr('My researcher has completed the consent and introduction, and confirmed these two situations.')}</span></label>
      <div className="study-footer"><span>{personal.subjectCode}</span><button className="study-primary" disabled={!researcherReady} onClick={() => { const started = startSession(personal.role, baseline, event, personal.language, personal.firstCondition, personal.orderSource); setSession({ ...started, id: personal.id, personalAssignment: { id: personal.id, entryId: personal.entryId, mapVersion: personal.mapVersion, intakeRevision: personal.intakeRevision } }); setPaused(false); }}>{tr('Begin study')}<ArrowRight size={17} /></button></div>
    </main>}
    {!session && !personal && <main className="study-main study-setup">
      <p className="study-eyebrow">{tr('Before we begin')}</p>
      <h1 ref={heading} tabIndex={-1}>{tr('Two situations that require your opinion')}</h1>
      <p className="study-lead">{tr('You will consider two different situations in Jordan’s diabetes care. You will read a text description for one and use interactive EcoCare for the other. After each decision, you will respond to the same 16 statements.')}</p>
      <ol className="study-overview">{[0, 1].map(i => {
        const reading = conditionAt(firstCondition, i, 'text-description') !== 'EcoCare';
        return <li key={i}><span>{i + 1}</span><div><strong>{tr(reading ? 'Read and make a decision' : 'EcoCare and your decision')}</strong><p>{tr(reading ? 'Read the case information, decide what to do, then respond to 16 statements.' : 'Explore the situation with EcoCare, decide what to do, then respond to 16 statements.')}</p></div></li>;
      })}<li><span>3</span><div><strong>{tr('Talk with the researcher')}</strong><p>{tr('Share what was helpful, unclear, or missing.')}</p></div></li></ol>
      <section className="study-setup-fields" aria-labelledby="study-setup-title">
        <h2 id="study-setup-title">{tr('Set up with your researcher')}</h2>
        <fieldset><legend>{tr('Which point of view will you use?')}</legend><div className="study-role-options">{PARTICIPANT_ROLES.map(r => { const Icon = ROLE_ICONS[r]; return <label key={r} className={role === r ? 'selected' : ''}><input type="radio" name="study-role" value={r} checked={role === r} onChange={() => setRole(r)} /><Icon size={18} aria-hidden /><span>{tr(ROLE_PROFILES[r].label)}</span></label>; })}</div></fieldset>
        <div className="study-event-fields"><label>{tr(firstCondition !== 'EcoCare' ? 'First situation · text description' : 'First situation · EcoCare')}<select value={baseline} onChange={e => { setBaseline(e.target.value); if (event === e.target.value) setEvent(samplePatient.scenarios.find(sc => sc.id !== e.target.value)!.id); }}>{samplePatient.scenarios.map(sc => <option key={sc.id} value={sc.id}>{tr(sc.easyName ?? sc.name)}</option>)}</select></label><label>{tr(firstCondition !== 'EcoCare' ? 'Second situation · EcoCare' : 'Second situation · text description')}<select value={event} onChange={e => setEvent(e.target.value)}>{samplePatient.scenarios.filter(sc => sc.id !== baseline).map(sc => <option key={sc.id} value={sc.id}>{tr(sc.easyName ?? sc.name)}</option>)}</select></label></div>
        <fieldset><legend>{tr('Which condition should come first?')}</legend>
          <div className="study-role-options study-order-options">{(['text-description', 'EcoCare'] as const).map(value => {
            const Icon = value === 'text-description' ? FileText : PanelsTopLeft;
            return <label key={value} className={firstCondition === value ? 'selected' : ''}>
              <input type="radio" name="condition-order" checked={firstCondition === value} onChange={() => { setFirstCondition(value); setOrderSource('researcher'); }} />
              <Icon size={17} aria-hidden />{tr(value === 'text-description' ? 'Text description first' : 'Interactive EcoCare first')}
            </label>;
          })}<button type="button" onClick={() => { setFirstCondition(drawFirstCondition()); setOrderSource('random'); }}><Shuffle size={16} aria-hidden />{tr('Randomize order')}</button></div>
          <span role="status" className="study-muted">{orderSource === 'random' ? tr(firstCondition === 'text-description' ? 'Random draw: text description first.' : 'Random draw: interactive EcoCare first.') : ''}</span>
        </fieldset>
        {config.eventConflict && <p className="study-alert">{tr('The link assigned the same event twice. Confirm two different situations with the researcher.')}</p>}
        {lang === 'zh' && <p className="study-alert">{tr('The Chinese questionnaire is a draft translation. Please confirm with the researcher before using it in a study.')}</p>}
        <label className="study-ready"><input type="checkbox" checked={researcherReady} onChange={e => setResearcherReady(e.target.checked)} /><span>{tr('My researcher has completed the consent and introduction, and confirmed these two situations.')}</span></label>
      </section>
      <div className="study-privacy"><LockKeyhole size={18} aria-hidden /><p>{tr(RECORDING_NOTICE)}</p></div>
      {draft.raw && !draft.session && <p className="study-alert">{tr('A previous draft could not be opened.')} <button type="button" className="study-text-button" onClick={() => download(draft.raw!, 'EcoCare-recovery.json')}>{tr('Download recovery copy')}</button></p>}
      <div className="study-footer"><a href="/">{tr('Back to EcoCare')}</a><button type="button" className="study-primary" disabled={!researcherReady || !validEvents(baseline, event)} onClick={() => { setSession(startSession(role, baseline, event, language, firstCondition, orderSource)); setPaused(false); }}>{tr('Begin study')}<ArrowRight size={17} aria-hidden /></button></div>
    </main>}

    {session && paused && <main className="study-main study-pause"><div className="study-status-icon"><Pause size={26} aria-hidden /></div><h1 ref={heading} tabIndex={-1}>{tr('Take your time.')}</h1><p className="study-lead">{tr('Your responses are kept in this tab. Resume when you are ready, or download them before leaving. Ask the researcher if you would like to stop.')}</p>{!session.researchNoticeAcceptedAt && <div className="study-privacy"><LockKeyhole size={18} aria-hidden /><p>{tr(RECORDING_NOTICE)}</p></div>}<p>{tr('Next:')} {tr(stepLabel!)}</p><div className="study-footer"><button type="button" onClick={saveCopy}><Download size={17} aria-hidden />{tr('Download responses')}</button><button type="button" className="study-primary" onClick={() => { if (!session.researchNoticeAcceptedAt) setSession({ ...session, researchNoticeAcceptedAt: new Date().toISOString() }); setPaused(false); }}><Play size={17} aria-hidden />{tr(session.researchNoticeAcceptedAt ? 'Resume study' : 'Agree & resume study')}</button></div><a className="study-text-button" href="/">{tr('Leave study')}</a></main>}

    {session && !paused && session.phase === 'intake' && <StudyIntakeForm role={session.role} answers={session.intake ?? {}} heading={heading} tr={tr}
      onChange={intake => setSession({ ...session, intake })} onContinue={next} />}

    {session && !paused && session.phase === 'case' && <main className="study-main study-case">
      <p className="study-eyebrow">{tr(trial === 0 ? 'Part 1 · Text description' : 'Part 2 · Text description')}</p><h1 ref={heading} tabIndex={-1}>{tr(personal ? 'Read the situation and describe your decision.' : 'Read the situation. What would you do?')}</h1>
      {trial === 1 && <p className="study-situation-change"><FileText size={20} aria-hidden />{tr(personal ? 'You are now considering your other event. Describe the decision for this situation.' : 'You are now considering a different situation. Make a new decision based on the event below.')}</p>}
      <p className="study-lead">{tr(personal ? 'Read your care information and what this event changes. Then describe your decision. Tell the researcher if anything needs correcting.' : 'Read about Jordan, the care factors, and what this event changes. Then write your decision. You can ask the researcher to explain any unfamiliar words.')}</p>
      <TextCaseView patient={personal?.maps[trial] ?? samplePatient} scenario={activeEvent} tr={tr} />
      {decision}{error && <p className="study-alert" role="alert">{tr(error)}</p>}<div className="study-footer"><span className="study-muted">{tr('Next: 16 statements about this decision')}</span><button type="button" className="study-primary" onClick={next}>{tr('Keep decision & continue')}<ArrowRight size={17} aria-hidden /></button></div>
    </main>}

    {session && workspaceOpened && (session.phase === 'explore' || review) && <section className="study-tool-stage" hidden={paused || session.phase !== 'explore'}>
      <div className="study-workspace-row">
        <iframe ref={workspace} title={tr('EcoCare study workspace')} src={workspaceUrl} className="study-workspace" />
      </div>
      <div id="study-guide-host" />
    </section>}

    {session && !paused && session.phase === 'decision2' && <main className="study-main">
      <p className="study-eyebrow">{tr(trial === 0 ? 'Part 1 · Your decision' : 'Part 2 · Your decision')}</p><h1 ref={heading} tabIndex={-1}>{tr(personal ? 'Describe your decision' : 'What would you choose now?')}</h1>
      <div className="study-event"><span>{tr(trial === 0 ? 'Your first situation' : 'Your second situation')}</span><h2>{tr(activeEvent.easyName ?? activeEvent.name)}</h2><p>{tr(activeEvent.easyStory ?? activeEvent.description)}</p></div>
      {decision}{error && <p className="study-alert" role="alert">{tr(error)}</p>}<div className="study-footer"><button type="button" onClick={() => setSession({ ...session, phase: 'explore', transitions: [...session.transitions, { phase: 'explore', at: new Date().toISOString() }] })}><ArrowLeft size={17} aria-hidden />{tr('Back to EcoCare')}</button><button type="button" className="study-primary" onClick={next}>{tr('Keep decision & continue')}<ArrowRight size={17} aria-hidden /></button></div>
    </main>}

    {session && !paused && survey && <main className="study-main study-survey">
      <p className="study-eyebrow">{tr(trial === 0 ? 'Part 1 · Your first decision' : 'Part 2 · Your second decision')}</p><h1 ref={heading} tabIndex={-1}>{tr('How do you feel about your decision?')}</h1><p className="study-lead">{tr('For each statement, choose the answer that best fits how you feel right now.')}</p>
      <section className="study-decision-summary" aria-labelledby="study-submitted-decision"><span>{tr(activeEvent.easyName ?? activeEvent.name)}</span><h2 id="study-submitted-decision"><CheckCircle2 size={18} aria-hidden />{tr('Your decision')}</h2><p>{session.decisions[trial]}</p></section>
      <div className="study-survey-page"><span>{tr('Statements')} {session.page * 4 + 1}–{session.page * 4 + 4} / 16</span><progress aria-label={tr('Questionnaire progress')} value={session.page + 1} max={4} /></div>
      <form onSubmit={e => { e.preventDefault(); nextSurveyPage(); }}>
        {questionnaire(session.role).slice(session.page * 4, session.page * 4 + 4).map((text, index) => { const number = session.page * 4 + index + 1; return <fieldset className="study-question" id={`study-q-${number}`} key={number}><legend><span>{number}</span>{tr(text)}</legend><div className="study-responses">{RESPONSE_LABELS.map((label, i) => { const value = i + 1 as Answer; return <label key={label} className={session.answers[trial][number] === value ? 'selected' : ''}><input type="radio" name={`question-${number}`} value={value} checked={session.answers[trial][number] === value} onChange={() => recordAnswer(number, value)} /><span>{tr(label)}</span></label>; })}</div></fieldset>; })}
        {error && <p className="study-alert" role="alert">{tr(error)}</p>}
        <div className="study-footer"><button type="button" disabled={session.page === 0} onClick={() => setSession({ ...session, page: session.page - 1 })}><ArrowLeft size={17} aria-hidden />{tr('Previous statements')}</button><button type="submit" className="study-primary">{tr(session.page < 3 ? 'Next statements' : trial === 1 ? 'Finish questionnaire' : session.firstCondition === 'EcoCare' ? 'Finish questions & read the next situation' : 'Finish questions & open EcoCare')}<ArrowRight size={17} aria-hidden /></button></div>
      </form>
    </main>}

    {session && session.phase === 'complete' && <main className="study-main study-complete"><div className="study-status-icon"><CheckCircle2 size={30} aria-hidden /></div><p className="study-eyebrow">{tr('Study tasks complete')}</p><h1 ref={heading} tabIndex={-1}>{tr('Thank you for sharing your perspective.')}</h1><div className="study-completion-details"><p><Check size={18} aria-hidden />{tr('Two decisions recorded')}</p><p><Check size={18} aria-hidden />{tr('Two questionnaires completed')}</p></div><StudySubmission session={session} tr={tr} onBusy={setUploadBusy} /><p className="study-lead">{tr('Please let the researcher know you are ready to talk about your experience. You can discuss what helped, what was confusing, and what you would change.')}</p><div className="study-footer"><button type="button" disabled={uploadBusy} onClick={clearSession}>{tr('Clear session')}</button><button type="button" onClick={saveCopy}><Download size={17} aria-hidden />{tr('Download responses')}</button></div>{error && <p className="study-alert" role="alert">{tr(error)}</p>}</main>}
  </div>;
}
