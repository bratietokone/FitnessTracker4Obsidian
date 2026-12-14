import type { ViewText } from '../../locales/view';

const standardReasons=new Map([
  ['time','reasonTime'],['fatigue','reasonFatigue'],['unwell','reasonUnwell'],
  ['pain','reasonPain'],['equipment','reasonEquipment'],['changed','reasonChanged']
]);
export function deviationReasonLabel(t:ViewText,reason:string|null):string {
  if(reason===null)return t('deviationReasonMissing');
  const key=standardReasons.get(reason);
  return key?t(key):reason;
}
