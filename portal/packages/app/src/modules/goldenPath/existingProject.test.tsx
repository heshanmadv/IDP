import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AdoptionPreviewField } from './ChangePreviewField';
import { ExistingProjectField, problemOf } from './ExistingProjectField';
import { choose, show, value } from './__testUtils__/testForm';
import { ChangePreview, FoundProject } from './types';

const monitoring = {
  name: 'monitoring',
  value: 'basic',
  allowed: ['none', 'basic', 'full'],
};
const found: FoundProject = {
  javaVersion: 11,
  springBoot: '2.7.18',
  services: [
    { path: '.', name: 'app', database: true, port: 9090 },
    { path: 'stock', name: 'stock', database: false, port: 8080 },
  ],
  existing: [{ title: 'Dockerfile', note: 'stays.', paths: ['Dockerfile'] }],
  goldenPaths: [
    {
      id: 'java-kubernetes@1.0.0',
      title: 'Java on Kubernetes',
      description: 'For Argo CD',
      fits: {
        language: 'java',
        architecture: 'microservices',
        target: 'kubernetes',
      },
      options: [
        { name: 'discovery', value: 'none', allowed: ['none'] },
        monitoring,
      ],
      canAddDatabases: true,
    },
    {
      id: 'java-vm@1.0.0',
      title: 'Java on a VM',
      description: 'For Docker Compose',
      fits: { language: 'java', architecture: 'monolith', target: 'vm' },
      options: [monitoring],
      canAddDatabases: false,
    },
  ],
};
const page1 = { repository: 'old-shop', owner: 'group:default/team-orders' };

describe('ExistingProjectField', () => {
  it('shows what was found, and starts with the suggestion', async () => {
    const fetch = show(ExistingProjectField, found, page1);
    expect(
      await screen.findByText('Spring Boot 2.7.18, Java 11, 2 applications'),
    ).toBeInTheDocument();
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual(page1);
    expect(screen.getByText('Dockerfile (Dockerfile): stays.')).toBeVisible();
    // Only one choice is no choice.
    expect(screen.queryByLabelText('Service discovery')).toBeNull();
    expect(value()).toEqual({
      ...page1,
      goldenPath: 'java-kubernetes@1.0.0',
      options: { discovery: 'none', monitoring: 'basic' },
      services: [
        { path: '.', name: 'app', database: true },
        { path: 'stock', name: 'stock', database: false },
      ],
    });
    expect(problemOf(value())).toBeUndefined();
  });

  it('can be corrected', async () => {
    show(ExistingProjectField, found, page1);
    await choose('Monitoring', 'Full');
    await userEvent.click(screen.getByLabelText('stock'));
    await userEvent.type(screen.getByLabelText('Service name'), '-web');
    expect(value()).toMatchObject({
      options: { monitoring: 'full' },
      services: [{ path: '.', name: 'app-web' }],
    });

    await choose('Golden path', 'Java on a VM');
    expect(screen.getByLabelText('Port')).toHaveValue(9090);
    expect(screen.queryByLabelText('New PostgreSQL database')).toBeNull();
    expect(value()).toMatchObject({ goldenPath: 'java-vm@1.0.0', port: 9090 });
  }, 20_000); // several clicks: slow on a busy computer

  it('drops the answers for another repository', async () => {
    show(ExistingProjectField, found, {
      ...page1,
      value: { ...page1, repository: 'other', goldenPath: 'x' },
    });
    await screen.findByText('Found in the repository');
    expect(value()).toMatchObject({
      repository: 'old-shop',
      goldenPath: 'java-kubernetes@1.0.0',
    });
  });

  it('stops the form when the project cannot join', async () => {
    show(
      ExistingProjectField,
      { error: { message: 'this project uses Gradle' } },
      { ...page1, value: { ...page1, goldenPath: 'x' } },
    );
    expect(
      await screen.findByText('this project uses Gradle'),
    ).toBeInTheDocument();
    expect(value()).toBeUndefined();
  });

  it('needs different and correct names', () => {
    const adoption = (...names: string[]) => ({
      ...page1,
      goldenPath: 'x',
      options: {},
      services: names.map((name, i) => ({ path: `${i}`, name })),
    });
    expect(problemOf(adoption())).toContain('at least one');
    expect(problemOf(adoption('My App'))).toContain('lowercase');
    expect(problemOf(adoption('app', 'app'))).toContain('same name');
  });
});

it('shows what the team must do before the merge', async () => {
  const preview: ChangePreview = {
    id: 'abc',
    summary: ['golden path: Java on Kubernetes'],
    files: [{ path: 'idp.yaml', action: 'add', content: 'a: 1' }],
    byHand: [{ path: 'catalog-info.yaml', reason: 'existing', diff: '+ a' }],
    todo: [
      { title: 'add actuator', file: 'pom.xml', snippet: '<dependency/>' },
    ],
    notes: ['written for Java 11'],
    problems: [],
    memory: { before: 0, after: 512 },
  };
  const adoption = { ...page1, goldenPath: 'x' };
  const fetch = show(AdoptionPreviewField, preview, { adoption });
  expect(await screen.findByLabelText('Before you merge')).toHaveTextContent(
    'add actuator (pom.xml)',
  );
  expect(fetch.mock.calls[0]).toEqual([
    expect.stringContaining('/existing/preview'),
    expect.objectContaining({ body: JSON.stringify(adoption) }),
  ]);
  expect(screen.getByText('memory: up to 512 MiB')).toBeInTheDocument();
  expect(screen.getByText('written for Java 11')).toBeInTheDocument();
  expect(screen.getByText(/yours stays/)).toBeInTheDocument();
  expect(value()).toBe('abc');
});
