import fs from 'fs';
import os from 'os';
import path from 'path';
import { readFolder } from '@internal/golden-path-engine';
import { createProjectAction, registerProjectAction } from './createProject';

const platform = readFolder(path.resolve(__dirname, '../../../../platform'));
const COMMIT = 'c'.repeat(40);

let workspacePath: string;
beforeEach(() => {
  workspacePath = fs.mkdtempSync(path.join(os.tmpdir(), 'idp-'));
});
afterEach(() => fs.rmSync(workspacePath, { recursive: true }));

/** Runs the action as a member of the given groups. */
async function run(groups: string[], change: object = {}) {
  const output = jest.fn();
  const action = createProjectAction({
    platformUrl: 'https://github.com/example/idp/tree/main/platform',
    reader: {
      readTree: async () =>
        ({
          etag: COMMIT,
          files: async () =>
            [...platform].map(([name, text]) => ({
              path: name,
              content: async () => Buffer.from(text),
            })),
        } as any),
    },
    userInfo: {
      getUserInfo: async () => ({
        userEntityRef: 'user:default/someone',
        ownershipEntityRefs: groups,
      }),
    },
  });
  await action.handler({
    input: {
      name: 'web-shop',
      owner: 'group:default/team-orders',
      system: 'system:default/online-shop',
      language: 'java',
      architecture: 'microservices',
      services: [{ name: 'cart', database: true }],
      ...change,
    },
    workspacePath,
    output,
    logger: { info: jest.fn() },
    getInitiatorCredentials: async () => ({}),
  } as any);
  return { files: readFolder(workspacePath), output };
}

describe('idp:create-project', () => {
  it('writes the project for a member of the team', async () => {
    const { files, output } = await run(['group:default/team-orders']);
    expect(files.get('idp.yaml')).toContain('owner: team-orders');
    expect(files.get('idp.yaml')).toContain('system: online-shop');
    expect(files.get('idp.lock')).toContain(COMMIT);
    expect(files.has('.github/workflows/idp-build.yaml')).toBe(true);
    expect(files.has('deploy/k8s/database/cart-password.yaml')).toBe(true);
    expect(output).toHaveBeenCalledWith(
      'goldenPath',
      expect.stringMatching(/^java-microservices-kubernetes@/),
    );
    expect(output).toHaveBeenCalledWith('entry', {
      name: 'web-shop',
      repository: 'https://github.com/Adaptive-idp/web-shop',
      team: 'team-orders',
      target: 'kubernetes',
      environment: 'dev',
    });
  });

  it('gives a monolith one service with the chosen port', async () => {
    const { files } = await run(['group:default/platform-team'], {
      architecture: 'monolith',
      discovery: 'consul', // left over from before the change to a monolith
      port: 18101,
    });
    expect(files.get('score/app.yaml')).toContain('port: 18101');
    expect(files.get('idp.yaml')).not.toContain('discovery');
  });

  it.each([
    ['another team', ['group:default/team-billing'], {}, 'not a member'],
    ['no team', [], {}, 'not a member'],
    [
      'a person as owner',
      ['user:default/someone'],
      { owner: 'user:default/someone' },
      'is not a team',
    ],
    [
      'a path as name',
      ['group:default/team-orders'],
      { name: '../../etc' },
      'metadata.name',
    ],
    [
      'needs without a golden path',
      ['group:default/team-orders'],
      { language: 'cobol' },
      'No golden path fits',
    ],
    [
      'an old version of the golden path',
      ['group:default/team-orders'],
      { goldenPath: 'java-microservices-kubernetes@0.0.1' },
      'was changed',
    ],
  ])('refuses %s', async (_, groups, change, message) => {
    await expect(run(groups, change)).rejects.toThrow(message);
    expect(fs.readdirSync(workspacePath)).toEqual([]);
  });
});

describe('idp:register-project', () => {
  const register = async (groups: string[], isDryRun = false) => {
    const write = jest.fn();
    const action = registerProjectAction({
      registry: () => ({ write }),
      userInfo: {
        getUserInfo: async () => ({
          userEntityRef: 'user:default/someone',
          ownershipEntityRefs: groups,
        }),
      },
    });
    const entry = { name: 'web-shop', team: 'team-orders' };
    await action.handler({
      input: { entry },
      isDryRun,
      logger: { info: jest.fn() },
      getInitiatorCredentials: async () => ({}),
    } as any);
    return write;
  };

  it('adds the project of a team member', async () => {
    expect(await register(['group:default/team-orders'])).toHaveBeenCalledWith({
      name: 'web-shop',
      team: 'team-orders',
    });
  });

  it('writes nothing in a dry run', async () => {
    const write = await register(['group:default/team-orders'], true);
    expect(write).not.toHaveBeenCalled();
  });

  it('refuses another team', async () => {
    await expect(register(['group:default/team-billing'])).rejects.toThrow(
      'not a member',
    );
  });
});
