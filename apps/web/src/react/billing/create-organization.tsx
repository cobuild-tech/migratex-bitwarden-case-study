import { useMemo, useState } from "react";

import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { Breadcrumb, Breadcrumbs, Container } from "@bitwarden/react-components";
import {
  useI18n,
  useNavigate,
  useObservable,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";

import { WebHeader } from "../web-header";

import { createOrganizationParams } from "./organization-plans-logic";
import { OrganizationPlans } from "./organization-plans";

/** `/create-organization` (route title `newOrganization`). */
export const CreateOrganizationPage = () => <CreateOrganization titleId="newOrganization" />;

/** `/settings/add-plan` (route title `addPlan`). */
export const AddPlanPage = () => <CreateOrganization titleId="addPlan" />;

/**
 * React port of `CreateOrganizationComponent`. Its `<app-header>` took the title from the route's
 * `titleId`, which each route passes here.
 */
function CreateOrganization({ titleId }: { titleId: string }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const config = useService(ConfigService);
  const vfo1 = useObservable(
    useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]),
    false,
  );
  const query = useQueryParams();
  // Angular read the query params once (`first()`).
  const [params] = useState(() => createOrganizationParams(query));

  const breadcrumbs = vfo1 ? (
    <Breadcrumbs>
      <Breadcrumb icon="bwi-cog" onClick={() => void navigate("/settings")}>
        {t("settings")}
      </Breadcrumb>
      <Breadcrumb active>{t("addPlan")}</Breadcrumb>
    </Breadcrumbs>
  ) : undefined;

  return (
    <>
      <WebHeader title={t(titleId)} breadcrumbs={breadcrumbs} />
      <Container>
        <p>{t(vfo1 ? "addPlanDesc" : "newOrganizationDesc")}</p>
        <OrganizationPlans
          enableSecretsManagerByDefault={params.secretsManager}
          initialPlan={params.plan}
          initialProductTier={params.productTier}
          trialLength={params.trialLength}
          initiationPath={params.initiationPath}
        />
      </Container>
    </>
  );
}
