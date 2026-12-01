import { catchError, combineLatest, from, map, Observable, of, shareReplay, switchMap } from "rxjs";

import {
  CollectionAdminService,
  OrganizationUserApiService,
} from "@bitwarden/admin-console/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { CollectionAdminView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { getById } from "@bitwarden/common/platform/misc";
import { UserId } from "@bitwarden/common/types/guid";

import { InternalGroupApiService } from "../../../app/admin-console/organizations/core/services/group/group-api.service";
import { AddEditGroupDetail } from "../../../app/admin-console/organizations/core/views/add-edit-group-detail";
import {
  AccessItemType,
  AccessItemValue,
  AccessItemView,
  convertToPermission,
  convertToSelectionView,
} from "../../../app/admin-console/organizations/shared/components/access-selector/access-selector.models";

/** Access-selector view augmented with the `userId` used to detect the current user. */
export type AccessMemberItemView = AccessItemView & { userId: UserId };

/** The group form shared by the add and edit dialogs (the Angular `GroupFormGroup`). */
export type GroupFormValues = {
  name: string;
  externalId: string | null;
  members: AccessItemValue[];
  collections: AccessItemValue[];
};

export const emptyGroupForm: GroupFormValues = {
  name: "",
  externalId: "",
  members: [],
  collections: [],
};

export type GroupAddEditDeps = {
  accounts: AccountService;
  organizations: OrganizationService;
  collectionAdmin: CollectionAdminService;
  organizationUserApi: OrganizationUserApiService;
  groups: InternalGroupApiService;
  api: ApiService;
  log: LogService;
};

/** Everything the dialog renders once loaded (`GroupAddEditService`'s derived streams). */
export type GroupAddEditState = {
  organization: Organization | undefined;
  collections: AccessItemView[];
  members: AccessMemberItemView[];
  group: AddEditGroupDetail | undefined;
  cannotAddSelfToGroup: boolean;
  canAssignAccessToAnyCollection: boolean;
  /** `loaded$`: the organization resolved. */
  loaded: boolean;
};

/**
 * `GroupAddEditService.mapToAccessItemViews`: collections the user can't assign access to are
 * readonly, and dropped unless the group already has them.
 */
export function mapCollectionsToAccessItems(
  collections: CollectionAdminView[],
  organization: Organization,
  group?: AddEditGroupDetail,
): AccessItemView[] {
  return collections
    .map<AccessItemView>((c) => {
      const accessSelection = group?.collections.find((access) => access.id == c.id) ?? undefined;
      return {
        id: c.id,
        type: AccessItemType.Collection,
        labelName: c.name,
        listName: c.name,
        readonly: !c.canEditGroupAccess(organization),
        readonlyPermission: accessSelection ? convertToPermission(accessSelection) : undefined,
      };
    })
    .filter((item) => !item.readonly || group?.collections.some((access) => access.id == item.id));
}

/**
 * `mapToAccessSelections` (edit dialog): the form value only holds editable collection access,
 * so readonly selections are excluded.
 */
export function mapGroupCollectionsToValues(
  group: AddEditGroupDetail,
  items: AccessItemView[],
): AccessItemValue[] {
  return group.collections
    .filter((selection) => !items.find((item) => item.id == selection.id)?.readonly)
    .map((gc) => ({
      id: gc.id,
      type: AccessItemType.Collection,
      permission: convertToPermission(gc),
    }));
}

/** The form values the edit dialog patches in once the group loads. */
export function groupFormValues(
  group: AddEditGroupDetail,
  collections: AccessItemView[],
): GroupFormValues {
  return {
    name: group.name,
    externalId: group.externalId ?? null,
    members: group.members.map((m) => ({ id: m, type: AccessItemType.Member })),
    collections: mapGroupCollectionsToValues(group, collections),
  };
}

/** `memberAccessItems$`: hides the current user when they may not add themselves. */
export function filterSelfFromMembers(
  members: AccessMemberItemView[],
  restrictGroupAccess: boolean,
  activeUserId: UserId | undefined,
  group: AddEditGroupDetail | undefined,
): AccessMemberItemView[] {
  if (!restrictGroupAccess || activeUserId == null) {
    return members;
  }
  // organizationUserId may be undefined if accessing via a provider
  const organizationUserId = members.find((m) => m.userId === activeUserId)?.id;
  const isAlreadyInGroup = group?.members.some((m) => m === organizationUserId) ?? false;
  if (organizationUserId != null && !isAlreadyInGroup) {
    return members.filter((m) => m.id !== organizationUserId);
  }
  return members;
}

/** The dialog's combined state, reproducing `GroupAddEditService`'s streams. */
export function groupAddEditState$(
  deps: GroupAddEditDeps,
  organizationId: string,
  groupId?: string,
): Observable<GroupAddEditState> {
  const organization$ = deps.accounts.activeAccount$.pipe(
    getUserId,
    switchMap((userId) => deps.organizations.organizations$(userId)),
    getById(organizationId),
    shareReplay({ refCount: true, bufferSize: 1 }),
  );

  const orgCollections$ = deps.accounts.activeAccount$.pipe(
    getUserId,
    switchMap((userId) => deps.collectionAdmin.collectionAdminViews$(organizationId, userId)),
  );

  const orgMembers$ = from(deps.organizationUserApi.getAllMiniUserDetails(organizationId)).pipe(
    map((response) =>
      response.data.map<AccessMemberItemView>((m) => ({
        id: m.id,
        type: AccessItemType.Member,
        email: m.email,
        role: m.type,
        listName: m.name != null && m.name.length > 0 ? `${m.name} (${m.email})` : m.email,
        labelName: m.name != null && m.name.length > 0 ? m.name : m.email,
        status: m.status,
        userId: m.userId as UserId,
      })),
    ),
  );

  const group$: Observable<AddEditGroupDetail | undefined> =
    groupId == null
      ? of(undefined)
      : combineLatest([
          deps.groups.get(organizationId, groupId),
          deps.api.getGroupUsers(organizationId, groupId),
        ]).pipe(
          map(([groupView, users]): AddEditGroupDetail => ({ ...groupView, members: users })),
          catchError((e: unknown) => {
            deps.log.error(e instanceof ErrorResponse ? e.message : String(e));
            return of(undefined);
          }),
          shareReplay({ refCount: true, bufferSize: 1 }),
        );

  return combineLatest([
    organization$,
    orgCollections$,
    orgMembers$,
    group$,
    deps.accounts.activeAccount$,
  ]).pipe(
    map(([organization, collections, members, group, activeAccount]) => {
      const cannotAddSelfToGroup =
        !(organization?.allowAdminAccessToAllCollectionItems ?? false) && group != null;
      return {
        organization,
        collections:
          organization == null ? [] : mapCollectionsToAccessItems(collections, organization, group),
        members: filterSelfFromMembers(
          members,
          cannotAddSelfToGroup,
          activeAccount?.id as UserId | undefined,
          group,
        ),
        group,
        cannotAddSelfToGroup,
        canAssignAccessToAnyCollection: organization?.canAssignAccessToAnyCollection ?? false,
        loaded: organization != null,
      };
    }),
  );
}

/** `GroupAddEditService.save` without the toast. */
export async function saveGroup(
  groups: InternalGroupApiService,
  values: GroupFormValues,
  organizationId: string,
  groupId?: string,
): Promise<void> {
  const groupView: AddEditGroupDetail = {
    id: groupId,
    organizationId,
    name: values.name,
    members: values.members?.map((m) => m.id) ?? [],
    collections: (values.collections ?? []).map((c) => convertToSelectionView(c)),
    externalId: values.externalId ?? undefined,
  };
  await groups.save(groupView);
}
