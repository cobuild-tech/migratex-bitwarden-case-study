import { useMemo, useState } from "react";

import { ApplicationHealthReportDetail } from "@bitwarden/bit-common/dirt/reports/risk-insights/models/report-models";
import { Icon, Search, typographyClasses } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";
import { VaultIcon } from "@bitwarden/vault/react/vault-icon";

import { CipherIcon } from "../../shared/app-table-row-scrollable.types";

export type ReviewApplication = ApplicationHealthReportDetail & { iconCipher: CipherIcon };

export type ReviewApplicationsViewProps = {
  applications: ReviewApplication[];
  selectedApplications: Set<string>;
  /** `(onToggleSelection)` */
  onToggleSelection?: (applicationName: string) => void;
  /** `(onToggleAll)` */
  onToggleAll?: () => void;
};

/** React port of `<dirt-review-applications-view>` (v1, plain table). */
export function ReviewApplicationsView({
  applications,
  selectedApplications,
  onToggleSelection,
  onToggleAll,
}: ReviewApplicationsViewProps) {
  const { t } = useI18n();
  const [searchText, setSearchText] = useState("");

  const filteredApplications = useMemo(() => {
    const search = searchText.toLowerCase();
    if (!search) {
      return applications;
    }
    return applications.filter((app) => app.applicationName.toLowerCase().includes(search));
  }, [applications, searchText]);

  const isAllSelected =
    filteredApplications.length > 0 &&
    filteredApplications.every((app) => selectedApplications.has(app.applicationName));

  // `bitTypography` on each `th` / `td`.
  const body2 = typographyClasses("body2").join(" ");
  const body1 = typographyClasses("body1").join(" ");

  return (
    <div className="tw-space-y-3" data-testid="review-applications-view">
      <Search placeholder={t("searchApps")} value={searchText} onChange={setSearchText} />

      <div className="tw-overflow-x-auto">
        <table className="tw-w-full tw-border-collapse">
          <thead>
            <tr className="tw-border-b tw-border-secondary-300">
              <th className={`${body2} tw-text-left tw-py-3 tw-px-2 tw-w-12`}>
                <button
                  type="button"
                  className="tw-bg-transparent tw-border-0 tw-p-0 tw-cursor-pointer"
                  onClick={() => onToggleAll?.()}
                  aria-label={isAllSelected ? t("unselectAll") : t("selectAll")}
                >
                  <Icon
                    className="tw-text-muted"
                    name={isAllSelected ? "bwi-star-f" : "bwi-star"}
                    aria-hidden="true"
                  />
                </button>
              </th>
              <th className={`${body2} tw-text-left tw-py-3 tw-px-2 tw-font-medium`}>
                {t("application")}
              </th>
              <th className={`${body2} tw-text-right tw-py-3 tw-px-2 tw-font-medium`}>
                {t("atRiskPasswords")}
              </th>
              <th className={`${body2} tw-text-right tw-py-3 tw-px-2 tw-font-medium`}>
                {t("totalPasswords")}
              </th>
              <th className={`${body2} tw-text-right tw-py-3 tw-px-2 tw-font-medium`}>
                {t("atRiskMembers")}
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredApplications.map((app) => {
              const selected = selectedApplications.has(app.applicationName);
              return (
                <tr
                  key={app.applicationName}
                  className="tw-border-b tw-border-secondary-300 hover:tw-bg-background-alt"
                >
                  <td className="tw-py-3 tw-px-2">
                    <button
                      type="button"
                      className="tw-bg-transparent tw-border-0 tw-p-0 tw-cursor-pointer"
                      onClick={() => onToggleSelection?.(app.applicationName)}
                      aria-label={selected ? t("unselectApplication") : t("selectApplication")}
                    >
                      <Icon
                        className="tw-text-muted"
                        name={selected ? "bwi-star-f" : "bwi-star"}
                        aria-hidden="true"
                      />
                    </button>
                  </td>
                  <td className={`${body1} tw-py-3 tw-px-2`}>
                    <div className="tw-flex tw-items-center tw-gap-2">
                      {app.iconCipher ? (
                        <VaultIcon cipher={app.iconCipher} size={24} />
                      ) : (
                        <Icon name="bwi-globe" className="tw-text-muted" aria-hidden="true" />
                      )}
                      <span>{app.applicationName}</span>
                    </div>
                  </td>
                  <td className={`${body1} tw-py-3 tw-px-2 tw-text-right`}>
                    {app.atRiskPasswordCount}
                  </td>
                  <td className={`${body1} tw-py-3 tw-px-2 tw-text-right`}>{app.passwordCount}</td>
                  <td className={`${body1} tw-py-3 tw-px-2 tw-text-right`}>
                    {app.atRiskMemberCount}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
