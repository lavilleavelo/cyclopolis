import { afterEach, describe, expect, it, vi } from 'vitest';
import { submitChanges, type Viewer } from '~/helpers/editor/github';

type Call = { method: string; url: string; body?: Record<string, unknown> };

function mockGitHub() {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, url: url.replace('https://api.github.com', ''), body });
      const path = url.replace('https://api.github.com', '');
      let data: unknown = {};
      if (path.endsWith('/forks')) {
        data = { full_name: 'contributrice/cyclopolis' };
      } else if (path.endsWith('/git/trees')) {
        data = { sha: 'tree-sha' };
      } else if (path.endsWith('/git/commits')) {
        data = { sha: 'commit-sha' };
      } else if (path.endsWith('/pulls')) {
        data = { html_url: 'https://github.com/lavilleavelo/cyclopolis/pull/42' };
      }
      return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }),
  );
  return calls;
}

const tip = { repo: 'lavilleavelo/cyclopolis', branch: '2030', sha: 'tip-sha', treeSha: 'tip-tree' };
const files = [{ path: 'content/voies-cyclables/ligne-a.json', content: '{}\n' }];
const common = { token: 'ghp_test', tip, files, commitMessage: 'Mise à jour', title: 'Titre', body: 'Corps' };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('submitChanges', () => {
  it('forks the repository and opens a pull request for a contributor without write access', async () => {
    const calls = mockGitHub();
    const viewer: Viewer = { login: 'Contributrice', avatarUrl: '', canPush: false };
    const result = await submitChanges({ ...common, viewer, target: { kind: 'pull-request' } });

    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'POST /repos/lavilleavelo/cyclopolis/forks',
      'GET /repos/contributrice/cyclopolis/git/commits/tip-sha',
      'POST /repos/contributrice/cyclopolis/git/trees',
      'POST /repos/contributrice/cyclopolis/git/commits',
      'POST /repos/contributrice/cyclopolis/git/refs',
      'POST /repos/lavilleavelo/cyclopolis/pulls',
    ]);
    expect(calls[2]!.body).toEqual({
      base_tree: 'tip-tree',
      tree: [{ path: files[0]!.path, mode: '100644', type: 'blob', content: '{}\n' }],
    });
    expect(calls[3]!.body).toEqual({ message: 'Mise à jour', tree: 'tree-sha', parents: ['tip-sha'] });
    expect(calls[5]!.body).toMatchObject({
      base: '2030',
      head: expect.stringMatching(/^Contributrice:editeur\/contributrice-\d{8}-\d{4}$/),
      maintainer_can_modify: true,
    });
    expect(result).toMatchObject({ kind: 'pull-request', url: 'https://github.com/lavilleavelo/cyclopolis/pull/42' });
  });

  it('pushes a branch to the main repository for a member', async () => {
    const calls = mockGitHub();
    const viewer: Viewer = { login: 'membre', avatarUrl: '', canPush: true };
    await submitChanges({ ...common, viewer, target: { kind: 'pull-request' } });
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'POST /repos/lavilleavelo/cyclopolis/git/trees',
      'POST /repos/lavilleavelo/cyclopolis/git/commits',
      'POST /repos/lavilleavelo/cyclopolis/git/refs',
      'POST /repos/lavilleavelo/cyclopolis/pulls',
    ]);
    expect(calls[3]!.body).not.toHaveProperty('maintainer_can_modify');
  });

  it('moves the 2030 branch without forcing when publishing directly', async () => {
    const calls = mockGitHub();
    const viewer: Viewer = { login: 'membre', avatarUrl: '', canPush: true };
    const result = await submitChanges({ ...common, viewer, target: { kind: 'push' } });
    expect(calls.at(-1)).toEqual({
      method: 'PATCH',
      url: '/repos/lavilleavelo/cyclopolis/git/refs/heads/2030',
      body: { sha: 'commit-sha', force: false },
    });
    expect(result.url).toBe('https://github.com/lavilleavelo/cyclopolis/commit/commit-sha');
  });

  it('refuses to publish directly without write access', async () => {
    mockGitHub();
    const viewer: Viewer = { login: 'contributrice', avatarUrl: '', canPush: false };
    await expect(submitChanges({ ...common, viewer, target: { kind: 'push' } })).rejects.toThrow(
      'ne peut pas publier directement',
    );
  });

  it('adds a commit to an open proposal', async () => {
    const calls = mockGitHub();
    const viewer: Viewer = { login: 'contributrice', avatarUrl: '', canPush: false };
    const proposalTip = { ...tip, repo: 'contributrice/cyclopolis', branch: 'editeur/contributrice-20261130-1200' };
    await submitChanges({
      ...common,
      tip: proposalTip,
      viewer,
      target: {
        kind: 'update',
        repo: 'contributrice/cyclopolis',
        branch: 'editeur/contributrice-20261130-1200',
        url: 'https://github.com/lavilleavelo/cyclopolis/pull/42',
      },
    });
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'POST /repos/contributrice/cyclopolis/git/trees',
      'POST /repos/contributrice/cyclopolis/git/commits',
      'PATCH /repos/contributrice/cyclopolis/git/refs/heads/editeur/contributrice-20261130-1200',
    ]);
  });
});
