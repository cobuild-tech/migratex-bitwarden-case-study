import { Component } from "@angular/core";

import { IntegrationStateService } from "@bitwarden/bit-common/dirt/organization-integrations/shared/integration-state.service";

import { secretsManagerIntegrations } from "./integrations-data";

// FIXME(https://bitwarden.atlassian.net/browse/CL-764): Migrate to OnPush
// eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection
@Component({
  selector: "sm-integrations",
  templateUrl: "./integrations.component.html",
  standalone: false,
})
export class IntegrationsComponent {
  constructor(private state: IntegrationStateService) {
    this.state.setIntegrations(secretsManagerIntegrations);
  }
}
