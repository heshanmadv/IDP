import http from 'http';
import { AddressInfo } from 'net';
import path from 'path';
import { readFolder } from '@internal/golden-path-engine';
import express, { ErrorRequestHandler } from 'express';
import { createRouter } from './goldenPathPlugin';

const platform = readFolder(path.resolve(__dirname, '../../../../platform'));
const answers = {
  name: 'web-shop',
  owner: 'group:default/team-orders',
  language: 'java',
  architecture: 'microservices',
  services: [{ name: 'cart', database: true }],
};

let server: http.Server;
beforeAll(async () => {
  const showError: ErrorRequestHandler = (error, _req, res, _next) => {
    res.status(500).json({ name: error.name, message: error.message });
  };
  const app = express()
    .use(
      createRouter({
        platformUrl: 'https://github.com/example/idp/tree/main/platform',
        reader: {
          readTree: async () =>
            ({
              etag: 'c'.repeat(40),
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
            ownershipEntityRefs: ['group:default/team-orders'],
          }),
        },
        httpAuth: { credentials: async () => ({}) } as any,
        registry: {
          list: async () => [
            { entry: { name: 'web-shop', team: 'team-orders' } },
            { entry: { name: 'billing', team: 'team-billing' } },
          ],
        } as any,
        cache: {
          get: async (key: string) =>
            key === 'approval:web-shop' ? { problems: ['wait'] } : undefined,
        } as any,
      }),
    )
    .use(showError);
  await new Promise<void>(done => {
    server = app.listen(0, '127.0.0.1', done);
  });
});
afterAll(() => new Promise(done => server.close(done)));

async function preview(change: object = {}) {
  const { port } = server.address() as AddressInfo;
  const response = await fetch(`http://127.0.0.1:${port}/preview`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...answers, ...change }),
  });
  return response.json();
}

describe('POST /preview', () => {
  it('shows the golden path and its files', async () => {
    const { recommended, offers } = await preview();
    expect(recommended).toMatch(/^java-microservices-kubernetes@/);
    expect(offers).toHaveLength(1);
    expect(offers[0].files.map((f: any) => f.path)).toContain('idp.yaml');
  });

  it.each([
    [
      'another team',
      { owner: 'group:default/team-billing' },
      'NotAllowedError',
      'not a member',
    ],
    ['missing answers', { language: undefined }, 'InputError', 'language'],
    [
      'a name that Java does not accept',
      { services: [{ name: 'switch' }] },
      'InputError',
      'reserved word',
    ],
  ])('refuses %s', async (_, change, name, message) => {
    expect(await preview(change)).toEqual({
      name,
      message: expect.stringContaining(message),
    });
  });
});

describe('GET /approvals', () => {
  const get = async (project: string) => {
    const { port } = server.address() as AddressInfo;
    return (
      await fetch(`http://127.0.0.1:${port}/approvals/${project}`)
    ).json();
  };

  it('shows the last result', async () => {
    expect(await get('web-shop')).toEqual({ problems: ['wait'] });
    expect(await get('unknown')).toMatchObject({ name: 'NotFoundError' });
  });
});

describe('projects and changes', () => {
  const ask = async (route: string, body?: object) => {
    const { port } = server.address() as AddressInfo;
    const response = await fetch(
      `http://127.0.0.1:${port}${route}`,
      body && {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      },
    );
    return response.json();
  };

  it('lists only the projects of the teams of the user', async () => {
    expect(await ask('/projects')).toEqual([
      { name: 'web-shop', team: 'team-orders' },
    ]);
  });

  it('refuses projects of other teams, unknown ones and wrong input', async () => {
    expect(await ask('/projects/billing')).toMatchObject({
      name: 'NotAllowedError',
    });
    expect(await ask('/projects/unknown')).toMatchObject({
      name: 'NotFoundError',
    });
    expect(
      await ask('/changes/preview', { project: 'web-shop', port: 80 }),
    ).toMatchObject({ name: 'InputError' });
  });
});
