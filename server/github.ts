// GitHub issues for the Pages Functions. Lives outside functions/ because every file there becomes a route.
const REPO = "ViieeS/life-in-the-uk";

export interface Env {
  GITHUB_TOKEN: string;
}

export interface Issue {
  number: number;
  title: string;
  body: string | null;
  created_at?: string;
  comments?: number;
}

export function githubClient(env: Env) {
  const call = (path: string, init?: RequestInit) =>
    fetch(`https://api.github.com/repos/${REPO}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "life-in-the-uk",
        "Content-Type": "application/json",
      },
    });

  return {
    /** Open issues, or null when GitHub fails. GitHub answers Workers with a transient 5xx now and then, so reads
     *  are retried once; writes are not, since a failed POST may still have created the issue. */
    async openIssues(): Promise<Issue[] | null> {
      let res = await call("/issues?state=open&per_page=100");
      if (res.status >= 500) res = await call("/issues?state=open&per_page=100");
      return res.ok ? ((await res.json()) as Issue[]) : null;
    },
    create: (title: string, body: string) => call("/issues", { method: "POST", body: JSON.stringify({ title, body }) }),
    comment: (issue: number, body: string) =>
      call(`/issues/${issue}/comments`, { method: "POST", body: JSON.stringify({ body }) }),
  };
}

/**
 * Anonymous text as a quote in a public issue. Links are cut, so a spam post is worth nothing to its sender, and an
 * @mention is broken with a zero-width space, so a post can't make GitHub notify anyone.
 */
export function quote(text: string): string {
  return `> ${defang(text).replace(/\n/g, "\n> ")}`;
}

/** Anonymous text with its links cut and its @mentions broken, for anywhere it shows in public: a quote or a title. */
export function defang(text: string): string {
  return text.replace(/\b(?:https?:\/\/|www\.)\S+/gi, "[link removed]").replace(/@(?=[A-Za-z0-9])/g, "@\u200b");
}

/** New issues an anonymous caller may open per hour, all of them together: a flood waits instead of filling the repo. */
export const ISSUES_PER_HOUR = 10;
/** Notes one flagged card collects before further ones are dropped. */
export const COMMENTS_PER_ISSUE = 20;

/**
 * Refuses a post from another site (a browser sends Origin on every POST) and a post past the hourly cap, counted
 * from the open issues' creation times. Null lets the post through.
 */
export function refuse(request: Request, open: Issue[], now: Date): Response | null {
  const origin = request.headers.get("Origin");
  if (!origin || new URL(origin).host !== new URL(request.url).host) return Response.json({ error: "forbidden" }, { status: 403 });
  const hourAgo = now.getTime() - 60 * 60 * 1000;
  const recent = open.filter((i) => i.created_at && Date.parse(i.created_at) > hourAgo).length;
  return recent >= ISSUES_PER_HOUR ? Response.json({ error: "too many reports, try later" }, { status: 429 }) : null;
}
