export type ReviewTool = 'arithmetic' | 'duplicates' | 'quantities' | 'settlement' | 'patient_report';
export type OcrTool = 'deskew' | 'detailed_ocr';
export type EvidenceTool = 'service_record' | 'policy';
export type LedgerTool = 'ledger_total' | 'ledger_repeat';
export type WorkflowTool = ReviewTool | OcrTool | EvidenceTool | LedgerTool;

export function reviewMenu(candidates: { tool?: ReviewTool }[], baseline: number): ReviewTool[] {
  // Put the verified ranker's favourite first. Keep its choice even in a large case.
  const tools = candidates.map(candidate => candidate.tool);
  const primary = tools[baseline];
  if (!primary) return [];
  return [...new Set([primary, ...tools.filter((tool): tool is ReviewTool => tool !== undefined)])].slice(0, 4);
}
