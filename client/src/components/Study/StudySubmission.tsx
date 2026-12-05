import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, CloudUpload, KeyRound, LoaderCircle, LockKeyhole, AlertCircle } from 'lucide-react';
import type { StudySession } from './studyModel';
import { readResearch, readSubmission, saveSubmission } from '../../lib/studyResearch/journal';
import { prepareSubmission, submissionError, validParticipantCode, type SubmissionDraft } from '../../lib/studyResearch/submissionModel';
import { personalStudy } from '../../lib/personalStudyRuntime';

export function StudySubmission({ session, tr, onBusy }: {
  session: StudySession; tr: (text: string) => string; onBusy: (busy: boolean) => void;
}) {
  const [code, setCode] = useState(personalStudy()?.subjectCode ?? '');
  const [draft, setDraft] = useState<SubmissionDraft>();
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  useEffect(() => {
    let active = true;
    readSubmission<SubmissionDraft>(session.id).then(saved => {
      if (active && saved) { setDraft(saved); setCode(saved.participantCode); }
    }).catch(() => { if (active) setError('This browser cannot save a recovery copy. Please download your responses and ask the researcher for help.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [session.id]);
  useEffect(() => {
    if (!sending) return;
    const preventLeaving = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', preventLeaving);
    return () => window.removeEventListener('beforeunload', preventLeaving);
  }, [sending]);

  async function submit() {
    if (inFlight.current || draft?.receipt || loading) return;
    if (!validParticipantCode(code)) { setError('Use the participant code from your researcher: letters, numbers, dots, hyphens, or underscores.'); return; }
    inFlight.current = true; setSending(true); onBusy(true); setError(''); setProgress(0);
    try {
      const frozen = draft ?? await prepareSubmission(session, code, await readResearch(session.id));
      // Freeze and persist before contacting Firebase. Retrying always sends the same data.
      await saveSubmission(frozen);
      setDraft(frozen);
      const { uploadStudy } = await import('../../lib/studyResearch/firebase');
      const receipt = await uploadStudy(frozen, setProgress);
      const confirmed = { ...frozen, receipt };
      setDraft(confirmed);
      try { await saveSubmission(confirmed); }
      catch { setError('Firebase confirmed your submission, but this browser could not save the receipt. Download a copy before leaving.'); }
    } catch (error) { setError(submissionError(error)); }
    finally { inFlight.current = false; setSending(false); onBusy(false); }
  }

  return <section className={`study-submission ${draft?.receipt ? 'is-submitted' : ''}`} aria-labelledby="study-submit-title" aria-busy={sending || loading}>
    <div className="study-submission-heading"><span className="study-submission-icon">{draft?.receipt ? <CheckCircle2 size={23} /> : <CloudUpload size={23} />}</span><div>
      <h2 id="study-submit-title">{tr(draft?.receipt ? 'Your study has been sent' : 'Send your study to the researcher')}</h2>
      <p>{tr(draft?.receipt ? 'Thank you. The researcher can now access your study in Firebase.' : personalStudy() ? 'Your assigned participant code is filled in below.' : 'Ask the researcher for your participant code. Check it carefully before sending.')}</p>
    </div></div>
    {draft?.receipt ? <div className="study-submission-receipt" role="status"><span>{tr('Participant code')}<strong>{draft.participantCode}</strong></span><span>{tr('Sent on')}<strong>{new Date(draft.receipt.submittedAt).toLocaleString(session.language)}</strong></span><small>{tr('Submission reference')}: {session.id}</small></div>
      : <form onSubmit={event => { event.preventDefault(); void submit(); }}>
        <label htmlFor="study-participant-code"><KeyRound size={17} aria-hidden />{tr('Participant code')}</label>
        <div className="study-submission-fields"><input id="study-participant-code" value={code} onChange={event => { setCode(event.target.value); setError(''); }} required maxLength={64} autoComplete="off" autoCapitalize="none" spellCheck={false} readOnly={Boolean(draft) || Boolean(personalStudy())} disabled={sending || loading} aria-describedby="study-submission-note" placeholder={tr('Enter the code from your researcher')} />
          <button type="submit" className="study-primary" disabled={sending || loading || !validParticipantCode(code)}>{sending ? <LoaderCircle size={18} className="study-submit-spinner" aria-hidden /> : <CloudUpload size={18} aria-hidden />}{tr(sending ? 'Sending study...' : draft ? 'Retry submission' : 'Submit study')}</button></div>
        {sending && <div className="study-upload-progress" role="status"><progress value={progress} max={100} aria-label={tr('Upload progress')} /><span>{progress}%</span><p>{tr('Keep this tab open until your submission is confirmed.')}</p></div>}
        <p id="study-submission-note" className="study-submission-note"><LockKeyhole size={16} aria-hidden />{tr('This sends your background answers, decisions, questionnaires, clicks, map changes, and AI conversations to the research project. Use your code, not your name.')}</p>
        {draft && <p className="study-muted">{tr('Your code and study copy are saved for retry. A retry will not create a second submission.')}</p>}
      </form>}
    {error && <p className="study-alert" role="alert"><AlertCircle size={18} aria-hidden />{tr(error)}</p>}
  </section>;
}
