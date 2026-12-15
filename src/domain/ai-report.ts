import { stringify } from 'yaml';

export type ReportTask='create'|'update'|'analyze'|'library';
export interface AiReportDraft {title:string;body:string}
export interface AiReportNote extends AiReportDraft {
  id:string;
  createdAt:string;
  task:ReportTask;
}

/** Ordinary Markdown note with local provenance metadata. Never interpret AI
 * text as a path or as frontmatter supplied by the AI. */
export function reportToMarkdown(report:AiReportNote):string {
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(report.id))throw new Error('Invalid report ID');
  if(typeof report.title!=='string'||!report.title.trim()||typeof report.body!=='string'||!report.body.trim())
    throw new Error('Invalid report title or body');
  if(!['create','update','analyze','library'].includes(report.task)||!Number.isFinite(Date.parse(report.createdAt)))
    throw new Error('Invalid report metadata');
  const metadata={type:'fitness-ai-report',schema_version:1,report_id:report.id,title:report.title,created_at:report.createdAt,task:report.task};
  return '---\n'+stringify(metadata)+'---\n\n'+report.body;
}
