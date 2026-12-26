import { discoveryApiRef, fetchApiRef } from '@backstage/core-plugin-api';
import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import {
  screen,
  waitForElementToBeRemoved,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ComponentType, useState } from 'react';
import { ChangePreviewField } from './ChangePreviewField';
import { ChangesField, problemOf } from './ChangesField';
import { ProjectToChangeField } from './ProjectToChangeField';
import { ChangePreview, CurrentProject } from './types';

/** Shows one page of the form. The backend always gives the same answer. */
function show(
  Field: ComponentType<any>,
  answer: object,
  formData: Record<string, unknown> = {},
  name = 'value',
) {
  const fetch = jest.fn(async (..._: any[]) => ({
    ok: !('error' in answer),
    status: 'error' in answer ? 400 : 200,
    json: async () => answer,
  }));
  const Form = () => {
    const [value, setValue] = useState(formData[name]);
    return (
      <>
        <Field
          formContext={{ formData }}
          formData={value}
          onChange={setValue}
        />
        <output>{JSON.stringify(value) ?? 'nothing'}</output>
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
const value = () => {
  const text = screen.getByRole('status').textContent!;
  return text === 'nothing' ? undefined : JSON.parse(text);
};
async function choose(label: string, option: string) {
  await userEvent.click(await screen.findByLabelText(label));
  await userEvent.click(await screen.findByRole('option', { name: option }));
}

describe('ProjectToChangeField', () => {
  const projects = [{ name: 'web-shop', team: 'team-orders' }];

  it('offers the projects of the teams', async () => {
    show(ProjectToChangeField, projects);
    await choose('Project *', 'web-shop (team-orders)');
    expect(value()).toBe('web-shop');
  });

  it('keeps a project from a link only when it is allowed', async () => {
    show(ProjectToChangeField, projects, { value: 'billing' });
    await screen.findByLabelText('Project *');
    expect(value()).toBeUndefined();
  });

  it('says when there is no project', async () => {
    show(ProjectToChangeField, []);
    expect(await screen.findByText(/no project yet/)).toBeInTheDocument();
  });
});

describe('ChangesField', () => {
  const current: CurrentProject = {
    name: 'web-shop',
    goldenPath: { id: 'java@1.0.0', title: 'Java microservices' },
    options: [
      { name: 'discovery', value: 'none', allowed: ['none', 'consul'] },
    ],
    services: [
      { name: 'cart', database: false },
      { name: 'stock', database: true },
    ],
    canAddServices: true,
    canAddDatabases: true,
  };

  it('has only what is different in its value', async () => {
    show(ChangesField, current, { project: 'web-shop' });
    await choose('Service discovery', 'Consul');
    expect(screen.getByText('Now: None')).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('Database for cart'));
    expect(screen.getByLabelText('Database for stock')).toBeDisabled();
    await userEvent.click(
      screen.getByRole('button', { name: 'Add a service' }),
    );
    await userEvent.type(screen.getByLabelText('New service'), 'mail');
    expect(value()).toEqual({
      project: 'web-shop',
      options: { discovery: 'consul' },
      newDatabases: ['cart'],
      newServices: [{ name: 'mail' }],
    });
    expect(problemOf(value())).toBeUndefined();

    // The same choice as before is no change.
    await choose('Service discovery', 'None');
    await userEvent.click(screen.getByLabelText('Database for cart'));
    await userEvent.click(
      screen.getByRole('button', { name: 'Remove new service mail' }),
    );
    expect(problemOf(value())).toContain('Nothing is different yet');
  }, 20_000); // several clicks: slow on a busy computer

  it('drops the answers for another project', async () => {
    show(ChangesField, current, {
      project: 'web-shop',
      value: { project: 'billing', port: 18101 },
    });
    await screen.findByText(/Java microservices/);
    expect(value()).toEqual({ project: 'web-shop' });
  });

  it('shows only the port of a monolith', async () => {
    show(
      ChangesField,
      {
        ...current,
        options: [],
        canAddServices: false,
        canAddDatabases: false,
        port: 18101,
      },
      { project: 'billing' },
    );
    const port = await screen.findByLabelText('Port');
    expect(port).toHaveValue(18101);
    expect(screen.queryByText('Services')).not.toBeInTheDocument();
    await userEvent.type(port, '{backspace}2');
    expect(value().port).toBe(18102);
  });

  it('refuses a wrong name of a service', () => {
    const change = { project: 'web-shop', newServices: [{ name: 'My Shop' }] };
    expect(problemOf(change)).toContain('lowercase');
  });
});

describe('ChangePreviewField', () => {
  const preview: ChangePreview = {
    id: 'abc',
    summary: ['discovery: none -> consul'],
    files: [
      { path: 'Client.java', action: 'add', content: 'class Client {}' },
      { path: 'pom.xml', action: 'update', content: 'new', diff: '+ consul' },
      { path: 'password.yaml', action: 'add' },
      { path: 'old.yaml', action: 'remove' },
    ],
    byHand: [{ path: 'cart.yaml', reason: 'edited', diff: '+ by hand' }],
    problems: ['needs a memory limit'],
    memory: { before: 1024, after: 1280 },
  };
  const formData = { changes: { project: 'web-shop' } };

  it('shows every file, and what to do by hand', async () => {
    const fetch = show(ChangePreviewField, preview, formData);
    expect(
      await screen.findByText('discovery: none -> consul'),
    ).toBeInTheDocument();
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual(formData.changes);
    expect(value()).toBe('abc');
    expect(
      screen.getByText('memory: up to 1.25 GiB, before 1 GiB'),
    ).toBeInTheDocument();
    expect(screen.getByText('New files (2)')).toBeInTheDocument();
    expect(screen.getByText('Removed files (1)')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('memory limit');

    const see = async (name: string, text: string) => {
      await userEvent.click(screen.getByRole('button', { name }));
      const dialog = await screen.findByRole('dialog');
      expect(dialog).toHaveTextContent(text);
      await userEvent.click(
        within(dialog).getByRole('button', { name: 'Close' }),
      );
      await waitForElementToBeRemoved(dialog);
    };
    await see('pom.xml', '+ consul');
    await see('cart.yaml', '+ by hand');
    await see('password.yaml', 'Encrypted');
  }, 20_000); // several clicks: slow on a busy computer

  it('stops the form on a problem', async () => {
    show(
      ChangePreviewField,
      { error: { message: 'it has an open change' } },
      formData,
    );
    expect(
      await screen.findByText('it has an open change'),
    ).toBeInTheDocument();
    expect(value()).toBeUndefined();
  });
});
