import { useState, type ReactNode } from 'react';
import { ArrowRight, Building2, ChevronDown, ChevronsDownUp, ChevronsUpDown, CircleAlert, Database, FileText, GitBranch, Globe, Heart, House, MessagesSquare, RefreshCw, Stethoscope, Users, type LucideIcon } from 'lucide-react';
import { LAYER_LABEL, CATEGORY_LABEL, FLOW_LABEL, type LCE, type Patient } from '../../types/ecology';
import { textCase, TEXT_LAYER_LABELS } from './textCaseModel';
import './textCase.css';
import { personalStudy } from '../../lib/personalStudyRuntime';
import { eventPatient } from '../../lib/eventPatient';

const LAYER_ICONS = { individual: Heart, microsystem: House, mesosystem: Stethoscope, exosystem: Building2, macrosystem: Globe };
const FLOW_ICONS = { data: Database, guidance: FileText, feedback: RefreshCw, communication: MessagesSquare };

export function TextCaseView({ patient, scenario, tr }: { patient: Patient; scenario: LCE; tr: (text: string) => string }) {
  patient = eventPatient(patient, scenario);
  const personal = Boolean(personalStudy());
  const { groups, flowGroups, conflicts } = textCase(patient, scenario);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const categoryIds = [...groups.map(group => group.layer), ...flowGroups.map(group => group.kind), ...conflicts.map(conflict => conflict.id), ...(scenario.easyStory ? ['event'] : [])];
  const allExpanded = categoryIds.every(id => expanded[id]);
  const toggle = (id: string, open: boolean) => setExpanded(current => current[id] === open ? current : { ...current, [id]: open });
  const count = (n: number, singular: string, plural: string) => `${n} ${tr(n === 1 ? singular : plural)}`;
  const name = (id: string) => {
    const entity = patient.entities.find(entity => entity.id === id);
    return tr(entity?.easyLabel ?? entity?.label ?? id);
  };
  return <article className="study-text-case" aria-label={tr(personal ? 'Your situation and care information' : 'Jordan’s situation and care information')}>
    <section className="text-case-intro" aria-labelledby="text-case-person">
      <span className="text-case-kicker"><Users size={18} aria-hidden />{tr('The person')}</span>
      <h2 id="text-case-person">{tr(personal ? 'Your care information' : 'Meet Jordan')}</h2><p>{tr(patient.background)}</p>
      <p className="study-muted">{tr('Condition:')} {tr(patient.condition)}</p>
    </section>
    <section className="text-case-event" aria-labelledby="text-case-event">
      <span className="text-case-kicker"><CircleAlert size={18} aria-hidden />{tr('What has changed')}</span>
      <h2 id="text-case-event">{tr(scenario.easyName ?? scenario.name)}</h2>
      <p>{tr(scenario.easyStory ?? scenario.description)}</p>
      {scenario.easyStory && <details className="text-case-event-detail" open={Boolean(expanded.event)} onToggle={event => toggle('event', event.currentTarget.open)}>
        <summary>{tr('Situation details')}<ChevronDown size={16} aria-hidden /></summary><p className="text-case-detail">{tr(scenario.description)}</p>
      </details>}
    </section>
    <nav className="text-case-index" aria-label={tr('Case sections')}>
      <a href="#text-case-factors"><Users size={16} aria-hidden />{tr('People and care factors')}</a>
      <a href="#text-case-connections"><GitBranch size={16} aria-hidden />{tr('Connections')}</a>
      <a href="#text-case-challenges"><CircleAlert size={16} aria-hidden />{tr('Care challenges')}</a>
      <a href="#study-decision"><FileText size={16} aria-hidden />{tr('Your decision')}</a>
    </nav>
    <div className="text-case-controls"><button type="button" onClick={() => setExpanded(Object.fromEntries(categoryIds.map(id => [id, !allExpanded])))}>
      {allExpanded ? <ChevronsDownUp size={16} aria-hidden /> : <ChevronsUpDown size={16} aria-hidden />}{tr(allExpanded ? 'Collapse all' : 'Expand all')}
    </button></div>
    <section id="text-case-factors" className="text-case-section">
      <h2>{tr('People and care factors')}</h2>
      <p className="study-muted">{tr(personal ? 'These details come from your report and the researcher-approved map. Changes are described beside the relevant factors.' : 'These details describe Jordan’s usual care. Changes caused by this situation are shown beside the affected factors.')}</p>
      <div className="text-case-categories">{groups.filter(group => group.entities.length).map(group => <CaseCategory key={group.layer} title={tr(personal && group.layer === 'individual' ? 'You and daily care' : TEXT_LAYER_LABELS[group.layer])} subtitle={tr(LAYER_LABEL[group.layer])}
        icon={LAYER_ICONS[group.layer]} count={count(group.entities.length, 'item', 'items')}
        status={group.entities.some(entity => scenario.disruptsEntityIds.includes(entity.id)) ? count(group.entities.filter(entity => scenario.disruptsEntityIds.includes(entity.id)).length, 'affected', 'affected') : undefined}
        open={Boolean(expanded[group.layer])} onToggle={open => toggle(group.layer, open)}>
        <dl>{group.entities.map(entity => <div key={entity.id} className="text-case-factor" data-case-entity={entity.id}>
          <dt><strong>{tr(entity.easyLabel ?? entity.label)}</strong>{entity.easyLabel !== entity.label && <span>{tr(entity.label)}</span>}<small>{tr(CATEGORY_LABEL[entity.category])}</small></dt>
          <dd><p>{tr(entity.description)}</p>{entity.easyDescription && <p className="text-case-plain">{tr(entity.easyDescription)}</p>}
            {scenario.disruptsEntityIds.includes(entity.id) && <div className="text-case-impact"><CircleAlert size={15} aria-hidden /><div><strong>{tr('Affected by this event')}</strong><p>{tr(scenario.impactNotes?.[entity.id]?.standard ?? 'This factor is affected by the situation.')}</p></div></div>}
          </dd>
        </div>)}</dl>
      </CaseCategory>)}</div>
    </section>
    <section id="text-case-connections" className="text-case-section">
      <h2>{tr('How the people and factors connect')}</h2>
      <p className="study-muted">{tr('Each connection shows what is shared or depends on something else. Interrupted connections are marked below.')}</p>
      <div className="text-case-categories">{flowGroups.map(group => <CaseCategory key={group.kind} title={tr(FLOW_LABEL[group.kind])} icon={FLOW_ICONS[group.kind]}
        count={count(group.flows.length, 'connection', 'connections')}
        status={group.flows.some(flow => flow.affected) ? count(group.flows.filter(flow => flow.affected).length, 'interrupted', 'interrupted') : undefined}
        open={Boolean(expanded[group.kind])} onToggle={open => toggle(group.kind, open)}>
      <ol className="text-case-flows">{group.flows.map(flow => <li key={flow.id} data-case-flow={flow.id}>
        <div className="text-case-flow-heading"><h3>{name(flow.source)} <ArrowRight size={15} aria-label={tr('to')} /> {name(flow.target)}</h3>{flow.affected && <span className="text-case-status">{tr('Interrupted by this event')}</span>}</div>
        <p>{tr(flow.description)}</p><p className="text-case-flow-meta"><strong>{tr(flow.content)}</strong><span>{tr(FLOW_LABEL[flow.kind])} · {tr(flow.label)}</span></p>
      </li>)}</ol>
      </CaseCategory>)}</div>
    </section>
    <section id="text-case-challenges" className="text-case-section">
      <h2>{tr('Care challenges')}</h2>
      <div className="text-case-categories">{conflicts.map(conflict => <CaseCategory key={conflict.id} title={tr(conflict.title)} icon={CircleAlert}
        open={Boolean(expanded[conflict.id])} onToggle={open => toggle(conflict.id, open)}>
        <div className="text-case-conflict" data-case-conflict={conflict.id}><p>{tr(conflict.description)}</p>
        <p className="study-muted">{tr('Involves:')} {conflict.entityIds.map(name).join('; ')}</p>
        {conflict.flowIds.length > 0 && <p className="study-muted">{tr('Related connections:')} {conflict.flowIds.map(id => {
          const flow = patient.flows.find(item => item.id === id);
          return flow ? `${name(flow.source)} → ${name(flow.target)}` : id;
        }).join('; ')}</p>}
        </div>
      </CaseCategory>)}</div>
    </section>
  </article>;
}

function CaseCategory({ title, subtitle, icon: Icon, count, status, open, onToggle, children }: {
  title: string; subtitle?: string; icon: LucideIcon; count?: string; status?: string;
  open: boolean; onToggle: (open: boolean) => void; children: ReactNode;
}) {
  return <details className="text-case-category" open={open} onToggle={event => onToggle(event.currentTarget.open)}>
    <summary>
      <span className="text-case-category-icon"><Icon size={20} aria-hidden /></span>
      <span className="text-case-category-title"><h3>{title}</h3>{subtitle && <span>{subtitle}</span>}</span>
      <span className="text-case-category-meta">{count && <span>{count}</span>}{status && <span className="text-case-status">{status}</span>}</span>
      <ChevronDown className="text-case-chevron" size={19} aria-hidden />
    </summary>
    <div className="text-case-category-body">{children}</div>
  </details>;
}
