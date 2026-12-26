import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { catalogEntityDeletePermission } from '@backstage/plugin-catalog-common/alpha';
import { catalogEntityReadPermission } from '@backstage/plugin-catalog-common/alpha';
import {
  kubernetesProxyPermission,
  kubernetesResourcesReadPermission,
} from '@backstage/plugin-kubernetes-common';
import { taskCreatePermission } from '@backstage/plugin-scaffolder-common/alpha';
import {
  templateParameterReadPermission,
  templateStepReadPermission,
} from '@backstage/plugin-scaffolder-common/alpha';
import { IdpPermissionPolicy } from './permissionPolicy';

// The policy only calls getUserInfo(); credentials are passed through untouched.
const userWith = (ownershipEntityRefs: string[]) => ({
  policy: new IdpPermissionPolicy({
    getUserInfo: async () => ({
      userEntityRef: 'user:default/someone',
      ownershipEntityRefs,
    }),
  } as any),
  user: { credentials: {}, info: {} } as any,
});

describe('IdpPermissionPolicy', () => {
  it('denies requests without a user', async () => {
    const { policy } = userWith([]);
    const r = await policy.handle({ permission: catalogEntityReadPermission });
    expect(r.result).toBe(AuthorizeResult.DENY);
  });

  it('allows everything for platform-team members', async () => {
    const { policy, user } = userWith([
      'user:default/someone',
      'group:default/platform-team',
    ]);
    for (const permission of [
      catalogEntityDeletePermission,
      templateParameterReadPermission,
      templateStepReadPermission,
      taskCreatePermission,
      kubernetesProxyPermission,
    ]) {
      const r = await policy.handle({ permission }, user);
      expect(r.result).toBe(AuthorizeResult.ALLOW);
    }
  });

  it('lets regular users delete only entities they own', async () => {
    const { policy, user } = userWith([
      'user:default/someone',
      'group:default/team-orders',
    ]);
    const r: any = await policy.handle(
      { permission: catalogEntityDeletePermission },
      user,
    );
    expect(r.result).toBe(AuthorizeResult.CONDITIONAL);
    expect(r.resourceType).toBe('catalog-entity');
    expect(r.conditions).toEqual({
      rule: 'IS_ENTITY_OWNER',
      resourceType: 'catalog-entity',
      params: {
        claims: ['user:default/someone', 'group:default/team-orders'],
      },
    });
  });

  it('hides infra-tagged templates from regular users', async () => {
    const { policy, user } = userWith(['user:default/someone']);
    for (const permission of [
      templateParameterReadPermission,
      templateStepReadPermission,
    ]) {
      const r: any = await policy.handle({ permission }, user);
      expect(r.result).toBe(AuthorizeResult.CONDITIONAL);
      expect(r.resourceType).toBe('scaffolder-template');
      expect(r.conditions).toEqual({
        not: {
          rule: 'HAS_TAG',
          resourceType: 'scaffolder-template',
          params: { tag: 'infra' },
        },
      });
    }
  });

  it('keeps direct requests to the cluster from regular users', async () => {
    const { policy, user } = userWith(['group:default/team-orders']);
    const r = await policy.handle(
      { permission: kubernetesProxyPermission },
      user,
    );
    expect(r.result).toBe(AuthorizeResult.DENY);
  });

  it('allows other actions for regular users', async () => {
    const { policy, user } = userWith(['user:default/someone']);
    for (const permission of [
      catalogEntityReadPermission,
      taskCreatePermission,
      kubernetesResourcesReadPermission,
    ]) {
      const r = await policy.handle({ permission }, user);
      expect(r.result).toBe(AuthorizeResult.ALLOW);
    }
  });
});
