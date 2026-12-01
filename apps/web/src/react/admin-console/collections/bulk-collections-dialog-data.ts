import { combineLatest, from, map, Observable, of, switchMap } from "rxjs";

import {
  CollectionAdminService,
  OrganizationUserApiService,
} from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import {
  CollectionAdminView,
  CollectionView,
} from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";

import { GroupApiService } from "../../../app/admin-console/organizations/core/services/group/group-api.service";
import { GroupView } from "../../../app/admin-console/organizations/core/views/group.view";
import {
  AccessItemType,
  AccessItemValue,
  AccessItemView,
  convertToSelectionView,
  mapGroupToAccessItemView,
  mapUserToAccessItemView,
} from "../../../app/admin-console/organizations/shared/components/access-selector/access-selector.models";

import { mapToAccessSelections } from "./collection-dialog-data";

export interface BulkCollectionsDialogParams {
  organizationId: string;
  collections: CollectionView[];
}

export const BulkCollectionsDialogResult = Object.freeze({
  Saved: "saved",
  Canceled: "canceled",
} as const);
export type BulkCollectionsDialogResult =
  (typeof BulkCollectionsDialogResult)[keyof typeof BulkCollectionsDialogResult];

export type BulkCollectionsDialogDeps = {
  accounts: AccountService;
  organizations: OrganizationService;
  collectionAdmin: CollectionAdminService;
  organizationUserApi: OrganizationUserApiService;
  groups: GroupApiService;
};

/** Everything the bulk dialog renders once loaded (`formData$` + `organization$`). */
export type BulkCollectionsDialogState = {
  organization: Organization | undefined;
  accessItems: AccessItemView[];
  /** The access pre-populated into the selector (`sharedAccess` of the selected collections). */
  initialAccess: AccessItemValue[];
};

/**
 * The access to pre-populate for the selected collections. One collection uses its own access;
 * several only pre-populate when they all share the exact same access, otherwise empty.
 */
export function sharedAccess(collections: CollectionAdminView[]): AccessItemValue[] {
  if (collections.length === 0) {
    return [];
  }
  const [first, ...rest] = collections.map((c) => mapToAccessSelections(c));
  return rest.every((access) => accessEquals(first, access)) ? first : [];
}

export function accessEquals(a: AccessItemValue[], b: AccessItemValue[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  const key = (value: AccessItemValue) => `${value.type}:${value.id}:${value.permission}`;
  const bKeys = new Set(b.map(key));
  return a.every((value) => bKeys.has(key(value)));
}

/** `submit`'s request: members and groups as selection views. */
export function splitAccess(access: AccessItemValue[] | null | undefined) {
  const values = access ?? [];
  return {
    users: values.filter((v) => v.type === AccessItemType.Member).map(convertToSelectionView),
    groups: values.filter((v) => v.type === AccessItemType.Group).map(convertToSelectionView),
  };
}

/** `organization$`: the org by id for the active user. */
export function bulkDialogOrganization$(
  deps: Pick<BulkCollectionsDialogDeps, "accounts" | "organizations">,
  organizationId: string,
): Observable<Organization | undefined> {
  return deps.accounts.activeAccount$.pipe(
    getUserId,
    switchMap((userId) => deps.organizations.organizations$(userId)),
    map((orgs) => orgs.find((o) => o.id === organizationId)),
  );
}

/** The component's `formData$` / `accessItems$` / pre-population, as one state stream. */
export function bulkCollectionsDialogState$(
  deps: BulkCollectionsDialogDeps,
  organizationId: string,
  selectedCollectionIds: string[],
): Observable<BulkCollectionsDialogState> {
  const userId$ = deps.accounts.activeAccount$.pipe(getUserId);
  const organization$ = bulkDialogOrganization$(deps, organizationId);
  const groups$ = organization$.pipe(
    switchMap((organization) =>
      organization == null || !organization.useGroups
        ? of([] as GroupView[])
        : from(deps.groups.getAll(organization.id)),
    ),
  );
  const collections$ = userId$.pipe(
    switchMap((userId) =>
      deps.collectionAdmin.collectionAdminViews$(organizationId as never, userId),
    ),
  );
  const users$ = from(deps.organizationUserApi.getAllMiniUserDetails(organizationId));
  const selectedIds = new Set(selectedCollectionIds);

  return combineLatest([organization$, collections$, groups$, users$]).pipe(
    map(([organization, collections, groups, users]) => ({
      organization,
      accessItems: [
        ...groups.map(mapGroupToAccessItemView),
        ...users.data.map(mapUserToAccessItemView),
      ],
      initialAccess: sharedAccess(collections.filter((c) => selectedIds.has(c.id))),
    })),
  );
}
