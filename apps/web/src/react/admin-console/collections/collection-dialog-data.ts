import { combineLatest, from, map, Observable, of, shareReplay, switchMap } from "rxjs";

import {
  CollectionAdminService,
  CollectionService,
  OrganizationUserApiService,
  OrganizationUserUserMiniResponse,
} from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import {
  Collection,
  CollectionAdminView,
  CollectionView,
} from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { CollectionId, OrganizationId } from "@bitwarden/common/types/guid";

import { GroupApiService } from "../../../app/admin-console/organizations/core/services/group/group-api.service";
import { GroupView } from "../../../app/admin-console/organizations/core/views/group.view";
import {
  AccessItemType,
  AccessItemValue,
  AccessItemView,
  CollectionPermission,
  convertToPermission,
  convertToSelectionView,
} from "../../../app/admin-console/organizations/shared/components/access-selector/access-selector.models";

/** The collection dialog's form (`CollectionDialogComponent.formGroup`). */
export type CollectionFormValues = {
  name: string;
  /** `""` in add mode; the collection's value (possibly undefined) once an edit patches it. */
  externalId: string | undefined;
  parent: string | undefined;
  access: AccessItemValue[];
  selectedOrg: OrganizationId;
};

export type CollectionDialogDeps = {
  accounts: AccountService;
  organizations: OrganizationService;
  collectionAdmin: CollectionAdminService;
  collections: CollectionService;
  organizationUserApi: OrganizationUserApiService;
  groups: GroupApiService;
  i18n: I18nService;
};

/** Everything the dialog renders for the selected organization. */
export type CollectionDialogState = {
  organization: Organization | undefined;
  collection: CollectionAdminView | undefined;
  allCollections: CollectionAdminView[];
  accessItems: AccessItemView[];
  nestOptions: CollectionView[];
  deletedParentName: string | undefined;
  /** The value patched into the form once the organization resolves. */
  initialValues: Pick<CollectionFormValues, "name" | "externalId" | "parent" | "access"> | null;
};

export function parseName(collection: Pick<CollectionView, "name">) {
  const nameParts = collection.name.split("/");
  const name = nameParts[nameParts.length - 1];
  const parent = nameParts.length > 1 ? nameParts.slice(0, -1).join("/") : undefined;
  return { name, parent };
}

export function mapToAccessSelections(
  collection: CollectionAdminView | undefined,
): AccessItemValue[] {
  if (collection === undefined) {
    return [];
  }
  return ([] as AccessItemValue[]).concat(
    collection.groups.map<AccessItemValue>((selection) => ({
      id: selection.id,
      type: AccessItemType.Group,
      permission: convertToPermission(selection),
    })),
    collection.users.map<AccessItemValue>((selection) => ({
      id: selection.id,
      type: AccessItemType.Member,
      permission: convertToPermission(selection),
    })),
  );
}

/** `validateCanManagePermission`: at least one grant must have Manage. */
export function hasManagePermission(access: AccessItemValue[] | null | undefined): boolean {
  return (access ?? []).some((a) => a.permission === CollectionPermission.Manage);
}

export function mapGroupToAccessItemView(
  group: GroupView,
  collection: CollectionAdminView | undefined,
): AccessItemView {
  return {
    id: group.id,
    type: AccessItemType.Group,
    listName: group.name,
    labelName: group.name,
    readonly: false,
    readonlyPermission:
      collection != null
        ? convertToPermission(collection.groups.find((g) => g.id === group.id))
        : undefined,
  };
}

export function mapUserToAccessItemView(
  user: OrganizationUserUserMiniResponse,
  collection: CollectionAdminView | undefined,
): AccessItemView {
  return {
    id: user.id,
    type: AccessItemType.Member,
    email: user.email,
    role: user.type,
    listName: user.name?.length > 0 ? `${user.name} (${user.email})` : user.email,
    labelName: user.name ?? user.email,
    status: user.status,
    readonly: false,
    readonlyPermission:
      collection != null
        ? convertToPermission(collection.users.find((u) => u.id === user.id))
        : undefined,
  };
}

/** `nestOptionsState$`: parent options, plus the deleted-parent placeholder. */
export function nestOptionsState(
  allCollections: CollectionAdminView[],
  collection: CollectionAdminView | undefined,
  organization: Organization | undefined,
  collectionId: string | undefined,
  limitNestedCollections: boolean,
  i18n: I18nService,
): { nestOptions: CollectionView[]; deletedParentName: string | undefined } {
  const available = limitNestedCollections
    ? allCollections.filter((c) => c.manage)
    : allCollections.slice();
  let nestOptions: CollectionView[] = available.sort(Utils.getSortFunction(i18n, "name"));
  let deletedParentName: string | undefined = undefined;

  if (collection) {
    nestOptions = nestOptions.filter((c) => c.id !== collectionId);
    const { parent: parentName } = parseName(collection);
    if (parentName !== undefined) {
      if (
        organization?.canViewAllCollections &&
        !allCollections.find((c) => c.name === parentName)
      ) {
        deletedParentName = parentName;
      } else if (!nestOptions.find((c) => c.name === parentName)) {
        nestOptions = [{ name: parentName } as CollectionView, ...nestOptions];
      }
    }
  }
  return { nestOptions, deletedParentName };
}

/** `ngOnInit`'s patch: the collection's values, or the add defaults (parent, self as Manage). */
export function initialFormValues(
  organization: Organization,
  collection: CollectionAdminView | undefined,
  allCollections: CollectionAdminView[],
  users: OrganizationUserUserMiniResponse[],
  parentCollectionId: string | undefined,
  limitNestedCollections: boolean,
): CollectionDialogState["initialValues"] {
  if (collection) {
    const { name, parent } = parseName(collection);
    return {
      name,
      externalId: collection.externalId,
      parent,
      access: mapToAccessSelections(collection),
    };
  }
  const nestOptions = limitNestedCollections
    ? allCollections.filter((c) => c.manage)
    : allCollections;
  const parent = nestOptions.find((c) => c.id === parentCollectionId);
  const currentOrgUserId = users.find((u) => u.userId === organization.userId)?.id;
  return {
    name: "",
    externalId: "",
    parent: parent?.name ?? undefined,
    access:
      currentOrgUserId !== undefined
        ? [
            {
              id: currentOrgUserId,
              type: AccessItemType.Member,
              permission: CollectionPermission.Manage,
            },
          ]
        : [],
  };
}

/** `organizations$`: orgs the user may create collections in, sorted by name. */
export function creatableOrganizations$(
  deps: Pick<CollectionDialogDeps, "accounts" | "organizations" | "i18n">,
): Observable<Organization[]> {
  return deps.accounts.activeAccount$.pipe(
    getUserId,
    switchMap((userId) => deps.organizations.organizations$(userId)),
    map((orgs) =>
      orgs
        .filter((o) => o.canCreateNewCollections && !o.isProviderUser)
        .sort(Utils.getSortFunction(deps.i18n, "name")),
    ),
  );
}

/**
 * `freeOrgCollectionLimitValidator`: true when the org (looked up among the creatable orgs) has
 * as many encrypted collections as `maxCollections`.
 */
export function reachedCollectionLimit(
  orgId: string | undefined,
  organizations: Organization[],
  collections: Collection[],
): boolean {
  if (!orgId) {
    return false;
  }
  const organization = organizations.find((o) => o.id === orgId);
  if (!organization) {
    return false;
  }
  const count = collections.filter((c) => c.organizationId === organization.id).length;
  return organization.maxCollections === count;
}

/** Inputs to the limit check: creatable orgs and the user's encrypted collections. */
export function collectionLimitInputs$(
  deps: CollectionDialogDeps,
): Observable<{ organizations: Organization[]; collections: Collection[] }> {
  return combineLatest({
    organizations: creatableOrganizations$(deps),
    collections: deps.accounts.activeAccount$.pipe(
      getUserId,
      switchMap((userId) => deps.collections.encryptedCollections$(userId)),
      map((collections) => collections ?? []),
    ),
  });
}

/** The dialog's state for one selected organization (the component's derived streams). */
export function collectionDialogState$(
  deps: CollectionDialogDeps,
  orgId: OrganizationId | undefined,
  params: {
    collectionId?: string;
    parentCollectionId?: string;
    limitNestedCollections?: boolean;
  },
): Observable<CollectionDialogState> {
  const userId$ = deps.accounts.activeAccount$.pipe(getUserId);
  const organization$ = orgId
    ? userId$.pipe(
        switchMap((userId) => deps.organizations.organizations$(userId)),
        map((orgs) => orgs.find((o) => o.id === orgId)),
        shareReplay({ refCount: true, bufferSize: 1 }),
      )
    : of(undefined);
  const allCollections$ = orgId
    ? userId$.pipe(
        switchMap((userId) => deps.collectionAdmin.collectionAdminViews$(orgId, userId)),
        shareReplay({ refCount: true, bufferSize: 1 }),
      )
    : of([] as CollectionAdminView[]);
  const collection$ = allCollections$.pipe(
    map((collections) => {
      if (!params.collectionId) {
        return undefined;
      }
      const found = collections.find((c) => c.id === params.collectionId);
      if (!found) {
        throw new Error("Could not find collection to edit.");
      }
      return found;
    }),
  );
  const groups$ = organization$.pipe(
    switchMap((organization) =>
      organization?.useGroups && organization.id
        ? from(deps.groups.getAll(organization.id))
        : of([] as GroupView[]),
    ),
  );
  const users$ = orgId
    ? from(deps.organizationUserApi.getAllMiniUserDetails(orgId)).pipe(map((r) => r.data))
    : of([] as OrganizationUserUserMiniResponse[]);
  const limitNested = params.limitNestedCollections === true;

  return combineLatest([organization$, allCollections$, collection$, groups$, users$]).pipe(
    map(([organization, allCollections, collection, groups, users]) => ({
      organization,
      collection,
      allCollections,
      accessItems: ([] as AccessItemView[]).concat(
        groups.map((g) => mapGroupToAccessItemView(g, collection)),
        users.map((u) => mapUserToAccessItemView(u, collection)),
      ),
      ...nestOptionsState(
        allCollections,
        collection,
        organization,
        params.collectionId,
        limitNested,
        deps.i18n,
      ),
      initialValues:
        organization == null
          ? null
          : initialFormValues(
              organization,
              collection,
              allCollections,
              users,
              params.parentCollectionId,
              limitNested,
            ),
    })),
  );
}

/** `submit`'s request view: the current collection cloned, with the form's values applied. */
export function buildCollectionView(
  collection: CollectionAdminView | undefined,
  values: CollectionFormValues,
  collectionId: string | undefined,
): CollectionAdminView {
  const view = Object.assign(
    new CollectionAdminView({
      id: "" as CollectionId,
      organizationId: "" as OrganizationId,
      name: "",
    }),
    collection,
  );
  view.name = values.parent ? `${values.parent}/${values.name ?? ""}` : (values.name ?? "");
  view.id = collectionId as CollectionId;
  view.organizationId = values.selectedOrg ?? ("" as OrganizationId);
  view.externalId = values.externalId ?? undefined;
  const access = values.access ?? [];
  view.groups = access.filter((v) => v.type === AccessItemType.Group).map(convertToSelectionView);
  view.users = access.filter((v) => v.type === AccessItemType.Member).map(convertToSelectionView);
  return view;
}
