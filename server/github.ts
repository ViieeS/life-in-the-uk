// GitHub issues for the Pages Functions. Lives outside functions/ because every file there becomes a route.
const REPO = "ViieeS/life-in-the-uk";

export interface Env {
  GITHUB_TOKEN: string;
}

export interface Issue {
  number: number;
  title: string;
  body: string | null;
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

export const quote = (text: string) => `> ${text.replace(/\n/g, "\n> ")}`;
