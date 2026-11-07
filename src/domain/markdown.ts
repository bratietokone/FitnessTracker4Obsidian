import { parseYaml } from 'obsidian';
import { parseProgramJson, validateResult } from './validation';
import type { TrainingProgram, SessionResult } from './types';
const fence = (type: string) => new RegExp('\\x60{3}' + type + '\\s*\\n([\\s\\S]*?)\\n\\x60{3}', 'i');
export function readBlock(text: string, type: 'fitness-plan' | 'fitness-result'): string {
  const match = fence(type).exec(text);
  if (!match) throw new Error('Missing '+type+' fenced JSON block');
  return match[1].trim();
}
export function loadProgramMarkdown(markdown: string): TrainingProgram {
  const result = parseProgramJson(readBlock(markdown, 'fitness-plan'));
  const header = /^---\s*\n([\s\S]*?)\n---\s*\n/.exec(markdown);
  if (header) {
    const meta = parseYaml(header[1]) as Record<string, unknown> | null;
    if (meta && meta.type && meta.type !== 'fitness-program') throw new Error('Incorrect frontmatter type');
  }
  return result;
}
export function loadResultMarkdown(markdown: string): SessionResult {
  const raw: unknown = JSON.parse(readBlock(markdown, 'fitness-result'));
  if (!validateResult(raw)) throw new Error('Invalid workout result');
  return raw;
}
function yamlQuoted(value: string): string { return JSON.stringify(value); }
export function programToMarkdown(p: TrainingProgram): string {
  return ['---','type: fitness-program','program_id: '+yamlQuoted(p.id),'program_version: '+p.version,
    'title: '+yamlQuoted(p.title),'---','','# '+p.title,'',p.description || '',
    '', '```fitness-plan',JSON.stringify(p,null,2),'```',''].join('\n');
}
export function resultToMarkdown(r: SessionResult): string {
  return ['---','type: fitness-result','session_id: '+yamlQuoted(r.id),
    'program_id: '+yamlQuoted(r.programId),'program_version: '+r.programVersion,
    'workout_id: '+yamlQuoted(r.workoutId),'workout_title: '+yamlQuoted(r.workoutTitle),
    'occurred_at: '+yamlQuoted(r.occurredAt),'status: '+r.status,
    'deviation_type: '+yamlQuoted(r.deviationType || ''),
    'reason: '+yamlQuoted(r.reason || ''),'---','','# '+r.workoutTitle,'',
    r.comment || '', '', '```fitness-result', JSON.stringify(r,null,2),'```',''].join('\n');
}
