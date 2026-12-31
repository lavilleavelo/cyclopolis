export const REPOSITORY = { owner: 'lavilleavelo', name: 'cyclopolis', branch: '2030' } as const;

const API_URL = 'https://api.github.com';
const RAW_URL = 'https://raw.githubusercontent.com';

export const REPOSITORY_URL = `https://github.com/${REPOSITORY.owner}/${REPOSITORY.name}`;
export const TOKEN_CREATION_URL =
  'https://github.com/settings/tokens/new?scopes=public_repo&description=%C3%89diteur%20Cyclopolis';

export class GitHubError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

function describeError(status: number, body: { message?: string } | null, headers: Headers): string {
  if (status === 401) {
    return 'GitHub refuse ce jeton. Il est peut-être expiré ou mal copié.';
  }
  if (status === 403 && headers.get('x-ratelimit-remaining') === '0') {
    const reset = Number(headers.get('x-ratelimit-reset')) * 1000;
    const minutes = Math.max(1, Math.ceil((reset - Date.now()) / 60000));
    return `GitHub limite le nombre de requêtes. Réessayez dans ${minutes} min ou connectez-vous avec un jeton.`;
  }
  if (status === 403 || status === 404) {
    return `GitHub refuse l’accès (${status}). Vérifiez que le jeton a bien la case « public_repo » cochée.`;
  }
  return body?.message ? `GitHub a répondu « ${body.message} » (${status}).` : `Erreur GitHub ${status}.`;
}

export async function github<T>(
  path: string,
  {
    token,
    method = 'GET',
    body,
    accept,
  }: { token?: string | null; method?: string; body?: unknown; accept?: string } = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: accept ?? 'application/vnd.github+json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new GitHubError(describeError(response.status, data, response.headers), response.status);
  }
  if (accept === 'application/vnd.github.sha') {
    return (await response.text()) as T;
  }
  return (await response.json()) as T;
}

const repoPath = `/repos/${REPOSITORY.owner}/${REPOSITORY.name}`;

export async function fetchBranchHead(token?: string | null): Promise<string> {
  return (
    await github<string>(`${repoPath}/commits/${REPOSITORY.branch}`, {
      token,
      accept: 'application/vnd.github.sha',
    })
  ).trim();
}

export const UPSTREAM = `${REPOSITORY.owner}/${REPOSITORY.name}`;

export async function fetchRawFile(ref: string, path: string, repo: string = UPSTREAM): Promise<string | null> {
  const response = await fetch(`${RAW_URL}/${repo}/${ref}/${path}`, {
    cache: /^[0-9a-f]{40}$/.test(ref) ? 'default' : 'no-store',
  });
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new GitHubError(`Impossible de lire ${path} (${response.status}).`, response.status);
  }
  return response.text();
}

export type Viewer = { login: string; avatarUrl: string; canPush: boolean };

export async function fetchViewer(token: string): Promise<Viewer> {
  const [user, repository] = await Promise.all([
    github<{ login: string; avatar_url: string }>('/user', { token }),
    github<{ permissions?: { push?: boolean } }>(repoPath, { token }),
  ]);
  return { login: user.login, avatarUrl: user.avatar_url, canPush: !!repository.permissions?.push };
}

export type BranchTip = { repo: string; branch: string; sha: string; treeSha: string };

export async function fetchBranchTip(
  token: string,
  repo: string = UPSTREAM,
  branch: string = REPOSITORY.branch,
): Promise<BranchTip> {
  const ref = await github<{ object: { sha: string } }>(`/repos/${repo}/git/ref/heads/${branch}`, { token });
  const commit = await github<{ tree: { sha: string } }>(`/repos/${repo}/git/commits/${ref.object.sha}`, { token });
  return { repo, branch, sha: ref.object.sha, treeSha: commit.tree.sha };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function ensureFork(token: string, login: string, commitSha: string): Promise<string> {
  const fork = await github<{ full_name: string }>(`${repoPath}/forks`, {
    token,
    method: 'POST',
    body: { default_branch_only: false },
  });
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      await github(`/repos/${fork.full_name}/git/commits/${commitSha}`, { token });
      return fork.full_name;
    } catch (error) {
      if (error instanceof GitHubError && error.status === 401) throw error;
      await wait(3000);
    }
  }
  throw new Error(`La copie du dépôt sur le compte ${login} n’est pas encore prête. Réessayez dans une minute.`);
}

export type SubmitStep = 'fork' | 'commit' | 'publish';

export type SubmitTarget =
  | { kind: 'push' }
  | { kind: 'pull-request' }
  | { kind: 'update'; repo: string; branch: string; url: string };

export type SubmitResult = { kind: SubmitTarget['kind']; url: string; repo: string; branch: string; sha: string };

async function createCommit(
  token: string,
  repo: string,
  tip: BranchTip,
  files: { path: string; content: string }[],
  message: string,
): Promise<string> {
  const tree = await github<{ sha: string }>(`/repos/${repo}/git/trees`, {
    token,
    method: 'POST',
    body: {
      base_tree: tip.treeSha,
      tree: files.map((file) => ({ path: file.path, mode: '100644', type: 'blob', content: file.content })),
    },
  });
  const commit = await github<{ sha: string }>(`/repos/${repo}/git/commits`, {
    token,
    method: 'POST',
    body: { message, tree: tree.sha, parents: [tip.sha] },
  });
  return commit.sha;
}

async function moveBranch(token: string, repo: string, branch: string, sha: string) {
  await github(`/repos/${repo}/git/refs/heads/${branch}`, { token, method: 'PATCH', body: { sha, force: false } });
}

export async function submitChanges({
  token,
  viewer,
  target,
  tip,
  files,
  commitMessage,
  title,
  body,
  onStep,
}: {
  token: string;
  viewer: Viewer;
  target: SubmitTarget;
  tip: BranchTip;
  files: { path: string; content: string }[];
  commitMessage: string;
  title: string;
  body: string;
  onStep?: (step: SubmitStep) => void;
}): Promise<SubmitResult> {
  if (target.kind === 'push') {
    if (!viewer.canPush) {
      throw new Error('Votre compte GitHub ne peut pas publier directement sur la branche 2030.');
    }
    onStep?.('commit');
    const sha = await createCommit(token, tip.repo, tip, files, commitMessage);
    onStep?.('publish');
    await moveBranch(token, tip.repo, tip.branch, sha);
    return { kind: 'push', url: `${REPOSITORY_URL}/commit/${sha}`, repo: tip.repo, branch: tip.branch, sha };
  }

  if (target.kind === 'update') {
    onStep?.('commit');
    const sha = await createCommit(token, target.repo, tip, files, commitMessage);
    onStep?.('publish');
    await moveBranch(token, target.repo, target.branch, sha);
    return { kind: 'update', url: target.url, repo: target.repo, branch: target.branch, sha };
  }

  let repo = UPSTREAM;
  if (!viewer.canPush) {
    onStep?.('fork');
    repo = await ensureFork(token, viewer.login, tip.sha);
  }
  onStep?.('commit');
  const sha = await createCommit(token, repo, tip, files, commitMessage);
  onStep?.('publish');
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
  const branch = `editeur/${viewer.login.toLowerCase()}-${stamp}`;
  await github(`/repos/${repo}/git/refs`, {
    token,
    method: 'POST',
    body: { ref: `refs/heads/${branch}`, sha },
  });
  const pullRequest = await github<{ html_url: string }>(`${repoPath}/pulls`, {
    token,
    method: 'POST',
    body: {
      title,
      body,
      head: viewer.canPush ? branch : `${viewer.login}:${branch}`,
      base: REPOSITORY.branch,
      ...(viewer.canPush ? {} : { maintainer_can_modify: true }),
    },
  });
  return { kind: 'pull-request', url: pullRequest.html_url, repo, branch, sha };
}

export async function fetchPullRequestState(url: string): Promise<'open' | 'merged' | 'closed' | null> {
  const number = url.match(/\/pull\/(\d+)/)?.[1];
  if (!number) {
    return null;
  }
  try {
    const pull = await github<{ state: string; merged_at: string | null }>(`${repoPath}/pulls/${number}`);
    if (pull.merged_at) {
      return 'merged';
    }
    return pull.state === 'open' ? 'open' : 'closed';
  } catch {
    return null;
  }
}
