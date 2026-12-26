import { discoveryApiRef, fetchApiRef } from '@backstage/core-plugin-api';
import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ComponentType, useState } from 'react';

/** Shows one page of the form. The backend always gives the same answer. */
export function show(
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
export const value = () => {
  const text = screen.getByRole('status').textContent!;
  return text === 'nothing' ? undefined : JSON.parse(text);
};
export async function choose(label: string, option: string) {
  await userEvent.click(await screen.findByLabelText(label));
  await userEvent.click(await screen.findByRole('option', { name: option }));
}
