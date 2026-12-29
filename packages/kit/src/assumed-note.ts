/** Joins phrases the way a person would write them: "a", "a and b", "a, b, and c". */
export function joinPhrases(phrases: string[]): string {
  if (phrases.length <= 2) return phrases.join(" and ");
  return `${phrases.slice(0, -1).join(", ")}, and ${phrases[phrases.length - 1]}`;
}

/**
 * Plain-language line for the bar at the top of an app. `assumedDefaults` keeps
 * the exact field names for the model; people only ever see this sentence.
 */
export function assumedNote(phrases: string[]): string {
  if (phrases.length === 0) return "";
  return `We assumed ${joinPhrases(phrases)}. Change ${phrases.length === 1 ? "it" : "them"} below.`;
}
