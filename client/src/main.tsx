import React from 'react';
import ReactDOM from 'react-dom/client';
import { lazy, Suspense } from 'react';
import './index.css';
import { ResearchGateway } from './components/Research/ResearchGateway';

const App = lazy(() => import('./App'));
const params = new URLSearchParams(window.location.search);
const research = ['study', 'intake', 'personalStudy', 'personalSession'].some(key => params.has(key));

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {research ? <ResearchGateway /> : <Suspense fallback={<p role="status">Opening EcoCare...</p>}><App /></Suspense>}
  </React.StrictMode>,
);
