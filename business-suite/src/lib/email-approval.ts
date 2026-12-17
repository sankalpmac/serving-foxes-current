import { parseCustomEmail } from './lead-email';

export function reviewedEmail(original: {subject:string;body:string;review_note:string|null}, edits:{subject?:string;body?:string}, name:string) {
  const final = parseCustomEmail(edits.subject ?? original.subject, edits.body ?? original.body);
  const subjectChanged = final.subject !== original.subject;
  const bodyChanged = final.body !== original.body;
  const changed = subjectChanged || bodyChanged;
  const reviewNote = changed ? `Edited by ${name}. Original subject: ${original.subject}\nOriginal body: ${original.body}${original.review_note ? `\nPrevious note: ${original.review_note}` : ''}` : original.review_note;
  const changes = [subjectChanged ? `Subject changed from "${original.subject}" to "${final.subject}".` : '', bodyChanged ? `Message changed from:\n${original.body}\nTo:\n${final.body}` : ''].filter(Boolean).join('\n');
  return {...final,reviewNote,notification:changed ? `approved with changes by ${name}.\n${changes}` : `Approved by ${name}.`};
}

export function needsEmailApproval(input: { custom?: unknown; draft?: unknown; values?: unknown }, approver: boolean) {
  return !approver && Boolean(input.custom || input.draft || input.values);
}

export function approvalNote(note?: string) {
  return note?.trim() || null;
}