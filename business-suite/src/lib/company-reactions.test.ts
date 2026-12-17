import { describe, expect, it } from 'vitest';
import { canReadCompanyReaction, COMPANY_REACTIONS, reactionDayAllowed, dailySalesNoteIndex, londonReactionDay } from './company-reactions';

describe('daily company reactions', () => {
  it('has emoji-only reaction values', () => {
    expect(COMPANY_REACTIONS.map(r => r.emoji)).toEqual(['🌟', '👏', '💪', '🚀', '🤝', '🌱','🦄','🍿','🔥','🎯','🏆','💎','✨','🙌','💚','😊','🧠','🎉']);
  });
  it('shows reactions only to their recipient, not another member or Admin', () => {
    expect(canReadCompanyReaction('recipient', 'recipient')).toBe(true);
    expect(canReadCompanyReaction('other-member', 'recipient')).toBe(false);
    expect(canReadCompanyReaction('admin', 'recipient')).toBe(false);
  });
  it('allows today and earlier days but never a future reaction', () => {
    expect(reactionDayAllowed('2026-11-19', '2026-11-19')).toBe(true);
    expect(reactionDayAllowed('2026-11-18', '2026-11-19')).toBe(true);
    expect(reactionDayAllowed('2026-11-20', '2026-11-19')).toBe(false);
  });
  it('changes the team note once per London day, identically for every viewer', () => {
    const first = dailySalesNoteIndex(new Date('2026-11-19T00:00:00Z'));
    expect(dailySalesNoteIndex(new Date('2026-11-19T23:59:59Z'))).toBe(first);
    expect(dailySalesNoteIndex(new Date('2026-11-20T00:00:00Z'))).toBe((first + 1) % 31);
  });
  it('uses London midnight during summer time as well as winter', () => {
    expect(londonReactionDay(new Date('2026-07-01T22:59:59Z'))).toBe('2026-07-01');
    expect(londonReactionDay(new Date('2026-07-01T23:00:00Z'))).toBe('2026-07-02');
    expect(dailySalesNoteIndex(new Date('2026-07-01T23:00:00Z'))).toBe((dailySalesNoteIndex(new Date('2026-07-01T22:59:59Z')) + 1) % 31);
  });
});