import { formatDate } from "@angular/common";
import { useCallback, useEffect, useMemo, useState } from "react";
import { firstValueFrom } from "rxjs";

import { CollectionAdminView } from "@bitwarden/common/admin-console/models/collections";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { uuidAsString } from "@bitwarden/common/platform/abstractions/sdk/sdk.service";
import { OrganizationId } from "@bitwarden/common/types/guid";
import {
  Badge,
  BulkActionsBar,
  Button,
  Checkbox,
  DialogService,
  FilterMenu,
  Icon,
  IconButton,
  Link,
  Menu,
  MenuDivider,
  MenuItem,
  MenuTrigger,
  Search,
  TableColumn,
  TableToolbar,
  TableV2,
  ToastService,
  Tooltip,
  Typography,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useParams, useService } from "@bitwarden/react-core";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

import {
  AccessRuleFilter,
  AccessRuleId,
  AccessRuleStatusFilter,
  AccessRuleView,
  accessRuleDeactivateConfirmOptions,
  accessRuleDeleteConfirmOptions,
  accessRuleErrorMessageKey,
  accessRuleMatchesFilter,
  approvalMethod,
  classifyAccessRuleError,
  copyRuleName,
  durationLong,
  filterRulesToToggle,
  relativeTime,
  resolveCollectionNames,
} from "..";
import { AccessRulesService } from "../services/access-rules.service";

import { AccessRuleCollectionBadges } from "./access-rule-collection-badges.react";
import { ACCESS_RULE_TEMPLATES, AccessRuleTemplateKey } from "./access-rule-templates";
import { AccessRulesEmptyState } from "./access-rules-empty-state/access-rules-empty-state.react";

type ColumnKey =
  | "select"
  | "name"
  | "collections"
  | "conditions"
  | "maxLeaseDurationSeconds"
  | "enabled"
  | "revisionDate"
  | "actions";

/** The table's filter values, keyed as the Angular toolbar controls were. */
type AccessRuleFilterValues = {
  search?: string;
  status?: AccessRuleStatusFilter | null;
  /** Collection ids. Multi-select: a rule matches any selected collection. */
  collection?: readonly string[] | null;
};

const EMPTY_RULES: AccessRuleView[] = [];
const EMPTY_COLLECTIONS: CollectionAdminView[] = [];

/** React port of `AccessRulesComponent` (the PAM access-rules list). */
export function AccessRulesPage() {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const accessRules = useService(AccessRulesService);
  const dialogs = useService(DialogService);
  const toast = useService(ToastService);
  const navigate = useNavigate();
  const { organizationId: organizationIdParam } = useParams();
  const organizationId = organizationIdParam as OrganizationId;

  const loading = useObservable(accessRules.loading$, true);
  const collections = useObservable(accessRules.collections$, EMPTY_COLLECTIONS);
  const rules = useObservable(accessRules.rules$, EMPTY_RULES);

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<AccessRuleStatusFilter | null>(null);
  const [collectionFilter, setCollectionFilter] = useState<readonly string[] | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<AccessRuleId>>(() => new Set());

  // Also reloads on return from the create or edit page, since the page remounts.
  useEffect(() => {
    void accessRules.load(organizationId);
  }, [accessRules, organizationId]);

  const filterValues = useMemo<AccessRuleFilterValues>(
    () => ({ search, status, collection: collectionFilter }),
    [search, status, collectionFilter],
  );

  const rowMatchesFilter = useCallback(
    (rule: AccessRuleView, values: AccessRuleFilterValues): boolean => {
      const ruleCollectionIds = rule.collections.map(uuidAsString);
      return accessRuleMatchesFilter(
        { name: rule.name, enabled: rule.enabled, collections: ruleCollectionIds },
        resolveCollectionNames(ruleCollectionIds, collections),
        toAccessRuleFilter(values),
      );
    },
    [collections],
  );

  /** The rows the filters leave visible, which select-all spans. */
  const selectableRows = useMemo(
    () => rules.filter((rule) => rowMatchesFilter(rule, filterValues)),
    [rules, rowMatchesFilter, filterValues],
  );

  const allSelected = selectableRows.length > 0 && selectableRows.every((r) => selected.has(r.id));
  const someSelected = selected.size > 0 && !allSelected;

  const toggleAll = () => {
    if (allSelected) {
      setSelected(new Set());
      return;
    }
    setSelected((current) => new Set([...current, ...selectableRows.map((r) => r.id)]));
  };
  const toggleOne = (id: AccessRuleId) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const clearSelection = () => setSelected(new Set());

  const statusOptions = useMemo(
    () => [
      { label: t("pamAccessRuleActive"), value: "enabled" as AccessRuleStatusFilter },
      { label: t("pamAccessRuleInactive"), value: "disabled" as AccessRuleStatusFilter },
    ],
    [t],
  );
  const collectionOptions = useMemo(
    () =>
      collections
        .map((c) => ({ label: c.name, value: c.id as string }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [collections],
  );

  const showError = (e: unknown) => {
    // Through the classifier, so the SDK's raw message never reaches the toast.
    toast.showToast({ variant: "error", message: t(accessRuleErrorMessageKey(e)) });
  };

  const openCreate = () => navigate(["new"], { relative: true });
  const openFromTemplate = (key: AccessRuleTemplateKey) =>
    navigate(["new"], { relative: true, queryParams: { template: key } });
  const openEdit = (rule: AccessRuleView) => navigate([uuidAsString(rule.id)], { relative: true });

  const copyNameFor = (rule: AccessRuleView, names: string[]) =>
    copyRuleName(rule.name, names, (key, name, count) => i18n.t(key, name, count));

  /** Retries once against a refreshed list if the name is taken. */
  const createCopy = async (rule: AccessRuleView): Promise<AccessRuleView> => {
    try {
      return await accessRules.copy(
        rule,
        copyNameFor(
          rule,
          rules.map((r) => r.name),
        ),
      );
    } catch (e) {
      const outcome = classifyAccessRuleError(e);
      if (outcome.kind !== "mapped" || outcome.messageKey !== "pamAccessRuleErrorNameTaken") {
        throw e;
      }
      await accessRules.load(organizationId);
      // Read the refreshed list from the service, as Angular's signal would.
      const refreshed = await firstRules(accessRules);
      return await accessRules.copy(
        rule,
        copyNameFor(
          rule,
          refreshed.map((r) => r.name),
        ),
      );
    }
  };

  const makeCopy = async (rule: AccessRuleView) => {
    let created: AccessRuleView;
    try {
      created = await createCopy(rule);
    } catch (e) {
      showError(e);
      return;
    }
    toast.showToast({ variant: "success", message: t("pamAccessRuleCopyCreated") });
    // `renaming` opens the edit page with the name field focused.
    await navigate([uuidAsString(created.id)], { relative: true, queryParams: { renaming: true } });
  };

  const toggleEnabled = async (rule: AccessRuleView) => {
    const nextEnabled = !rule.enabled;
    // Only deactivating asks first, since it changes who can get in.
    if (!nextEnabled) {
      const confirmed = await dialogs.openSimpleDialog(accessRuleDeactivateConfirmOptions());
      if (!confirmed) return;
    }
    try {
      await accessRules.setEnabled(rule, nextEnabled);
      toast.showToast({
        variant: "success",
        message: t(nextEnabled ? "pamAccessRuleActivateSuccess" : "pamAccessRuleDeactivateSuccess"),
      });
    } catch (e) {
      showError(e);
    }
  };

  const remove = async (rule: AccessRuleView) => {
    const confirmed = await dialogs.openSimpleDialog(accessRuleDeleteConfirmOptions(rule.name));
    if (!confirmed) return;
    try {
      await accessRules.delete(rule);
      toast.showToast({ variant: "success", message: t("pamAccessRuleDeleted") });
    } catch (e) {
      showError(e);
    }
  };

  const selectedRules = () => selectableRows.filter((r) => selected.has(r.id));

  const bulkSetEnabled = async (enabled: boolean) => {
    const targets = selectedRules();
    // Confirms as the row menu does, counting only the rules that will change.
    const deactivating = enabled ? [] : filterRulesToToggle(targets, false);
    if (deactivating.length > 0) {
      const confirmed = await dialogs.openSimpleDialog(
        accessRuleDeactivateConfirmOptions(deactivating.length),
      );
      if (!confirmed) return;
    }
    try {
      const changed = await accessRules.setManyEnabled(targets, enabled);
      clearSelection();
      if (changed > 0) {
        toast.showToast({ variant: "success", message: t("pamAccessRulesUpdated") });
      }
    } catch (e) {
      showError(e);
    }
  };

  const bulkRemove = async () => {
    const targets = selectedRules();
    if (targets.length === 0) return;
    const confirmed = await dialogs.openSimpleDialog({
      title: { key: "pamAccessRuleBulkDeleteConfirmTitle" },
      content: {
        key: "pamAccessRuleBulkDeleteConfirmContent",
        placeholders: [targets.length.toString()],
      },
      acceptButtonText: { key: "delete" },
      cancelButtonText: { key: "cancel" },
      type: "danger",
    });
    if (!confirmed) return;
    try {
      await accessRules.deleteMany(targets);
      clearSelection();
      toast.showToast({ variant: "success", message: t("pamAccessRulesDeleted") });
    } catch (e) {
      // The deletes that landed are gone from the table; keep only the failures selected.
      const remaining = new Set((await firstRules(accessRules)).map((r) => r.id));
      setSelected((current) => new Set([...current].filter((id) => remaining.has(id))));
      showError(e);
    }
  };

  const columns: TableColumn<AccessRuleView, ColumnKey>[] = [
    {
      key: "select",
      width: "56px",
      header: (
        <>
          <Checkbox
            id="access-rules_checkbox_select-all"
            checked={allSelected}
            indeterminate={someSelected}
            onChange={toggleAll}
          />
          <label htmlFor="access-rules_checkbox_select-all" className="tw-sr-only">
            {t("selectAll")}
          </label>
        </>
      ),
      cell: (r) => (
        <>
          <Checkbox
            data-selection-input=""
            id={`access-rules_checkbox_${r.id}`}
            checked={selected.has(r.id)}
            onChange={() => toggleOne(r.id)}
          />
          <label htmlFor={`access-rules_checkbox_${r.id}`} className="tw-sr-only">
            {r.name}
          </label>
        </>
      ),
    },
    {
      key: "name",
      sortable: true,
      truncate: false,
      width: "minmax(240px, 1fr)",
      header: t("pamAccessRuleName"),
      cell: (r) => (
        <>
          <Link
            as="button"
            type="button"
            linkType="primary"
            onClick={() => {
              void openEdit(r);
            }}
          >
            {r.name}
          </Link>
          {r.description && (
            <div className="tw-text-sm tw-text-muted tw-line-clamp-2 tw-text-ellipsis">
              {r.description}
            </div>
          )}
        </>
      ),
    },
    {
      key: "collections",
      width: "200px",
      header: t("pamAccessRuleAppliesTo"),
      cell: (r) => (
        <AccessRuleCollectionBadges collectionIds={r.collections} collections={collections} />
      ),
    },
    {
      key: "conditions",
      width: "176px",
      header: t("pamAccessRuleApprovalMethodColumn"),
      cell: (r) => approvalMethod(r.conditions, (key) => i18n.t(key)),
    },
    {
      key: "maxLeaseDurationSeconds",
      width: "176px",
      header: t("pamAccessRuleDurationColumn"),
      cell: (r) =>
        r.maxLeaseDurationSeconds ? (
          durationLong(i18n.translationLocale, r.maxLeaseDurationSeconds)
        ) : (
          <span className="tw-text-muted">{t("pamAccessRuleMaxDurationNoCap")}</span>
        ),
    },
    {
      key: "enabled",
      sortable: true,
      // Ascending puts disabled rules first.
      sortFn: (a, b) => Number(a.enabled) - Number(b.enabled),
      width: "128px",
      header: t("status"),
      cell: (r) =>
        r.enabled ? (
          <Badge variant="success">{t("pamAccessRuleActive")}</Badge>
        ) : (
          <Badge variant="subtle" startIcon="bwi-subtract-circle">
            {t("pamAccessRuleInactive")}
          </Badge>
        ),
    },
    {
      key: "revisionDate",
      sortable: true,
      defaultSort: "desc",
      sortFn: (a, b) => revisionDateMs(a) - revisionDateMs(b),
      width: "168px",
      header: t("pamAccessRuleLastModified"),
      cell: (r) => (
        <Tooltip
          content={formatDate(r.revisionDate, "medium", i18n.translationLocale)}
          addTooltipToDescribedby
        >
          <span className="tw-text-muted" tabIndex={0}>
            {relativeTime(i18n.translationLocale, r.revisionDate)}
          </span>
        </Tooltip>
      ),
    },
    {
      key: "actions",
      width: "96px",
      header: t("options"),
      cell: (r) => (
        <MenuTrigger
          menu={
            // Edit stays first, since the trigger focuses the first item on open.
            <Menu>
              <MenuItem
                start={<Icon name="bwi-pencil" className="tw-text-muted" />}
                onClick={() => {
                  void openEdit(r);
                }}
              >
                {t("edit")}
              </MenuItem>
              <MenuItem
                start={<Icon name="bwi-clone" className="tw-text-muted" />}
                onClick={() => {
                  void makeCopy(r);
                }}
              >
                {t("makeACopy")}
              </MenuItem>
              <MenuItem
                start={
                  <Icon
                    name={r.enabled ? "bwi-subtract-circle" : "bwi-check-circle"}
                    className="tw-text-muted"
                  />
                }
                onClick={() => {
                  void toggleEnabled(r);
                }}
              >
                {t(r.enabled ? "pamAccessRuleDeactivate" : "pamAccessRuleActivate")}
              </MenuItem>
              <MenuItem
                start={<Icon name="bwi-trash" className="tw-text-danger" />}
                onClick={() => {
                  void remove(r);
                }}
              >
                <span className="tw-text-danger">{t("delete")}</span>
              </MenuItem>
            </Menu>
          }
        >
          <IconButton type="button" icon="bwi-ellipsis-h" label={t("options")} />
        </MenuTrigger>
      ),
    },
  ];

  const createMenu = (
    <Menu ariaLabel={t("pamAccessRuleCreate")}>
      {/* Custom stays first, since the trigger focuses the first item on every open. */}
      <MenuItem
        id="access-rules_button_new-custom"
        start={<Icon fixedWidth name="bwi-lock-encrypted" />}
        onClick={() => {
          void openCreate();
        }}
      >
        {t("custom")}
      </MenuItem>
      <MenuDivider />
      <div role="group" aria-labelledby="access-rules_label_templates" className="tw-contents">
        <Typography
          as="span"
          variant="helper"
          id="access-rules_label_templates"
          className="tw-px-2 tw-pt-1 tw-text-muted"
        >
          {t("pamAccessRulesStartFromTemplate")}
        </Typography>
        {ACCESS_RULE_TEMPLATES.map((template) => (
          <MenuItem
            key={template.key}
            id={`access-rules_button_new-template-${template.key}`}
            start={<Icon fixedWidth name={template.icon} />}
            onClick={() => {
              void openFromTemplate(template.key);
            }}
          >
            {t(template.titleKey)}
          </MenuItem>
        ))}
      </div>
    </Menu>
  );

  return (
    <>
      <WebHeader title={t("pamAccessRules")} />

      <Typography as="p" variant="body1">
        {t("pamAccessRulesSubheading")}
      </Typography>

      {loading ? (
        <Icon name="bwi-spinner" className="bwi-spin tw-text-muted" />
      ) : rules.length > 0 ? (
        <>
          <TableV2<AccessRuleView, ColumnKey, AccessRuleFilterValues>
            data={rules}
            columns={columns}
            getRowKey={(r) => String(r.id)}
            filter={rowMatchesFilter}
            filterValues={filterValues}
            empty={
              <div className="tw-py-6 tw-text-center tw-text-muted">
                {t("pamAccessRulesNoResults")}
              </div>
            }
            toolbar={
              <TableToolbar
                search={
                  <Search
                    className="tw-flex-1"
                    value={search}
                    onChange={setSearch}
                    placeholder={t("pamSearchRules")}
                  />
                }
                end={
                  <MenuTrigger menu={createMenu}>
                    <Button
                      type="button"
                      buttonType="primary"
                      startIcon="bwi-plus"
                      id="access-rules_button_new"
                    >
                      {t("pamAccessRuleCreate")}
                    </Button>
                  </MenuTrigger>
                }
                filters={
                  <>
                    <FilterMenu<AccessRuleStatusFilter>
                      filterKey="status"
                      placeholderText={t("status")}
                      unsetLabel={t("all")}
                      options={statusOptions}
                      value={status}
                      onChange={(v) => setStatus((v as AccessRuleStatusFilter | null) ?? null)}
                    />
                    <FilterMenu<string>
                      filterKey="collection"
                      placeholderText={t("pamAccessRuleCollectionsColumn")}
                      multiple
                      options={collectionOptions}
                      value={collectionFilter}
                      onChange={(v) => setCollectionFilter((v as readonly string[] | null) ?? null)}
                    />
                  </>
                }
              />
            }
          />

          <BulkActionsBar
            selectedCount={selected.size}
            onClear={clearSelection}
            actions={[
              {
                id: "deactivate",
                icon: "bwi-subtract-circle",
                label: t("pamAccessRuleBulkDeactivate"),
                action: () => {
                  void bulkSetEnabled(false);
                },
              },
              {
                id: "activate",
                icon: "bwi-check-circle",
                label: t("pamAccessRuleBulkActivate"),
                action: () => {
                  void bulkSetEnabled(true);
                },
              },
              {
                id: "delete",
                icon: "bwi-trash",
                label: t("delete"),
                action: () => {
                  void bulkRemove();
                },
              },
            ]}
          />
        </>
      ) : (
        <AccessRulesEmptyState
          onCreate={() => {
            void openCreate();
          }}
          onUseTemplate={(key) => {
            void openFromTemplate(key);
          }}
        />
      )}
    </>
  );
}

/** The service's current rules (its `rules$` is BehaviorSubject-backed, so this is synchronous). */
function firstRules(service: AccessRulesService): Promise<AccessRuleView[]> {
  return firstValueFrom(service.rules$);
}

function toAccessRuleFilter(values: AccessRuleFilterValues): AccessRuleFilter {
  return {
    text: (values.search ?? "").trim().toLowerCase(),
    status: values.status ?? null,
    collectionIds: [...(values.collection ?? [])],
  };
}

function revisionDateMs(rule: AccessRuleView): number {
  const ms = Date.parse(rule.revisionDate);
  return Number.isNaN(ms) ? 0 : ms;
}
