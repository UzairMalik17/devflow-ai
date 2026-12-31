import { z } from "zod";
export type GitHubRepository = {
  owner: string;
  name: string;
  fullName: string;
  defaultBranch: string;
  htmlUrl: string;
  latestCommitSha: string;
};

export class GitHubRepositoryError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "GitHubRepositoryError";
  }
}

const githubRepositoryResponseSchema = z.object({
  name: z.string(),
  full_name: z.string(),
  html_url: z.url(),
  default_branch: z.string(),
  owner: z.object({
    login: z.string(),
  }),
});

export async function getGitHubRepository(
  owner: string,
  name: string,
): Promise<GitHubRepository> {
  let response: Response;

  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2026-03-10",
    "User-Agent": "devflow-ai",
  };

  try {
    response = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`,
      { headers, cache: "no-store", signal: AbortSignal.timeout(10_000) },
    );
  } catch {
    throw new GitHubRepositoryError("Unable to reach GitHub.", 503);
  }

  if (!response.ok) {
    throw new GitHubRepositoryError(
      "GitHub repository request failed.",
      response.status,
    );
  }

  let data: unknown;

  try {
    data = await response.json();
  } catch {
    throw new GitHubRepositoryError(
      "GitHub returned an invalid response.",
      502,
    );
  }

  const result = githubRepositoryResponseSchema.safeParse(data);

  if (!result.success) {
    throw new GitHubRepositoryError(
      "GitHub returned an unexpected repository response.",
      502,
    );
  }
  const branch = result.data.default_branch || "main";
  const branchResponse = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/branches/${encodeURIComponent(branch)}`,
    { headers, cache: "no-store", signal: AbortSignal.timeout(10_000) },
  );

  if (!branchResponse.ok) {
    throw new Error(
      `Failed to fetch branch "${branch}" for ${owner}/${name}: ${branchResponse.status} ${branchResponse.statusText}`,
    );
  }

  const branchData = (await branchResponse.json()) as {
    commit?: { sha?: string };
  };

  if (!branchData.commit?.sha) {
    throw new Error(`Missing commit SHA for ${owner}/${name}@${branch}`);
  }

  return {
    owner: result.data.owner.login,
    name: result.data.name,
    fullName: result.data.full_name,
    defaultBranch: result.data.default_branch,
    htmlUrl: result.data.html_url,
    latestCommitSha: branchData.commit.sha,
  };
}

export async function downloadGitHubRepositoryArchive(
  owner: string,
  name: string,
  branch: string,
): Promise<ArrayBuffer> {
  let response: Response;

  try {
    response = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/zipball/${encodeURIComponent(branch)}`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2026-03-10",
        },
        cache: "no-store",
      },
    );
  } catch {
    throw new GitHubRepositoryError("Unable to reach GitHub.", 503);
  }

  if (!response.ok) {
    throw new GitHubRepositoryError(
      "GitHub repository archive request failed.",
      response.status,
    );
  }

  try {
    return await response.arrayBuffer();
  } catch {
    throw new GitHubRepositoryError(
      "Unable to read the GitHub repository archive.",
      502,
    );
  }
}
