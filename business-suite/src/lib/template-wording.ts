export const CONTACT_ROLES = ["director", "owner", "secretary", "person in authority"] as const;
export const TEMPLATE_SERVICES = ["payment solutions", "funding", "energy"] as const;
export type WordingKind = "role" | "service";

function pattern(kind: WordingKind) {
  const choices = kind === "role" ? CONTACT_ROLES : TEMPLATE_SERVICES;
  return new RegExp(`\\b(?:${choices.join("|")})\\b`, "gi");
}

export function selectedWording(text: string, kind: WordingKind): string {
  return text.match(pattern(kind))?.[0]?.toLowerCase() ?? "";
}

/** Persist plain wording, not new placeholders or a change to the sending inbox. */
export function changeTemplateWording(
  draft: { subject: string; body: string }, kind: WordingKind, value: string,
) {
  const allowed: readonly string[] = kind === "role" ? CONTACT_ROLES : TEMPLATE_SERVICES;
  if (!allowed.includes(value)) return draft;
  let found = false;
  const replace = (text: string) => text.replace(pattern(kind), (match) => {
    found = true;
    return /^[A-Z]/.test(match) ? value.charAt(0).toUpperCase() + value.slice(1) : value;
  });
  const subject = replace(draft.subject);
  const body = replace(draft.body);
  return { subject, body: found ? body : `${body}${body && !/\s$/.test(body) ? " " : ""}${value}` };
}