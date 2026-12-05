import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronDown, HeartHandshake, LockKeyhole, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { CareEvent, CareFactor, PersonalIntake as Intake, ResearchEntry } from '../../../../server/src/research/model';
import { researchApi } from './researchApi';
import { addConnection, addFactor, careCategories, IntakeDraftQueue, removeConnection, removeFactor, renameFactor, setBeforeAbsence, setImpactAvailability, submissionProblems, type DraftSnapshot } from './careTags';
import { availabilityOptions, changeOptions, copy, decisionPrompt, directionOptions, stages, statusOptions, type Translate } from './intakeCopy';
import './personalIntake.css';

type Update = (change: (draft: Intake) => Intake) => void;
const newId = () => crypto.randomUUID();

function TextField({ label, value, onChange, multiline = false, limit = 1000 }: { label: string; value: string; onChange: (value: string) => void; multiline?: boolean; limit?: number }) {
  return <label className="pi-field"><span>{label}</span>{multiline
    ? <textarea aria-label={label} value={value} maxLength={limit} rows={3} onChange={e => onChange(e.target.value)} />
    : <input aria-label={label} value={value} maxLength={limit} autoComplete="off" onChange={e => onChange(e.target.value)} />}</label>;
}
function SelectField<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (value: T) => void }) {
  return <label className="pi-field"><span>{label}</span><select aria-label={label} value={value} onChange={e => onChange(e.target.value as T)}>{options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>;
}
function Choice({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: ReactNode }) {
  return <label className={`pi-choice${checked ? ' pi-selected' : ''}`}><input type="checkbox" checked={checked} onChange={onChange} /><span>{children}</span></label>;
}
function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return <button className="pi-icon" type="button" title={label} aria-label={label} onClick={onClick}>{children}</button>;
}

function Welcome({ draft, update, t }: { draft: Intake; update: Update; t: Translate }) {
  const relationshipOptions: [string, string][] = [['Partner', '伴侣'], ['Family member', '家人'], ['Friend', '朋友']];
  const knownRelationship = relationshipOptions.find(options => options.includes(draft.relationship));
  const [customRelationship, setCustomRelationship] = useState(Boolean(draft.relationship && !knownRelationship));
  return <>
    <p className="pi-lead">{t('Before we meet, tell us about the people and things involved in diabetes care, and two changes that affected that care. Short answers are fine.', '见面之前，请介绍参与糖尿病照护的人和事，以及影响照护的两个变化。简短回答即可。')}</p>
    <fieldset className="pi-group"><legend>{t('Whose care are you describing?', '你在描述谁的照护情况？')}</legend><div className="pi-options">
      {(['patient', 'caregiver'] as const).map(role => <label className={`pi-choice${draft.role === role ? ' pi-selected' : ''}`} key={role}><input name="care-role" type="radio" checked={draft.role === role} onChange={() => update(d => ({ ...d, role, relationship: role === 'patient' ? '' : d.relationship }))} /><span>{role === 'patient' ? t('My own care', '我自己的照护') : t('Care for someone I support', '我所照护的人的情况')}</span></label>)}
    </div></fieldset>
    {draft.role === 'caregiver' && <div className="pi-stack">
      <SelectField label={t('Your relationship to the person you support', '你与被照护者的关系')} value={customRelationship ? 'other' : knownRelationship?.[0] ?? ''} options={[[ '', t('Choose a relationship', '请选择关系')], ...relationshipOptions.map(([en, zh]) => [en, t(en, zh)] as [string, string]), ['other', t('Another relationship', '其他关系')]]} onChange={value => { setCustomRelationship(value === 'other'); const chosen = relationshipOptions.find(([en]) => en === value); update(d => ({ ...d, relationship: chosen ? t(...chosen) : '' })); }} />
      {customRelationship && <TextField label={t('Relationship, not a name', '请填写关系，不要填写姓名')} value={draft.relationship} limit={120} onChange={relationship => update(d => ({ ...d, relationship }))} />}
      <p className="pi-muted">{t('A relationship is needed before you submit. Please do not enter the person’s name.', '提交前需填写关系，请不要输入被照护者的姓名。')}</p>
    </div>}
    <details className="pi-details"><summary>{t('What do we mean by care?', '这里的“照护”指什么？')}</summary><p>{draft.role === 'patient'
      ? t('Your care ecology means the people, routines, tools, information, and everyday circumstances that shape your diabetes care, at home, at work, and through health services.', '你的照护生态是指影响你的糖尿病照护的人、日常习惯、工具、信息和生活环境，包括家庭、工作和医疗服务中的照护。')
      : t('Care ecology means the people, routines, tools, information, and everyday circumstances that shape diabetes care for the person you support. You do not need to have diabetes yourself.', '照护生态是指影响被照护者糖尿病照护的人、日常习惯、工具、信息和生活环境。作为照护者，你本人不一定患有糖尿病。')}</p></details>
    <section className="pi-permission" aria-labelledby="pi-permission"><h2 id="pi-permission"><LockKeyhole size={20} aria-hidden />{t('Your information and choices', '你的信息与选择')}</h2>
      <p>{t('With your permission, your answers are stored for the study and can be read by the research team. You can pause and return using your invitation link after your answers are saved.', '获得你的许可后，回答将保存用于研究，研究团队可以阅读。回答保存后，你可以暂停，并通过邀请链接返回。')}</p>
      <p>{t('The researcher reviews your answers before any AI preparation. If you allow it below, relevant answers may later be sent to an AI service to help prepare a care map, and you may use AI during the interactive study. Your study messages may also be sent to that service. This questionnaire does not ask AI for advice. If you decline, both uses of AI stay disabled.', '研究人员会在任何 AI 准备工作之前审核你的回答。如果你在下方允许，相关回答随后可发送给 AI 服务，帮助准备照护图；你也可以在交互研究中使用 AI。研究中的对话内容也可能发送给该服务。本问卷不会向 AI 寻求建议。如果你不允许，这两种 AI 使用都会保持关闭。')}</p>
      <p>{t('Share only what you feel comfortable discussing. Use relationships, not names. Leave out addresses, birth dates, employer names, identification numbers, medical records, and medicine doses. Describe one person’s care.', '只分享你愿意讨论的内容。请用关系称呼，不要填写姓名、地址、出生日期、雇主名称、证件号码、病历或药物剂量。每份问卷只描述一位被照护者。')}</p>
      <Choice checked={draft.consentToStore} onChange={() => update(d => ({ ...d, consentToStore: !d.consentToStore }))}>{t('I allow my answers to be stored for this study and read by the research team.', '我允许保存我的回答用于本研究，并由研究团队阅读。')}</Choice>
      <Choice checked={draft.consentToAI} onChange={() => update(d => ({ ...d, consentToAI: !d.consentToAI }))}>{t('I also allow AI-assisted map preparation after researcher review, and AI use during the interactive study. (Optional)', '我也允许研究人员审核后使用 AI 协助准备照护图，以及在交互研究中使用 AI。（可选）')}</Choice>
      <p className="pi-muted">{t('These choices do not replace the study consent process. For questions about storage, retention, corrections, or withdrawal, contact the researcher who sent your invitation before continuing.', '这些选择不能替代研究知情同意程序。如对保存、保留期限、更正或退出有疑问，请在继续前联系发送邀请的研究人员。')}</p>
    </section>
  </>;
}

function FactorEditor({ factor, draft, update, t }: { factor: CareFactor; draft: Intake; update: Update; t: Translate }) {
  const [label, setLabel] = useState(factor.label);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  return <div className="pi-item">
    <div className="pi-item-heading"><strong>{factor.label}</strong><div className="pi-actions">
      <IconButton label={t('Rename', '重命名') + ': ' + factor.label} onClick={() => { setLabel(factor.label); setEditing(!editing); setError(''); }}><Pencil size={18} aria-hidden /></IconButton>
      <IconButton label={t('Remove', '移除') + ': ' + factor.label} onClick={() => {
        const linked = draft.connections.some(c => c.source === factor.id || c.target === factor.id) || draft.events.some(e => e.absentBeforeIds.includes(factor.id) || e.impacts.some(i => i.factorId === factor.id));
        if (!linked || window.confirm(t('Remove this item and its connections and markings in both changes? Your written notes will stay.', '移除此项目及其在两个变化中的联系和标记？你写的文字备注会保留。'))) update(d => removeFactor(d, factor.id));
      }}><Trash2 size={18} aria-hidden /></IconButton>
    </div></div>
    {editing && <div className="pi-stack"><TextField label={t('Item name', '项目名称')} value={label} onChange={setLabel} limit={120} /><button type="button" onClick={() => {
      const next = renameFactor(draft, factor.id, label);
      if (next === draft) { setError(t('Use a short, distinct name that is not already in your list.', '请填写简短且不与现有项目重复的名称。')); return; }
      update(() => next); setEditing(false); setError('');
    }}><Check size={18} aria-hidden />{t('Confirm name', '确认名称')}</button>{error && <p role="alert" className="pi-error-text">{error}</p>}</div>}
    <TextField label={factor.category === 'people' ? t('What does this person help with? (Optional)', '这个人提供什么帮助？（选填）') : t('How does this fit into care? (Optional)', '这与照护有什么关系？（选填）')} value={factor.description} limit={600} onChange={description => update(d => ({ ...d, factors: d.factors.map(f => f.id === factor.id ? { ...f, description } : f) }))} />
  </div>;
}

function Factors({ draft, update, category, setCategory, t, onDone }: { draft: Intake; update: Update; category: number; setCategory: (value: number) => void; t: Translate; onDone: () => void }) {
  const [more, setMore] = useState(false);
  const [custom, setCustom] = useState('');
  const [error, setError] = useState('');
  const group = careCategories[category];
  useEffect(() => { setMore(false); setError(''); }, [category]);
  const chosen = draft.factors.filter(f => f.category === group.id);
  return <>
    <p className="pi-lead">{draft.role === 'patient' ? t('Which people and things are part of your diabetes care?', '哪些人和事与你的糖尿病照护有关？') : t('Which people and things are part of diabetes care for the person you support?', '哪些人和事与被照护者的糖尿病照护有关？')}{' '}{t('Choose what fits. You do not need to include everything.', '选择适合的项目，不必全部列出。')}</p>
    <SelectField label={t('Care category', '照护类别')} value={String(category)} options={careCategories.map((item, index) => [String(index), `${index + 1}. ${t(item.en, item.zh)}`])} onChange={value => setCategory(Number(value))} />
    <fieldset className="pi-group"><legend>{t(group.en, group.zh)} <span className="pi-muted">({chosen.length} {t('selected', '项已选')})</span></legend>
      <div className="pi-tags">{group.tags.filter((tag, index) => more || index < 5 || draft.factors.some(f => f.id === `tag-${tag[0]}`)).map(([id, en, zh]) => {
        const selected = draft.factors.find(f => f.id === `tag-${id}`);
        return <Choice key={id} checked={Boolean(selected)} onChange={() => {
          if (selected) {
            const linked = draft.connections.some(c => c.source === selected.id || c.target === selected.id) || draft.events.some(e => e.absentBeforeIds.includes(selected.id) || e.impacts.some(i => i.factorId === selected.id));
            if (linked && !window.confirm(t('Remove this item and its connections and markings in both changes? Your written notes will stay.', '移除此项目及其在两个变化中的联系和标记？你写的文字备注会保留。'))) return;
            update(d => removeFactor(d, selected.id));
          } else {
            const next = addFactor(draft, { id: `tag-${id}`, label: t(en, zh), category: group.id, description: '' });
            if (next === draft) setError(draft.factors.length >= 48 ? t('You have reached 48 items. You can describe anything else at the interview.', '已达到 48 个项目。其他内容可以在访谈中说明。') : t('That item is already in your list.', '此项目已在列表中。'));
            else update(() => next);
          }
        }}>{selected?.label ?? t(en, zh)}</Choice>;
      })}</div>
      {group.tags.length > 5 && <button className="pi-quiet" type="button" aria-expanded={more} onClick={() => setMore(!more)}><ChevronDown size={18} aria-hidden />{more ? t('Fewer choices', '收起选项') : t('More choices', '更多选项')}</button>}
    </fieldset>
    <div className="pi-add-row"><TextField label={t('Add your own', '添加自己的项目')} value={custom} limit={120} onChange={value => { setCustom(value); setError(''); }} /><button type="button" disabled={!custom.trim()} onClick={() => {
      const next = addFactor(draft, { id: newId(), label: custom, category: group.id, description: '' });
      if (next === draft) { setError(draft.factors.length >= 48 ? t('You have reached 48 items. You can describe anything else at the interview.', '已达到 48 个项目。其他内容可以在访谈中说明。') : t('That item is already in your list.', '此项目已在列表中。')); return; }
      update(() => next); setCustom('');
    }}><Plus size={18} aria-hidden />{t('Add', '添加')}</button></div>
    {error && <p role="alert" className="pi-error-text">{error}</p>}
    {!chosen.length && <button type="button" className="pi-quiet" onClick={() => category === careCategories.length - 1 ? onDone() : setCategory(category + 1)}>{t('Nothing to add', '没有要添加的')}<ArrowRight size={18} aria-hidden /></button>}
    {chosen.length > 0 && <section className="pi-stack" aria-label={t('Selected items', '已选项目')}>{chosen.map(factor => <FactorEditor key={factor.id} factor={factor} draft={draft} update={update} t={t} />)}</section>}
    <details className="pi-details"><summary>{t('All selected items', '全部已选项目')} ({draft.factors.length})</summary>{careCategories.map(item => {
      const factors = draft.factors.filter(f => f.category === item.id);
      return factors.length ? <div key={item.id}><h3>{t(item.en, item.zh)}</h3><ul>{factors.map(f => <li key={f.id}>{f.label}</li>)}</ul><button type="button" className="pi-quiet" onClick={() => setCategory(careCategories.indexOf(item))}><Pencil size={16} aria-hidden />{t('Edit this category', '编辑此类别')}</button></div> : null;
    })}</details>
  </>;
}

function Connections({ draft, update, t }: { draft: Intake; update: Update; t: Translate }) {
  const [source, setSource] = useState('');
  const [target, setTarget] = useState('');
  const [kind, setKind] = useState('help');
  const [error, setError] = useState('');
  const relations: [string, string][] = [['help', t('helps with', '帮助')], ['supplies', t('provides supplies for', '为以下项目提供用品')], ['information', t('shares information with', '向以下对象分享信息')], ['obstacle', t('makes care harder for', '使以下项目的照护更困难')]];
  const options: [string, string][] = [['', t('Choose an item', '请选择项目')], ...draft.factors.map(f => [f.id, f.label] as [string, string])];
  const label = (id: string) => draft.factors.find(f => f.id === id)?.label ?? t('Not specified', '未说明');
  return <>
    <p className="pi-lead">{t('How do these people and things work together? Tell us about the connections that matter most. Only add connections you want to describe.', '这些人和事如何相互联系？请介绍最重要的联系，只添加你想描述的内容。')}</p>
    <Choice checked={draft.connectionDiscussion} onChange={() => update(d => ({ ...d, connectionDiscussion: !d.connectionDiscussion }))}>{t('I will explain connections at the interview.', '我会在访谈时解释这些联系。')}</Choice>
    {draft.factors.length < 2 ? <p>{t('You can return to Your care to add people or things, or continue and discuss connections at the interview.', '你可以返回“照护情况”添加人或事，也可以继续并在访谈时讨论联系。')}</p> : <fieldset className="pi-group"><legend>{t('Add a connection', '添加联系')}</legend>
      <div className="pi-builder"><SelectField label={t('From', '从')} value={source} options={options} onChange={setSource} /><SelectField label={t('Connection', '联系')} value={kind} options={relations} onChange={setKind} /><SelectField label={t('To', '到')} value={target} options={options.filter(([id]) => !id || id !== source)} onChange={setTarget} /></div>
      {source && target && source !== target && <p className="pi-sentence">{label(source)} {relations.find(([id]) => id === kind)?.[1]} {label(target)}</p>}
      <button type="button" disabled={!source || !target || source === target} onClick={() => {
        const next = addConnection(draft, { id: newId(), source, target, description: relations.find(([id]) => id === kind)![1] });
        if (next === draft) { setError(draft.connections.length >= 80 ? t('You have reached 80 connections. You can describe anything else at the interview.', '已达到 80 个联系。其他内容可以在访谈中说明。') : t('This connection is already in your list.', '此联系已在列表中。')); return; }
        update(() => next); setSource(''); setTarget(''); setError('');
      }}><Plus size={18} aria-hidden />{t('Confirm connection', '确认联系')}</button>
      {error && <p role="alert" className="pi-error-text">{error}</p>}
    </fieldset>}
    <div className="pi-stack">{draft.connections.map(connection => <div className="pi-item" key={connection.id}><div className="pi-item-heading"><strong>{label(connection.source)} <ArrowRight size={16} aria-hidden /> {label(connection.target)}</strong><IconButton label={t('Remove connection', '移除联系') + ': ' + label(connection.source) + ', ' + label(connection.target)} onClick={() => {
      if (!draft.events.some(event => event.connectionChanges.some(c => c.connectionId === connection.id)) || window.confirm(t('Remove this connection and its markings in both changes?', '移除此联系及其在两个变化中的标记？'))) update(d => removeConnection(d, connection.id));
    }}><Trash2 size={18} aria-hidden /></IconButton></div><TextField label={t('How are they connected?', '它们之间是什么联系？')} value={connection.description} limit={600} onChange={description => update(d => ({ ...d, connections: d.connections.map(c => c.id === connection.id ? { ...c, description } : c) }))} />{!connection.description.trim() && <p className="pi-error-text">{t('Describe this connection, or remove it if you are not sure.', '请描述此联系；如果不确定，可以移除。')}</p>}</div>)}</div>
  </>;
}

function EventQuestions({ draft, index, part, update, t, goFactors }: { draft: Intake; index: 0 | 1; part: number; update: Update; t: Translate; goFactors: () => void }) {
  const event = draft.events[index];
  const change = (patch: Partial<CareEvent>) => update(d => ({ ...d, events: d.events.map((e, i) => i === index ? { ...e, ...patch } : e) as Intake['events'] }));
  const upcoming = event.status === 'upcoming';
  const label = (id: string) => draft.factors.find(f => f.id === id)?.label ?? t('Not specified', '未说明');
  return <>
    {index === 1 && <p>{t('Tell us about a different change. It can have a different starting point from the first.', '请描述另一个不同的变化。它发生前的照护情况可以与第一个不同。')}</p>}
    <Choice checked={event.discussAtInterview} onChange={() => change({ discussAtInterview: !event.discussAtInterview })}>{index === 1 ? t('Discuss another change at the interview instead.', '改为在访谈时讨论另一个变化。') : t('I would rather discuss this change at the interview.', '我更愿意在访谈时讨论这个变化。')}</Choice>
    {event.discussAtInterview ? <p>{t('That is fine. The researcher will follow up at the interview. Any answers you already entered are kept in your draft.', '没关系，研究人员会在访谈时跟进。你已输入的回答会保留在草稿中。')}</p> : part === 0 ? <>
      <p className="pi-lead">{t('A life-changing event is a change that affects how care happens or how support is available. It can make care easier, harder, or both. It does not have to be dramatic.', '生活变化会影响照护方式或支持的获取，可能让照护更容易、更困难，或两者都有。它不一定是重大事件。')}</p>
      <details className="pi-details"><summary>{t('A few examples', '一些例子')}</summary><ul><li>{t('Moving home or changing work hours', '搬家或工作时间改变')}</li><li>{t('Changes in costs, insurance, or supplies', '费用、保险或用品的变化')}</li><li>{t('A new care team or a change in practical support', '新的照护团队或实际支持的变化')}</li><li>{t('A health change or different family responsibilities', '健康变化或家庭责任改变')}</li></ul><p>{t('These are examples, not a checklist. Your change may be different. Share only what you feel comfortable discussing.', '这些只是例子，不是必选项目。你的变化可能不同。只分享你愿意讨论的内容。')}</p></details>
      <TextField label={t('A short name for this change', '这个变化的简短名称')} value={event.title} limit={160} onChange={title => change({ title })} />
      <TextField label={t('What changed, or what do you expect to change?', '发生了什么变化，或你预计会有什么变化？')} value={event.description} onChange={description => change({ description })} multiline />
      <TextField label={t('When did this happen, or when do you expect it? A broad time period is fine.', '何时发生，或预计何时发生？大致时间即可。')} value={event.timing} limit={120} onChange={timing => change({ timing })} />
      <SelectField label={t('What is its status?', '目前是什么状态？')} value={event.status} options={statusOptions(t)} onChange={status => change({ status })} />
      <TextField label={decisionPrompt(event, t)} value={event.decision} onChange={decision => change({ decision })} multiline />
      <section className="pi-section"><h2>{upcoming ? t('Care now, before this change', '变化前的当前照护情况') : t('Care just before this change', '变化发生前的照护情况')}</h2>
        <p>{t('Was anything different from the people and things you listed? Leave anything you do not know blank.', '与你列出的人和事相比，当时有什么不同？不清楚的可以留空。')}</p>
        <TextField label={t('What was different? (Optional)', '有什么不同？（选填）')} value={event.beforeNotes} onChange={beforeNotes => change({ beforeNotes })} multiline />
        {draft.factors.length > 0 && <fieldset className="pi-group"><legend>{upcoming ? t('Which items are not part of care now? (Optional)', '哪些项目目前不在照护中？（选填）') : t('Which items were not part of care before this change? (Optional)', '哪些项目在变化前不在照护中？（选填）')}</legend><div className="pi-tags">{draft.factors.map(f => <Choice key={f.id} checked={event.absentBeforeIds.includes(f.id)} onChange={() => update(d => setBeforeAbsence(d, index, f.id, !event.absentBeforeIds.includes(f.id)))}>{f.label}</Choice>)}</div><p className="pi-muted">{t('If a starting-point answer conflicts with an availability or stopped-connection answer, that answer returns to “Not sure” for you to check.', '如果变化前的情况与可获得情况或已停止的联系矛盾，相关回答会恢复为“不确定”，供你检查。')}</p></fieldset>}
        <button type="button" className="pi-quiet" onClick={goFactors}><Plus size={18} aria-hidden />{t('Add a person or thing', '添加人或事')}</button>
      </section>
    </> : <>
      <p className="pi-lead">{upcoming ? t('Which parts of care do you think might change?', '你认为哪些照护部分可能会改变？') : t('Which parts of care changed because of this event?', '这个变化影响了哪些照护部分？')}</p>
      <p className="pi-muted">{upcoming ? t('These answers describe what you expect, not what has already happened.', '这些回答描述你的预期，而非已经发生的情况。') : t('Choose only what was affected. Unselected items are not treated as unchanged.', '只选择受影响的项目。未选择不表示没有变化。')}</p>
      {careCategories.map(category => {
        const factors = draft.factors.filter(f => f.category === category.id);
        return factors.length ? <fieldset key={category.id} className="pi-group"><legend>{t(category.en, category.zh)}</legend><div className="pi-tags">{factors.map(f => <Choice key={f.id} checked={event.impacts.some(i => i.factorId === f.id)} onChange={() => change({ impacts: event.impacts.some(i => i.factorId === f.id) ? event.impacts.filter(i => i.factorId !== f.id) : [...event.impacts, { factorId: f.id, direction: 'unsure', availability: 'unsure', note: '' }] })}>{f.label}</Choice>)}</div></fieldset> : null;
      })}
      <button type="button" className="pi-quiet" onClick={goFactors}><Plus size={18} aria-hidden />{t('Add a new person or resource', '添加新的人或资源')}</button>
      <div className="pi-stack">{event.impacts.map(impact => {
        const patch = (next: Partial<typeof impact>) => change({ impacts: event.impacts.map(i => i.factorId === impact.factorId ? { ...i, ...next } : i) });
        return <div className="pi-item" key={impact.factorId}><h3>{label(impact.factorId)}</h3><div className="pi-two-col">
          <SelectField label={upcoming ? t('Could this make care…', '这可能会使照护……') : t('Did this make care…', '这使照护……')} value={impact.direction} options={directionOptions(t)} onChange={direction => patch({ direction })} />
          <SelectField label={upcoming ? t('Expected availability', '预计可获得情况') : t('Availability after the change', '变化后的可获得情况')} value={impact.availability} options={availabilityOptions(t)} onChange={availability => update(d => setImpactAvailability(d, index, impact.factorId, availability))} />
        </div>{impact.availability === 'new' && <p className="pi-muted">{t('Also marked as not part of care before this change. Any stopped connections involving this item return to “Not sure.”', '此项目也标记为变化前不在照护中。涉及此项目的“已停止”联系会恢复为“不确定”。')}</p>}{impact.availability === 'unavailable' && <p className="pi-muted">{t('Also marked as part of care before this change.', '此项目也标记为变化前已在照护中。')}</p>}<TextField label={t('What changed? (Optional)', '有什么变化？（选填）')} value={impact.note} limit={600} onChange={note => patch({ note })} /></div>;
      })}</div>
      {draft.connections.length > 0 && <section className="pi-section"><h2>{upcoming ? t('Could any connections change?', '哪些联系可能会改变？') : t('Did any connections change?', '哪些联系发生了变化？')}</h2>
        {draft.connections.map(connection => {
          const effect = event.connectionChanges.find(c => c.connectionId === connection.id);
          const existedBefore = !event.absentBeforeIds.includes(connection.source) && !event.absentBeforeIds.includes(connection.target);
          return <div className="pi-item" key={connection.id}><h3>{label(connection.source)} {connection.description} {label(connection.target)}</h3><SelectField label={t('Connection after this change', '变化后的联系')} value={effect?.change ?? ''} options={[[ '', t('Not described', '未描述')], ...changeOptions(t).filter(([value]) => existedBefore || value !== 'stopped')]} onChange={value => change({ connectionChanges: value ? [...event.connectionChanges.filter(c => c.connectionId !== connection.id), { connectionId: connection.id, change: value as 'changed' | 'stopped' | 'unsure', note: effect?.note ?? '' }] : event.connectionChanges.filter(c => c.connectionId !== connection.id) })} />
          {!existedBefore && <p className="pi-muted">{t('“Stopped” only applies when both items were part of care before the change.', '只有两个项目在变化前都属于照护时，才能选择“已停止”。')}</p>}
          {effect && <TextField label={t('A note about this connection (optional)', '关于此联系的备注（选填）')} value={effect.note} limit={600} onChange={note => change({ connectionChanges: event.connectionChanges.map(c => c.connectionId === connection.id ? { ...c, note } : c) })} />}</div>;
        })}<p className="pi-muted">{t('If a connection stayed the same, you can describe that in the starting-point notes. An unanswered connection stays unknown.', '如果某个联系保持不变，可以在变化前的情况备注中说明。未回答的联系会保留为未知。')}</p>
      </section>}
    </>}
  </>;
}

function Review({ draft, t, edit }: { draft: Intake; t: Translate; edit?: (step: number) => void }) {
  const missing = t('Not described', '未描述');
  const label = (id: string) => draft.factors.find(f => f.id === id)?.label ?? missing;
  const connectionLabel = (id: string) => { const c = draft.connections.find(item => item.id === id); return c ? `${label(c.source)} ${c.description} ${label(c.target)}` : missing; };
  function heading(title: string, step: number) { return <div className="pi-item-heading"><h2>{title}</h2>{edit && <button type="button" className="pi-quiet" onClick={() => edit(step)}><Pencil size={16} aria-hidden />{t('Edit', '编辑')}<span className="pi-sr"> {title}</span></button>}</div>; }
  return <div className="pi-review">
    <section>{heading(t('Your choices', '你的选择'), 0)}<p>{draft.role === 'patient' ? t('My own care', '我自己的照护') : t('Care for someone I support', '我所照护的人的情况')}{draft.role === 'caregiver' && draft.relationship ? ` · ${draft.relationship}` : ''}</p><p>{t('Storage permission', '保存许可')}: {draft.consentToStore ? t('Yes', '是') : t('No', '否')}<br />{t('AI map preparation after review and AI during the interactive study', '审核后的 AI 照护图准备与交互研究中的 AI 使用')}: {draft.consentToAI ? t('Allowed', '允许') : t('Not allowed', '不允许')}</p></section>
    <section>{heading(t('People and things in care', '照护中的人和事'), 1)}{draft.factors.length ? <ul>{draft.factors.map(f => <li key={f.id}><strong>{f.label}</strong>{f.description ? `: ${f.description}` : ''}</li>)}</ul> : <p>{missing}</p>}</section>
    <section>{heading(t('Confirmed connections', '已确认的联系'), 2)}{draft.connections.length ? <ul>{draft.connections.map(c => <li key={c.id}>{connectionLabel(c.id)}</li>)}</ul> : <p>{missing}</p>}{draft.connectionDiscussion && <p className="pi-discuss">{t('Discuss connections at the interview.', '在访谈时讨论联系。')}</p>}</section>
    {draft.events.map((event, index) => <section key={event.id}>{heading(index === 0 ? t('First change', '第一个变化') : t('Second change', '第二个变化'), index + 3)}
      {event.discussAtInterview && <p className="pi-discuss">{t('Discuss this change at the interview.', '在访谈时讨论此变化。')}</p>}
      {event.title && <h3>{event.title}</h3>}<p className="pi-preserve">{event.description || missing}</p>
      <dl><dt>{t('When', '时间')}</dt><dd>{event.timing || missing}</dd><dt>{t('Status', '状态')}</dt><dd>{event.status ? statusOptions(t).find(([id]) => id === event.status)?.[1] : missing}</dd><dt>{event.status === 'settled' || event.status === 'ongoing' ? t('Decision made at the time', '当时做出的决定') : t('Decision or uncertainty', '决定或不确定之处')}</dt><dd>{event.decision || missing}</dd><dt>{event.status === 'upcoming' ? t('Care now, before the change', '变化前的当前照护') : t('Care before the change', '变化前的照护')}</dt><dd>{event.beforeNotes || missing}</dd><dt>{t('Not part of care before the change', '变化前不在照护中的项目')}</dt><dd>{event.absentBeforeIds.map(label).join(', ') || missing}</dd></dl>
      <h3>{event.status === 'upcoming' ? t('Expected effects', '预期影响') : event.status === '' || event.status === 'unsure' ? t('Effects (timing not confirmed)', '影响（时间尚未确认）') : t('Reported effects', '描述的影响')}</h3>
      {event.impacts.length ? <ul>{event.impacts.map(i => <li key={i.factorId}><strong>{label(i.factorId)}</strong>: {directionOptions(t).find(([id]) => id === i.direction)?.[1]}; {availabilityOptions(t).find(([id]) => id === i.availability)?.[1]}{i.note ? ` · ${i.note}` : ''}</li>)}</ul> : <p>{missing}</p>}
      {event.connectionChanges.length > 0 && <><h3>{t('Connection changes', '联系的变化')}</h3><ul>{event.connectionChanges.map(c => <li key={c.connectionId}>{connectionLabel(c.connectionId)}: {changeOptions(t).find(([id]) => id === c.change)?.[1]}{c.note ? ` · ${c.note}` : ''}</li>)}</ul></>}
    </section>)}
    <p className="pi-muted">{t('Anything left blank or uncertain can be followed up with the researcher. No answers have been inferred.', '留空或不确定的内容可以与研究人员进一步讨论。这里没有推断出的回答。')}</p>
  </div>;
}

export function PersonalIntake() {
  const [snapshot, setSnapshot] = useState<DraftSnapshot | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [language, setLanguage] = useState<Intake['language']>('en');
  const [step, setStep] = useState(0);
  const [category, setCategory] = useState(0);
  const [part, setPart] = useState(0);
  const [showProblems, setShowProblems] = useState(false);
  const [returnToEvent, setReturnToEvent] = useState<{ step: number; part: number } | null>(null);
  const queue = useRef<IntakeDraftQueue | null>(null);
  const opening = useRef<Promise<{ entry: ResearchEntry }> | null>(null);
  const originalHash = useRef(window.location.hash);
  const heading = useRef<HTMLHeadingElement>(null);
  const problemHeading = useRef<HTMLHeadingElement>(null);
  const t = copy(language);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    const token = new URLSearchParams(originalHash.current.slice(1)).get('token');
    // StrictMode reuses this promise so a one-use invitation is exchanged only once.
    if (!opening.current) opening.current = researchApi<{ entry: ResearchEntry }>('openIntake', token ? { token } : undefined);
    setLoadError(false);
    opening.current.then(({ entry }) => {
      if (!active) return;
      if (token && window.location.hash === originalHash.current) {
        const url = new URL(window.location.href);
        const hash = new URLSearchParams(url.hash.slice(1)); hash.delete('token'); url.hash = hash.toString();
        window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
      }
      if (!queue.current) queue.current = new IntakeDraftQueue(entry, researchApi);
      setLanguage(entry.intake.language);
      unsubscribe = queue.current.subscribe(setSnapshot);
    }).catch(() => { if (active) { opening.current = null; setLoadError(true); } });
    return () => { active = false; unsubscribe?.(); };
  }, [attempt]);

  useEffect(() => {
    if (!snapshot?.dirty || !snapshot.draft.consentToStore || snapshot.error || snapshot.locked || snapshot.submitting) return;
    const timer = window.setTimeout(() => { void queue.current?.flush(); }, 650);
    return () => window.clearTimeout(timer);
  }, [snapshot]);
  useEffect(() => {
    if (!snapshot?.dirty && !snapshot?.submitting && !snapshot?.saving) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [snapshot?.dirty, snapshot?.submitting, snapshot?.saving]);
  useEffect(() => { heading.current?.focus(); }, [step, category, part, Boolean(snapshot), snapshot?.locked]);
  useEffect(() => { if (showProblems) problemHeading.current?.focus(); }, [showProblems]);

  const update: Update = change => { const current = queue.current; if (current) current.update(change(current.snapshot().draft)); };
  const go = (next: number) => { setStep(next); setPart(0); setReturnToEvent(null); setShowProblems(false); };
  const names = stages(t);
  const busy = snapshot?.submitting ?? false;
  const locked = snapshot?.locked ?? false;
  const draft = snapshot?.draft;
  const eventSkipped = (step === 3 || step === 4) && draft?.events[step === 3 ? 0 : 1].discussAtInterview;
  const problems = draft ? submissionProblems(draft) : [];
  const problemText = (problem: typeof problems[number]) => {
    switch (problem.field) {
      case 'permission': return t('Allow storage before submitting, or contact the researcher with questions.', '提交前请允许保存；如有疑问，请联系研究人员。');
      case 'relationship': return t('Add your relationship to the person you support, without a name.', '请填写你与被照护者的关系，不要填写姓名。');
      case 'factors': return t('Choose at least one person or thing that is part of care, or add your own.', '请至少选择一个与照护有关的人或事，也可添加自己的项目。');
      case 'connection': return t('Describe each connection, or remove any you are not sure about.', '请描述每个联系，也可移除不确定的联系。');
      case 'event': return `${names[problem.step]}: ${t('add a short name, description, timing, and status, or choose to discuss it at the interview.', '请填写简短名称、描述、时间和状态，或选择在访谈时讨论。')}`;
    }
  };
  const next = () => {
    if (step === 1 && returnToEvent) { setStep(returnToEvent.step); setPart(returnToEvent.part); setReturnToEvent(null); return; }
    if (step === 1 && category < careCategories.length - 1) { setCategory(category + 1); return; }
    if ((step === 3 || step === 4) && part === 0 && !eventSkipped) { setPart(1); return; }
    go(step + 1);
  };
  const back = () => {
    if (step === 1 && category > 0 && !returnToEvent) { setCategory(category - 1); return; }
    if ((step === 3 || step === 4) && part === 1) { setPart(0); return; }
    if (step === 1 && returnToEvent) { setStep(returnToEvent.step); setPart(returnToEvent.part); setReturnToEvent(null); return; }
    go(step - 1);
  };
  const saveText = !snapshot ? '' : locked ? t('Submitted', '已提交') : snapshot.error ? t('Not saved', '未保存') : !draft?.consentToStore ? t('Not saved · permission needed', '未保存 · 需要许可') : busy ? t('Submitting…', '正在提交…') : snapshot.saving ? t('Saving…', '正在保存…') : snapshot.dirty ? t('Changes not yet saved', '更改尚未保存') : t('Saved', '已保存');
  return <div className="personal-intake" lang={language}>
    <header className="pi-header"><div className="pi-brand"><HeartHandshake size={25} aria-hidden /><span>EcoCare <small>{t('Personal care study', '个人照护研究')}</small></span></div><label className="pi-language"><span>{t('Language', '语言')}</span><select aria-label={t('Language', '语言')} value={language} disabled={busy} onChange={e => { const value = e.target.value as Intake['language']; setLanguage(value); if (!locked) update(d => ({ ...d, language: value })); }}><option value="en">English</option><option value="zh">中文</option></select></label></header>
    <main className="pi-main">
      {!snapshot ? <section className="pi-opening"><h1 ref={heading} tabIndex={-1}>{loadError ? t('We could not open your questionnaire', '无法打开问卷') : t('Opening your questionnaire…', '正在打开问卷…')}</h1>{loadError && <><p role="alert">{t('Your link may have expired, or the connection may be unavailable. Try again. If it still does not open, contact the researcher who invited you for a new link.', '链接可能已过期，或网络暂时不可用。请重试。如果仍无法打开，请联系邀请你的研究人员获取新链接。')}</p><button type="button" onClick={() => setAttempt(value => value + 1)}><RefreshCw size={18} aria-hidden />{t('Try again', '重试')}</button></>}</section> : <>
        {!locked && <nav aria-label={t('Questionnaire progress', '问卷进度')} className="pi-progress"><ol>{names.map((name, index) => <li key={index} aria-current={index === step ? 'step' : undefined}><span className="pi-step-number">{index + 1}</span><span>{name}</span></li>)}</ol></nav>}
        <div className="pi-status" role="status" aria-live="polite">{locked ? <LockKeyhole size={16} aria-hidden /> : !snapshot.dirty && draft?.consentToStore ? <CheckCircle2 size={16} aria-hidden /> : null}{saveText}</div>
        {snapshot.error && <div role="alert" className="pi-alert"><h2>{snapshot.error === 'conflict' ? t('Your saved answers changed elsewhere', '已保存的回答在其他地方发生了更改') : snapshot.error === 'validation' ? t('An answer needs your attention', '有一项回答需要检查') : t('Your latest answers were not confirmed saved', '最新回答尚未确认保存')}</h2><p>{snapshot.error === 'conflict'
          ? t('Saving has stopped so nothing is overwritten. Your local answers are still shown below. Contact your researcher to resolve the differences. Reloading discards unsaved local changes and opens the saved version.', '已停止保存，以免覆盖其他回答。下方仍显示你的本地回答。请联系研究人员解决差异。重新加载会放弃未保存的本地更改，并打开已保存版本。')
          : snapshot.error === 'validation' ? t('Your changes are still on this page, but saving is paused. Give each connection a short description or remove it. Check that the starting point and availability answers agree.', '更改仍保留在此页面，但保存已暂停。请为每个联系填写简短描述或将其移除，并检查变化前的情况与可获得情况是否一致。')
          : t('Keep this page open. Check your connection, then try saving again. Submission is not complete until you see the confirmation.', '请保持页面打开。检查网络后重试保存。看到确认消息才表示提交完成。')}</p>{snapshot.error !== 'validation' && <button type="button" onClick={() => {
            if (snapshot.error === 'conflict') { if (window.confirm(t('Discard unsaved local changes and load the saved version?', '放弃未保存的本地更改并加载已保存版本？'))) window.location.reload(); }
            else void queue.current?.retry();
          }}><RefreshCw size={18} aria-hidden />{snapshot.error === 'conflict' ? t('Reload saved version', '重新加载已保存版本') : t('Retry saving', '重试保存')}</button>}</div>}
        {!locked && !snapshot.draft.consentToStore && snapshot.entry.intake.consentToStore && <p role="status">{t('Saving is paused. Previously saved answers remain stored. Contact the researcher to ask about withdrawal or deletion.', '保存已暂停。之前保存的回答仍被保存。如需退出或删除，请联系研究人员。')}</p>}
        <h1 ref={heading} tabIndex={-1}>{locked ? t('Thank you. Your answers are submitted.', '谢谢，你的回答已提交。') : step === 1 ? t(careCategories[category].en, careCategories[category].zh) : (step === 3 || step === 4) && part === 1 && !eventSkipped ? `${names[step]}: ${t('what it affected', '影响了什么')}` : names[step]}</h1>
        {locked ? <><p className="pi-lead">{t('The researcher will review your answers before any AI preparation. This questionnaire is now read-only. To correct an answer or ask about withdrawal, contact the researcher who sent your invitation.', '研究人员会在任何 AI 准备工作前审核你的回答。问卷现为只读。如需更正回答或咨询退出，请联系发送邀请的研究人员。')}</p><details className="pi-details"><summary>{t('View your submitted answers', '查看已提交的回答')}</summary><Review draft={snapshot.draft} t={t} /></details></> : <form onSubmit={e => {
          e.preventDefault();
          if (busy || !snapshot.draft.consentToStore) return;
          if (step === 5) { if (problems.length) { setShowProblems(true); problemHeading.current?.focus(); } else void queue.current?.submit(); } else next();
        }}>
          <fieldset className="pi-form-body" disabled={busy}>
            {step === 0 && <Welcome draft={snapshot.draft} update={update} t={t} />}
            {step === 1 && <Factors draft={snapshot.draft} update={update} category={category} setCategory={setCategory} t={t} onDone={next} />}
            {step === 2 && <Connections draft={snapshot.draft} update={update} t={t} />}
            {(step === 3 || step === 4) && <EventQuestions key={step} draft={snapshot.draft} index={step === 3 ? 0 : 1} part={part} update={update} t={t} goFactors={() => { setReturnToEvent({ step, part }); setStep(1); }} />}
            {step === 5 && <><p className="pi-lead">{t('Check your answers before sending them to the researcher. After submission, ask the researcher for any corrections.', '发送给研究人员前，请检查回答。提交后如需更正，请联系研究人员。')}</p>{showProblems && problems.length > 0 && <div className="pi-alert" role="alert"><h2 ref={problemHeading} tabIndex={-1}>{t('A few answers need attention', '还有几项回答需要检查')}</h2><ul>{problems.map(problem => <li key={problem.field + problem.step}><button type="button" className="pi-quiet" onClick={() => go(problem.step)}>{problemText(problem)}<Pencil size={16} aria-hidden /></button></li>)}</ul></div>}<Review draft={snapshot.draft} t={t} edit={go} /></>}
          </fieldset>
          <footer className="pi-footer"><div>{step > 0 && <button type="button" disabled={busy} onClick={back}><ArrowLeft size={18} aria-hidden />{t('Back', '返回')}</button>}</div><div className="pi-next">
            <span className="pi-muted">{step === 1 ? `${t('Category', '类别')} ${category + 1} / ${careCategories.length}` : `${t('Step', '步骤')} ${step + 1} / ${names.length}`}</span>
            <button className="pi-primary" type="submit" disabled={busy || !snapshot.draft.consentToStore || (step === 5 && Boolean(snapshot.error))}>{step === 5 ? busy ? t('Submitting…', '正在提交…') : t('Submit to researcher', '提交给研究人员') : returnToEvent ? t('Return to the change', '返回变化') : t('Continue', '继续')}{step === 5 ? <Check size={18} aria-hidden /> : <ArrowRight size={18} aria-hidden />}</button>
          </div></footer>
        </form>}
      </>}
    </main>
  </div>;
}
