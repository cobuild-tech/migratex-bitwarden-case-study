import { useEffect, useMemo, useRef, useState } from "react";
import {
  catchError,
  combineLatest,
  lastValueFrom,
  map,
  Observable,
  of,
  shareReplay,
  switchMap,
} from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/policy/policy-api.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { PolicyResponse } from "@bitwarden/common/admin-console/models/response/policy.response";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { getById } from "@bitwarden/common/platform/misc";
// Definitions without a React editor keep their Angular drawer, opened through the Angular service.
import { DialogService as AngularDialogService } from "@bitwarden/components";
import {
  Badge,
  Breadcrumb,
  Breadcrumbs,
  Container,
  DialogService,
  Item,
  ItemContent,
  ItemGroup,
  Section,
  SectionHeader,
  Typography,
} from "@bitwarden/react-components";
import {
  ServiceToken,
  useI18n,
  useObservable,
  useOptionalService,
  useParams,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";

import {
  BasePolicyEditDefinition,
  POLICY_EDIT_REGISTER,
  PolicyEditDialogResult,
  PolicyEditDrawerComponent,
  registerPoliciesDeactivateHandler,
} from "../../../app/admin-console/organizations/policies";
import { WebHeader } from "../../web-header";

import { ossReactPolicyEditors } from "./editors";
import { PolicyEditDrawer, PolicyEditDrawerData } from "./policy-edit-drawer";
import { REACT_POLICY_EDITORS, ReactPolicyEditors } from "./policy-editor";
import {
  PolicyDefinition,
  PolicySection,
  policyDescriptionKeys,
  policyRegistryFromRegister,
  policyTitleKeys,
} from "./policy-registry";

// The locator resolves Angular injection tokens as well as abstract-class tokens.
const POLICY_REGISTER_TOKEN = POLICY_EDIT_REGISTER as unknown as ServiceToken<
  BasePolicyEditDefinition[]
>;
const REACT_EDITORS_TOKEN = REACT_POLICY_EDITORS as unknown as ServiceToken<ReactPolicyEditors>;

/** The open drawer, Angular or React: both refs close through their discard-edits predicate. */
type OpenDrawerRef = {
  close: () => Promise<{ closed: boolean }>;
  closed: Observable<unknown>;
};

/**
 * React port of `PoliciesComponent` (`organizations/:organizationId/settings/policies`). The list,
 * VFO1 labels, `display$` filtering, `?policyId=` launch and the unsaved-edits deactivate check are
 * React. Every OSS and bit-web policy has a React editor (u22 packages b–c); a definition without one
 * (an editor component or custom dialog not in `REACT_POLICY_EDITORS`) still opens its Angular
 * drawer.
 */
export function PoliciesPage() {
  const { t } = useI18n();
  const { organizationId } = useParams();
  const queryParams = useQueryParams();
  const accounts = useService(AccountService);
  const organizations = useService(OrganizationService);
  const policyApi = useService(PolicyApiServiceAbstraction);
  const policyService = useService(PolicyService);
  const config = useService(ConfigService);
  const angularDialogs = useService(AngularDialogService);
  const dialogs = useService(DialogService);
  const register = useService(POLICY_REGISTER_TOKEN);
  // bit-web provides its own map; the OSS build provides none.
  const editors = useOptionalService(REACT_EDITORS_TOKEN) ?? ossReactPolicyEditors;

  const registry = useMemo(
    () => policyRegistryFromRegister(register, editors),
    [register, editors],
  );

  const vfo1$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  const vfo1 = useObservable(vfo1$, false);
  // `vfo1I18n: next` picks the VFO1 key while the terminology flag is on.
  const tv = ([legacy, next]: [string, string]) => t(vfo1 ? next : legacy);

  const organization$ = useMemo<Observable<Organization | null>>(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => organizations.organizations$(userId)),
        getById(organizationId),
        map((org) => {
          if (org == null) {
            throw new Error("No organization found for provided userId");
          }
          return org;
        }),
        // Angular's async pipe sends the error to the ErrorHandler and the page keeps its spinner.
        catchError(() => of(null)),
      ),
    [accounts, organizations, organizationId],
  );
  const organization = useObservable(organization$, null);

  const sections$ = useMemo<Observable<PolicySection[] | null>>(
    () =>
      organization$.pipe(
        switchMap((org) =>
          org == null
            ? of(null)
            : combineLatest(registry.sections.map((s) => visibleSection$(s, org, config))).pipe(
                map((sections) => sections.filter((s) => s.policies.length > 0)),
              ),
        ),
      ),
    [organization$, registry, config],
  );
  const sections = useObservable(sections$, null);

  // Fetched from the API whenever the synced policies change, as `orgPolicies$` does. One shared
  // subscription feeds both the on/off map and the `?policyId=` launch, so there is one request.
  const orgPolicies$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => policyService.policies$(userId)),
        switchMap(() => policyApi.getPolicies(organizationId)),
        map((response) => (response.data != null && response.data.length > 0 ? response.data : [])),
        shareReplay({ bufferSize: 1, refCount: true }),
      ),
    [accounts, policyService, policyApi, organizationId],
  );
  const drawerRef = useRef<OpenDrawerRef | undefined>(undefined);

  const openEditor = async (
    policy: PolicyDefinition,
    org: Organization,
  ): Promise<OpenDrawerRef | undefined> => {
    const { editor } = policy;
    // Each dialog service only closes its own drawers, so close the open one (Angular or React)
    // first; its discard-edits prompt can keep it open.
    const open = drawerRef.current;
    if (open && !(await open.close()).closed) {
      return undefined;
    }
    if (editor.kind === "react") {
      return dialogs.openDrawer<PolicyEditDialogResult, PolicyEditDrawerData>(PolicyEditDrawer, {
        data: { policy: editor.definition, organization: org, editor: editor.editor },
      });
    }
    const dialogComponent = editor.definition.editDialogComponent ?? PolicyEditDrawerComponent;
    return dialogComponent.openDrawer(angularDialogs, {
      data: { policy: editor.definition, organization: org },
    });
  };

  const edit = async (policy: PolicyDefinition, org: Organization) => {
    const triggerEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    // openDrawer returns undefined when an open drawer's closePredicate kept it open.
    const ref = await openEditor(policy, org);
    if (ref === undefined) {
      return;
    }
    drawerRef.current = ref;
    try {
      await lastValueFrom(ref.closed);
    } finally {
      // A closed ref is spent; clearing it keeps the deactivate check from re-closing it.
      if (drawerRef.current === ref) {
        drawerRef.current = undefined;
      }
    }
    if (triggerEl?.isConnected) {
      triggerEl.focus();
    }
  };
  // The launch subscription below calls the latest `edit`.
  const editRef = useRef(edit);
  useEffect(() => {
    editRef.current = edit;
  });

  // `PoliciesComponent.canDeactivate` for `PoliciesDeactivateGuard`; closing the drawer runs its
  // discard-edits prompt. Unmounting closes any open drawer, as the component's destroy hook does.
  useEffect(() => {
    const release = registerPoliciesDeactivateHandler(async () => {
      const drawer = drawerRef.current;
      if (!drawer) {
        return true;
      }
      return (await drawer.close()).closed;
    });
    return () => {
      release();
      void drawerRef.current?.close();
    };
  }, []);

  // `handleLaunchEvent` reads only the first query params.
  const [launchPolicyId] = useState(() => queryParams.policyId);
  const [enabledMap, setEnabledMap] = useState<Map<PolicyType, boolean> | null>(null);
  // Subscribed here rather than through `useObservable`, whose extra synchronous read would send
  // a second `getPolicies` request. The on/off map and the launch share the one request.
  useEffect(() => {
    // eslint-disable-next-line no-restricted-syntax -- one owned subscription; see above.
    const subscription = orgPolicies$.subscribe((orgPolicies: PolicyResponse[]) => {
      const enabled = new Map<PolicyType, boolean>();
      orgPolicies.forEach((op) => {
        enabled.set(op.type, registry.byType.get(op.type)?.enabled(op) ?? op.enabled);
      });
      setEnabledMap(enabled);
    });
    if (launchPolicyId != null) {
      // Like the Angular `combineLatest`, the launch re-runs whenever the org policies refetch.
      subscription.add(
        // eslint-disable-next-line no-restricted-syntax -- shares the request above.
        combineLatest([orgPolicies$, organization$]).subscribe(([orgPolicies, org]) => {
          if (org == null) {
            return;
          }
          const orgPolicy = orgPolicies.find((op) => op.id === launchPolicyId);
          const policy = orgPolicy && registry.policies.find((p) => p.type === orgPolicy.type);
          if (policy) {
            void editRef.current(policy, org);
          }
        }),
      );
    }
    return () => subscription.unsubscribe();
  }, [orgPolicies$, organization$, registry, launchPolicyId]);

  const breadcrumbs = vfo1 ? (
    <Breadcrumbs>
      <Breadcrumb icon="bwi-cog" href={`#/organizations/${organizationId}/settings`}>
        {t("settings")}
      </Breadcrumb>
      <Breadcrumb active>{t("policies")}</Breadcrumb>
    </Breadcrumbs>
  ) : undefined;

  return (
    <>
      <WebHeader title={t("policies")} breadcrumbs={breadcrumbs} />
      <Container>
        {!sections || !enabledMap || !organization ? (
          <>
            <i
              className="bwi bwi-spinner bwi-spin tw-text-muted"
              title={t("loading")}
              aria-hidden="true"
            ></i>
            <span className="tw-sr-only">{t("loading")}</span>
          </>
        ) : (
          sections.map((section) => (
            <Section key={section.category}>
              <SectionHeader>
                <Typography as="h2" variant="h2">
                  {t(section.labelKey)}
                </Typography>
              </SectionHeader>
              <ItemGroup aria-label={t(section.labelKey)}>
                {section.policies.map((p) => (
                  <Item key={p.type}>
                    <ItemContent
                      as="button"
                      type="button"
                      onClick={() => void edit(p, organization)}
                      secondary={tv(policyDescriptionKeys(p))}
                      end={
                        enabledMap.get(p.type) ? (
                          <Badge variant="success">{t("on")}</Badge>
                        ) : (
                          <Badge variant="secondary">{t("off")}</Badge>
                        )
                      }
                    >
                      {tv(policyTitleKeys(p))}
                    </ItemContent>
                  </Item>
                ))}
              </ItemGroup>
            </Section>
          ))
        )}
      </Container>
    </>
  );
}

/** A section with only the policies whose `display$` is true for this organization. */
function visibleSection$(
  section: PolicySection,
  organization: Organization,
  config: ConfigService,
): Observable<PolicySection> {
  if (section.policies.length === 0) {
    return of({ ...section, policies: [] });
  }
  return combineLatest(
    section.policies.map((p) =>
      p.display$(organization, config).pipe(map((visible) => (visible ? p : null))),
    ),
  ).pipe(
    map((results) => ({
      ...section,
      policies: results.filter((p): p is PolicyDefinition => p !== null),
    })),
  );
}
