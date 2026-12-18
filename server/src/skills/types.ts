/** What a skill returns for a link: enough for the AI to title and summarize it. */
export interface ReadResult {
  skill: string;
  url: string;
  title: string;
  text: string;
  author?: string;
  site?: string;
  published?: string;
  truncated?: boolean;
}

export interface SkillCtx {
  /** Login cookie the user saved for this skill, if any. */
  cookie?: string;
}

/** A reading skill: knows one family of sites and how to get readable text out of them. */
export interface Skill {
  id: string;
  name: { en: string; zh: string };
  desc: { en: string; zh: string };
  /** Whether a login cookie is needed: never, for some content, or for almost everything. */
  login: 'none' | 'optional' | 'required';
  /** How to obtain the cookie, shown next to the cookie field. */
  cookieHelp?: { en: string; zh: string };
  match(u: URL): boolean;
  read(url: string, ctx: SkillCtx): Promise<ReadResult>;
}
