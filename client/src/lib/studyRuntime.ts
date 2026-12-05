import { readStudyConfig } from './studyConfig';

const search = typeof window === 'undefined' ? '' : window.location.search;
const params = new URLSearchParams(search);
export const studyMode = params.get('study') === '1' || params.get('personalStudy') === '1';
export const studyWorkspace = params.get('studyWorkspace') === '1';
export const studyTrial = params.get('trial') === '2' ? 2 : 1;
export const workspaceAssignment = studyWorkspace ? readStudyConfig(search) : null;
const id = params.get('session') ?? '';
export const studyStorageKey = studyWorkspace
  ? `ecocare:workspace:${/^[a-zA-Z0-9-]{1,64}$/.test(id) ? id : 'preview'}`
  : 'ecocare:study-shell';
