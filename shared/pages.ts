/** What search engines and link previews show for the pages that need no account. */
export interface PageInfo {
  title: string;
  description: string;
  /** Left out of search results. */
  hidden?: boolean;
}

export const HOME: PageInfo = {
  title: "Glimmer: a cosmic space for you and your favourite person",
  description: "Raise a pet together, keep your memories as stars in a 3D universe, chat, and play 13 games for two. Free, in your browser.",
};

export const PUBLIC_PAGES: Record<string, PageInfo> = {
  "/": HOME,
  "/try": {
    title: "Try Glimmer without an account",
    description: "Meet a Nuvari, fly through a universe of memories, and play 13 games for two on one screen. Nothing to install, no sign-up.",
  },
  "/auth": { title: "Log in or join Glimmer", description: HOME.description },
  "/features": {
    title: "What you can do together in Glimmer",
    description: "A 3D memory universe, a shared pet, friendship streaks, chats that disappear after 24 hours, and 13 games for two.",
  },
  "/about": { title: "About Glimmer", description: "Why Glimmer exists: a small, warm place on the internet for two people who like each other." },
  "/help": { title: "Help for Glimmer", description: "Answers about memories, your Nuvari, friends, streaks, games and your account." },
  "/privacy": { title: "Privacy in Glimmer", description: "What Glimmer stores, who can see it, and how to delete it. No advertising and no tracking tools." },
  "/contact": { title: "Contact Glimmer", description: "Write to the people behind Glimmer." },
};

const INVITE: PageInfo = {
  title: "You're invited to Glimmer 💜",
  description: "Someone wants to share a little universe with you: a pet to raise together, memories as stars, and games for two.",
  hidden: true,
};

export function pageInfo(path: string): PageInfo {
  if (path.startsWith("/invite/")) return INVITE;
  return PUBLIC_PAGES[path] ?? { ...HOME, title: "Glimmer", hidden: true };
}
