export function canUsePersonalTemplate(ownerId: string | null, userId: string) {
  return ownerId === null || ownerId === userId;
}