import { canViewTeam, type AppRole } from './roles';

export const DAILY_NOTE_SLOTS = 3;
export const DEFAULT_DAILY_POINTS = { unicorn_points: 3, popcorn_points: 3, unicorn_notes: ['', '', ''], popcorn_notes: ['', '', ''] };
export function validDailyNotes(notes: string[]) {
  return notes.length === DAILY_NOTE_SLOTS && notes.every(note => typeof note === 'string' && note.length <= 280);
}
export function canEditDailyPoints(role: AppRole) { return canViewTeam(role); }
export function canReadDailyPoints(role: AppRole, viewer: string, member: string) {
  return viewer === member || canViewTeam(role);
}