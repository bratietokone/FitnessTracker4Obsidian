import { isFitnessProfile, type FitnessProfile } from './profile';

function managedBlock(markdown: string): RegExpMatchArray {
  const matches=[...markdown.matchAll(/^```fitness-profile[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*(?=\r?$)/gm)];
  const openings=[...markdown.matchAll(/^```fitness-profile[ \t]*\r?$/gm)];
  if(matches.length!==1||openings.length!==1)throw new Error('Expected exactly one fitness-profile block');
  return matches[0];
}

export function readProfileMarkdown(markdown:string):FitnessProfile {
  const raw:unknown=JSON.parse(managedBlock(markdown)[1]);
  if(!isFitnessProfile(raw))throw new Error('Invalid profile schema');
  return raw;
}

function renderBlock(profile:FitnessProfile,newline='\n'):string {
  if(!isFitnessProfile(profile))throw new Error('Invalid profile');
  return ['```fitness-profile',JSON.stringify(profile,null,2),'```'].join('\n').replace(/\n/g,newline);
}

export function profileToMarkdown(profile:FitnessProfile):string {
  return ['---','type: fitness-profile','---','','# Fitness profile','',renderBlock(profile),''].join('\n');
}

/** Replace only managed data. Refuse an unreadable or ambiguous note. */
export function updateProfileMarkdown(markdown:string,profile:FitnessProfile):string {
  readProfileMarkdown(markdown);
  const block=managedBlock(markdown);
  const from=block.index!;
  return markdown.slice(0,from)+renderBlock(profile,block[0].includes('\r\n')?'\r\n':'\n')+
    markdown.slice(from+block[0].length);
}
