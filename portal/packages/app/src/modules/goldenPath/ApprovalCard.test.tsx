import { discoveryApiRef, fetchApiRef } from '@backstage/core-plugin-api';
import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { EntityProvider } from '@backstage/plugin-catalog-react';
import { screen } from '@testing-library/react';
import { ApprovalCard } from './ApprovalCard';

const entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name: 'web-shop-cart',
    annotations: {
      'github.com/project-slug': 'Adaptive-idp/web-shop',
      'idp.io/golden-path': 'java-microservices-kubernetes@1.2.0',
    },
  },
};
const approval = {
  commit: 'b'.repeat(40),
  approvedCommit: 'b'.repeat(40),
  problems: [],
  checkedAt: '2026-12-25T10:00:00Z',
};

function show(status: number, answer?: object) {
  const fetch = jest.fn(async (_url: string) => ({
    ok: status === 200,
    status,
    json: async () => answer,
  }));
  renderInTestApp(
    <TestApiProvider
      apis={[
        [discoveryApiRef, { getBaseUrl: async () => 'http://portal/api' }],
        [fetchApiRef, { fetch } as any],
      ]}
    >
      <EntityProvider entity={entity}>
        <ApprovalCard />
      </EntityProvider>
    </TestApiProvider>,
  );
  return fetch;
}

describe('ApprovalCard', () => {
  it('shows an approved version', async () => {
    const fetch = show(200, approval);
    expect(await screen.findByText(/is approved/)).toBeInTheDocument();
    expect(
      screen.getByText('java-microservices-kubernetes@1.2.0'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /bbbbbbb/ })).toHaveAttribute(
      'href',
      `https://github.com/Adaptive-idp/web-shop/commit/${approval.commit}`,
    );
    expect(fetch).toHaveBeenCalledWith('http://portal/api/approvals/web-shop');
    expect(
      screen.getByRole('link', { name: 'Change this project' }),
    ).toHaveAttribute(
      'href',
      '/create/templates/default/change-project?formData=%7B%22project%22%3A%22web-shop%22%7D',
    );
  });

  it('shows why a version is not deployed', async () => {
    show(200, {
      ...approval,
      approvedCommit: 'a'.repeat(40),
      problems: ['protected file was changed'],
    });
    expect(
      await screen.findByText('protected file was changed'),
    ).toBeInTheDocument();
    expect(screen.getByText(/is not deployed/)).toBeInTheDocument();
    expect(screen.getByText(/keeps running/)).toBeInTheDocument();
  });

  it('explains a project without a result', async () => {
    show(404);
    expect(await screen.findByText(/No result yet/)).toBeInTheDocument();
  });
});
