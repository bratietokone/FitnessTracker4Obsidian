import type { ViewText } from '../../locales/view';

export function mediaSize(bytes:number,t:ViewText):string{
  const large=bytes>=1024*1024;
  return (bytes/(large?1024*1024:1024)).toFixed(1).replace('.',t('aiMediaDecimal'))+' '+t(large?'aiMediaMiB':'aiMediaKiB');
}
