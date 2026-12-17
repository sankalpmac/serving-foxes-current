export const COMPANY_REACTIONS = [
  { emoji: '🌟', label: 'Outstanding' },
  { emoji: '👏', label: 'Great work' },
  { emoji: '💪', label: 'Strong effort' },
  { emoji: '🚀', label: 'Moving forward' },
  { emoji: '🤝', label: 'Team spirit' },
  { emoji: '🌱', label: 'Keep growing' },
  { emoji: '🦄', label: 'Something special' },
  { emoji: '🍿', label: 'Worth celebrating' },
  { emoji: '🔥', label: 'On fire' },
  { emoji: '🎯', label: 'Focused' },
  { emoji: '🏆', label: 'Champion effort' },
  { emoji: '💎', label: 'Standout quality' },
  { emoji: '✨', label: 'Bringing sparkle' },
  { emoji: '🙌', label: 'Brilliant teamwork' },
  { emoji: '💚', label: 'Making a difference' },
  { emoji: '😊', label: 'Positive energy' },
  { emoji: '🧠', label: 'Smart thinking' },
  { emoji: '🎉', label: 'Celebrate your progress' },
] as const;

export function reactionDayAllowed(day: string, today: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= today;
}

export function canReadCompanyReaction(viewer: string, recipient: string) {
  return viewer === recipient;
}

const SALES_NOTES = [
  'One thoughtful conversation can open the next big opportunity. Make yours count.',
  'Listen closely, ask boldly, and help a customer take their next step.',
  'Small actions build strong pipelines. Bring your best to the next call.',
  'Your next conversation is a fresh start. Lead with curiosity and confidence.',
  'Great sales begin with trust. Be clear, be helpful, and follow through.',
  'Progress is built one genuine connection at a time. Keep showing up.',
  'Preparation turns confidence into action. Know your customer, then make the call.',
  'Celebrate the effort, learn from the conversation, and move forward together.',
  'A useful question can unlock more than a perfect pitch. Stay curious.',
  'Strong follow-ups feel personal. Show customers you remembered what matters.',
  'Bring energy to the call and care to the conversation. Both make a difference.',
  'Focus on helping the right customer, not rushing the next deal.',
  'Every honest conversation strengthens your craft. Keep learning, keep growing.',
  'Make the next step simple. Clear choices help customers move with confidence.',
  'Your consistency is your advantage. One purposeful action, then the next.',
  'A great team shares wins and lessons. Help each other build momentum.',
  'Start with the customer’s goal. The strongest pitch solves a real need.',
  'Be proud of progress you can stand behind. Trust is a win worth building.',
  'A fresh day, a fresh pipeline opportunity. Bring focus to your first conversation.',
  'Speak with confidence, listen with patience, and leave every conversation useful.',
  'Good notes make great follow-ups. Turn what you learn into thoughtful action.',
  'Make space for the customer’s story. Understanding creates opportunity.',
  'Your next helpful call could be someone’s turning point. Give it your best.',
  'Momentum comes from meaningful action. Choose your next prospect and connect.',
  'Clear promises and reliable follow-through build relationships that last.',
  'Sales is a team effort. Bring your strengths and lift someone else today.',
  'Turn preparation into purpose. Every well-planned conversation moves you forward.',
  'Offer value before asking for a decision. Help the customer see their next step.',
  'A respectful conversation is always worthwhile. Take the lesson into your next call.',
  'Keep your goals in sight and your customer at the centre. That is lasting progress.',
  'Finish today with a pipeline you understand and a next step you believe in.',
] as const;

export function londonReactionDay(now: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (type: string) => parts.find(p => p.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function dailySalesNoteIndex(now: Date) {
  const day = Math.floor(Date.parse(`${londonReactionDay(now)}T00:00:00Z`) / 86_400_000);
  return ((day % SALES_NOTES.length) + SALES_NOTES.length) % SALES_NOTES.length;
}

export function dailySalesNote(now: Date) {
  return SALES_NOTES[dailySalesNoteIndex(now)] ?? SALES_NOTES[0];
}