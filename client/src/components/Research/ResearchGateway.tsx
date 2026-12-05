import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react';
import { AlertCircle, LoaderCircle } from 'lucide-react';
import { researchApi } from './researchApi';
import { configurePersonalStudy } from '../../lib/personalStudyRuntime';
import type { PersonalStudyAssignment } from '../../../../server/src/research/model';
import './research.css';

const Dashboard = lazy(() => import('./ResearchDashboard').then(module => ({ default: module.ResearchDashboard })));
const Intake = lazy(() => import('./PersonalIntake').then(module => ({ default: module.PersonalIntake })));

export function ResearchGateway() {
  const [Page, setPage] = useState<ComponentType | null>(null);
  const [error, setError] = useState('');
  const params = new URLSearchParams(window.location.search);
  const intake = params.has('intake');
  const personal = params.has('personalStudy') || params.has('personalSession');
  const fixed = params.get('fixed') === '1';
  useEffect(() => {
    if (intake || (!personal && !fixed)) return;
    let active = true;
    async function load() {
      if (personal) {
        const token = new URLSearchParams(window.location.hash.slice(1)).get('token');
        const { assignment } = await researchApi<{ assignment: PersonalStudyAssignment }>(
          params.has('personalSession') ? 'loadStudy' : 'openStudy',
          params.has('personalSession') ? { id: params.get('personalSession') } : token ? { token } : {},
        );
        if (!active) return;
        configurePersonalStudy(assignment);
        if (token) window.history.replaceState(null, '', window.location.pathname + window.location.search);
      } else {
        const result = await researchApi<{ authenticated: boolean }>('session');
        if (!result.authenticated) { window.location.replace('?study=1'); return; }
      }
      const component = params.get('studyWorkspace') === '1'
        ? (await import('../../App')).default
        : (await import('../Study/StudyFlow')).StudyFlow;
      if (active) setPage(() => component);
    }
    void load().catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'This link could not be opened.'); });
    return () => { active = false; };
  }, []);
  if (error) return <main className="research-access"><AlertCircle size={28} /><h1>This study could not be opened</h1><p role="alert">{error}</p><p>Please contact your researcher for a new link.</p><a href="?study=1">Researcher sign-in</a></main>;
  return <Suspense fallback={<Loading />}>
    {intake ? <Intake /> : !personal && !fixed ? <Dashboard /> : Page ? <Page /> : <Loading />}
  </Suspense>;
}
function Loading() { return <main className="research-access" role="status"><LoaderCircle className="research-spinner" size={26} /><p>Opening your study...</p></main>; }
