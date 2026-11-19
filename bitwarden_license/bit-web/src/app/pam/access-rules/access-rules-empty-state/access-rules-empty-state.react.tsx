import {
  Button,
  Card,
  IconTile,
  Item,
  ItemContent,
  ItemGroup,
  StatusLockup,
  Typography,
} from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

import { ACCESS_RULE_TEMPLATES, AccessRuleTemplateKey } from "../access-rule-templates";

export type AccessRulesEmptyStateProps = {
  onCreate: () => void;
  onUseTemplate: (key: AccessRuleTemplateKey) => void;
};

/**
 * React port of `pam-access-rules-empty-state`. Shown when an organization has no rules; the parent
 * opens the create page for either callback.
 */
export function AccessRulesEmptyState({ onCreate, onUseTemplate }: AccessRulesEmptyStateProps) {
  const { t } = useI18n();

  return (
    <div className="tw-block">
      <div className="tw-flex tw-flex-col tw-gap-6">
        <Card>
          <StatusLockup
            graphic={<IconTile icon="bwi-lock-encrypted" variant="primary" size="xl" />}
            title={t("pamNoAccessRulesYetTitle")}
            description={t("pamNoAccessRulesYetDescription")}
            button={
              <Button
                type="button"
                buttonType="primary"
                startIcon="bwi-plus"
                onClick={onCreate}
                id="access-rules-empty-state_button_create"
              >
                {t("pamAccessRuleCreateCustom")}
              </Button>
            }
          />
        </Card>

        <div className="tw-flex tw-flex-col">
          <Typography as="h2" variant="h6">
            {t("pamAccessRulesStartFromTemplate")}
          </Typography>

          <ItemGroup>
            {ACCESS_RULE_TEMPLATES.map((template) => (
              <Item
                key={template.key}
                end={
                  <Button
                    type="button"
                    buttonType="secondary"
                    size="small"
                    endIcon="bwi-arrow-right"
                    onClick={() => onUseTemplate(template.key)}
                    id={`access-rules-empty-state_button_template-${template.key}`}
                  >
                    {t("pamAccessRuleUseTemplate")}
                  </Button>
                }
              >
                <ItemContent
                  start={<IconTile icon={template.icon} variant="primary" size="base" />}
                  secondary={t(template.summaryKey)}
                >
                  {t(template.titleKey)}
                </ItemContent>
              </Item>
            ))}
          </ItemGroup>
        </div>
      </div>
    </div>
  );
}
