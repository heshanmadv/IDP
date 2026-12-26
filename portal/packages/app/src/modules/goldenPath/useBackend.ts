import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { useCallback } from 'react';

/** Asks our plugin "golden-path" in the backend. A body makes it a POST. */
export function useBackend() {
  const discoveryApi = useApi(discoveryApiRef);
  const { fetch } = useApi(fetchApiRef);
  return useCallback(
    async <T>(path: string, body?: string): Promise<T> => {
      const response = await fetch(
        `${await discoveryApi.getBaseUrl('golden-path')}${path}`,
        body === undefined
          ? undefined
          : {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body,
            },
      );
      const result = await response.json().catch(() => undefined);
      if (!response.ok || !result) {
        throw new Error(
          result?.error?.message ?? `The portal answered ${response.status}`,
        );
      }
      return result;
    },
    [discoveryApi, fetch],
  );
}
