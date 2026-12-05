import type { CareEvent, PersonalIntake } from '../../../../server/src/research/model';

export const copy = (language: PersonalIntake['language']) => (en: string, zh: string) => language === 'zh' ? zh : en;
export type Translate = ReturnType<typeof copy>;
export const stages = (t: Translate) => [t('Welcome', '欢迎'), t('Your care', '照护情况'), t('Connections', '联系'), t('First change', '第一个变化'), t('Second change', '第二个变化'), t('Review', '检查')];
export const statusOptions = (t: Translate): [CareEvent['status'], string][] => [
  ['', t('Choose a status', '请选择状态')], ['settled', t('Happened and settled', '已发生并告一段落')], ['ongoing', t('Happened and still affects care', '已发生，仍影响照护')], ['happening', t('Happening now', '正在发生')], ['upcoming', t('Expected or planned', '预计或计划中')], ['unsure', t('Not sure', '不确定')],
];
export const directionOptions = (t: Translate): [CareEvent['impacts'][number]['direction'], string][] => [
  ['unsure', t('Not sure', '不确定')], ['harder', t('Harder', '更困难')], ['easier', t('Easier', '更容易')], ['both', t('Both easier and harder', '有容易也有困难的方面')],
];
export const availabilityOptions = (t: Translate): [CareEvent['impacts'][number]['availability'], string][] => [
  ['unsure', t('Not sure', '不确定')], ['same', t('Still available', '仍然可以获得')], ['new', t('Newly available', '新获得的')], ['unavailable', t('No longer available', '无法再获得')],
];
export const changeOptions = (t: Translate): [CareEvent['connectionChanges'][number]['change'], string][] => [
  ['unsure', t('Not sure', '不确定')], ['changed', t('Changed', '有变化')], ['stopped', t('Stopped', '已停止')],
];
export function decisionPrompt(event: CareEvent, t: Translate): string {
  if (event.status === 'settled' || event.status === 'ongoing') return t('What decision did you make at the time? (Optional)', '当时你做了什么决定？（选填）');
  if (event.status === 'upcoming') return t('What might you need to decide, or what are you unsure about? (Optional)', '你可能需要做什么决定，或对什么还不确定？（选填）');
  return t('What are you deciding, or what are you unsure about? (Optional)', '你正在考虑什么决定，或对什么还不确定？（选填）');
}
