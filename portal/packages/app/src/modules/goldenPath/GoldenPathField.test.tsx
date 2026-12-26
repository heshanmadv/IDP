import { discoveryApiRef, fetchApiRef } from '@backstage/core-plugin-api';
import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { GoldenPathField } from './GoldenPathField';
import { Offer, Preview } from './types';

const offer = (id: string, title: string): Offer => ({
  id,
  title,
  description: 'Several services',
  fits: {
    language: 'java',
    architecture: 'microservices',
    target: 'kubernetes',
  },
  options: { registry: 'ghcr', discovery: 'consul' },
  changes: [{ option: 'discovery', from: 'none', to: 'consul' }],
  includes: [{ name: 'consul', description: 'Services find each other' }],
  required: ['image-scan'],
  memory: 1280,
  files: [
    { path: 'idp.yaml', content: 'kind: Project', owner: 'team' },
    { path: 'cart-password.yaml', owner: 'platform' },
  ],
});
const first = offer('first@1.0.0', 'First path');
const second = offer('second@1.0.0', 'Second path');

async function show(status: number, answer: object, earlier?: string) {
  const fetch = jest.fn(async (..._: any[]) => ({
    ok: status === 200,
    status,
    json: async () => answer,
  }));
  const Form = () => {
    const [value, setValue] = useState(earlier);
    const props: any = {
      formContext: { formData: { name: 'web-shop', goldenPath: value } },
      formData: value,
      onChange: setValue,
    };
    return (
      <>
        <GoldenPathField {...props} />
        <output>{value ?? 'nothing'}</output>
      </>
    );
  };
  renderInTestApp(
    <TestApiProvider
      apis={[
        [discoveryApiRef, { getBaseUrl: async () => 'http://portal/api' }],
        [fetchApiRef, { fetch } as any],
      ]}
    >
      <Form />
    </TestApiProvider>,
  );
  return fetch;
}

const preview = (change: Partial<Preview>): Preview => ({
  recommended: first.id,
  offers: [first],
  notSuitable: [],
  ...change,
});

describe('GoldenPathField', () => {
  it('explains the golden path and chooses it', async () => {
    const fetch = await show(
      200,
      preview({ notSuitable: [{ title: 'VM path', reasons: ['it is a VM'] }] }),
    );
    expect(await screen.findByText('First path')).toBeInTheDocument();
    expect(screen.getByText('discovery: consul')).toBeInTheDocument();
    expect(screen.getByText('registry: ghcr')).toBeInTheDocument();
    expect(screen.getByText('Services find each other')).toBeInTheDocument();
    expect(screen.getByText(/image scan, and an approval/)).toBeInTheDocument();
    expect(screen.getByText(/1.25 GiB/)).toBeInTheDocument();
    expect(screen.getByText('VM path: it is a VM')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(first.id);
    // Asked once, and not again after choosing.
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
      name: 'web-shop',
    });
  });

  it('shows a file, but no passwords', async () => {
    await show(200, preview({}));
    await userEvent.click(await screen.findByText('2 files will be created'));
    await userEvent.click(screen.getByRole('button', { name: 'idp.yaml' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(
      'kind: Project',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await userEvent.click(
      await screen.findByRole('button', { name: 'cart-password.yaml' }),
    );
    expect(await screen.findByRole('dialog')).toHaveTextContent('Encrypted');
  }, 20_000); // several clicks: slow on a busy computer

  it('lets the developer decide on a tie', async () => {
    await show(
      200,
      preview({ recommended: undefined, offers: [first, second] }),
    );
    expect(await screen.findByText(/2 golden paths fit/)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('nothing');
    await userEvent.click(screen.getByLabelText('Second path'));
    expect(screen.getByRole('status')).toHaveTextContent(second.id);
    expect(
      screen.getByRole('heading', { name: 'Second path' }),
    ).toBeInTheDocument();
  });

  it('keeps an earlier choice only while it fits', async () => {
    await show(200, preview({ offers: [first, second] }), second.id);
    await screen.findByText(/2 golden paths fit/);
    expect(screen.getByRole('status')).toHaveTextContent(second.id);
  });

  it.each([
    ['a problem', 400, { error: { message: 'name is too long' } }, /too long/],
    [
      'no match',
      200,
      preview({ recommended: undefined, offers: [] }),
      /No golden path fits/,
    ],
  ])('stops the form on %s', async (_, status, answer, text) => {
    await show(status, answer, first.id);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('nothing');
  });
});
