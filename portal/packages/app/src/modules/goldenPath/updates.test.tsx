import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { show, value } from './__testUtils__/testForm';
import { ChangePreview, ProjectUpdate } from './types';
import { UpdatesField } from './UpdatesField';

const change = (id: string, more: Partial<ChangePreview> = {}) => ({
  id,
  summary: ['javaVersion: 21 -> 25'],
  files: [
    { path: 'idp.lock', action: 'update' as const },
    { path: 'pom.xml', action: 'update' as const, diff: '@@\n-21\n+25' },
  ],
  byHand: [],
  problems: [],
  memory: { before: 512, after: 512 },
  ...more,
});
const answer: ProjectUpdate[] = [
  { name: 'shop', team: 'team-a', state: 'needed', change: change('1') },
  {
    name: 'bank',
    team: 'team-b',
    state: 'needed',
    change: change('2', {
      byHand: [{ path: 'Dockerfile', reason: 'edited', diff: '+ x' }],
    }),
  },
  { name: 'help-desk', team: 'team-a', state: 'current' },
  { name: 'web', team: 'team-a', state: 'open', url: 'https://pr/1' },
  { name: 'old', team: 'team-a', state: 'problem', message: 'has not joined' },
];

it('chooses every project that needs the update', async () => {
  const fetch = show(UpdatesField, answer, { value: {} });
  expect(await screen.findByText('2 projects can be updated')).toBeVisible();
  expect(fetch.mock.calls[0][0]).toContain('/updates');
  expect(value()).toEqual({ shop: '1', bank: '2' });
  expect(
    screen.getByText(
      'javaVersion: 21 -> 25 · 1 file · 1 file to change by hand',
    ),
  ).toBeVisible();
  expect(screen.getByText('Up to date: help-desk')).toBeVisible();
  expect(screen.getByRole('link')).toHaveAttribute('href', 'https://pr/1');
  expect(screen.getByText('old: has not joined')).toBeVisible();
});

it('shows the changes of a project, and leaves one out', async () => {
  show(UpdatesField, answer);
  await userEvent.click(await screen.findByLabelText('Changes of bank'));
  const bank = within(screen.getByRole('region', { name: 'bank' }));
  expect(bank.getByText(/your team edited it/)).toBeVisible();
  await userEvent.click(screen.getByLabelText('bank (team-b)'));
  expect(value()).toEqual({ shop: '1' });
  await userEvent.click(screen.getByLabelText('shop (team-a)'));
  expect(value()).toEqual({});
}, 20_000); // several clicks: slow on a busy computer

it('keeps the choice after "Back", with the newest preview', async () => {
  show(UpdatesField, answer, { value: { bank: 'old id', gone: '3' } });
  await screen.findByText('2 projects can be updated');
  expect(value()).toEqual({ bank: '2' });
});

it('chooses nothing when nothing needs an update', async () => {
  show(UpdatesField, [answer[2]]);
  expect(await screen.findByText('Nothing to update now')).toBeVisible();
  expect(value()).toEqual({});
});
