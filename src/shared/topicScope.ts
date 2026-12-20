// Candidate scope only. Authority always comes from the locked server inventory.
// Kept independent of Node-only publisher modules for the Notes client.
const reserved = new Set(["topics", "days", "weeks", "briefs", "inbox", "agent", "me", "messaging-rules", "generated"]);
export const possibleTopicMember = (slug: string) => slug.startsWith("topics/") ||
  /^[a-z0-9][a-z0-9-]*(?:\/[a-z0-9-]+)+$/.test(slug) && slug.length <= 3500 &&
  slug.split("/").every(p => p.length <= 240) &&
  !reserved.has(slug.split("/")[0]!);
