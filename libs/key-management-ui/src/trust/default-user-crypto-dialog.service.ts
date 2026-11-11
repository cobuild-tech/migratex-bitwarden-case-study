import { firstValueFrom } from "rxjs";

import { isReactRouteEnabled, ReactDialogBridge } from "@bitwarden/angular/react-bridge";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { DialogService } from "@bitwarden/components";
import { V1EmergencyAccessMembership, V1OrganizationMembership } from "@bitwarden/sdk-internal";
import {
  TrustVerificationResult,
  UserCryptoDialogService,
} from "@bitwarden/user-crypto-management";

import { KeyRotationTrustInfoComponent } from "../key-rotation/key-rotation-trust-info.component";
import { KeyRotationTrustInfoDialog } from "../key-rotation/key-rotation-trust-info.react";

import { AccountRecoveryTrustComponent } from "./account-recovery-trust.component";
import { EmergencyAccessTrustComponent } from "./emergency-access-trust.component";

/**
 * Default implementation of {@link UserCryptoDialogService} that prompts the user
 * to verify trust for organizations and emergency access grantees during user key
 * rotation by opening the corresponding Angular dialog components.
 */
export class DefaultUserCryptoDialogService implements UserCryptoDialogService {
  constructor(
    private dialogService: DialogService,
    private reactDialogBridge?: ReactDialogBridge,
  ) {}

  async verifyTrust(
    organizationV1Memberships: V1OrganizationMembership[],
    emergencyAccessV1Memberships: V1EmergencyAccessMembership[],
  ): Promise<TrustVerificationResult> {
    if (organizationV1Memberships.length > 0 || emergencyAccessV1Memberships.length > 0) {
      const data = {
        numberOfEmergencyAccessUsers: emergencyAccessV1Memberships.length,
        orgName:
          organizationV1Memberships.length > 0 ? organizationV1Memberships[0].name : undefined,
      };
      const trustInfoDialog =
        isReactRouteEnabled("security-keys") && this.reactDialogBridge
          ? this.reactDialogBridge.open<boolean, typeof data>(KeyRotationTrustInfoDialog, { data })
          : KeyRotationTrustInfoComponent.open(this.dialogService, data);
      if (!(await firstValueFrom(trustInfoDialog.closed))) {
        return {
          wasTrustDenied: true,
          trustedOrganizationPublicKeys: [],
          trustedEmergencyAccessUserPublicKeys: [],
        };
      }
    }

    for (const organization of organizationV1Memberships) {
      const dialogRef = AccountRecoveryTrustComponent.open(this.dialogService, {
        name: organization.name,
        orgId: organization.organization_id as string,
        publicKey: Utils.fromB64ToArray(organization.public_key),
      });
      if (!(await firstValueFrom(dialogRef.closed))) {
        return {
          wasTrustDenied: true,
          trustedOrganizationPublicKeys: [],
          trustedEmergencyAccessUserPublicKeys: [],
        };
      }
    }

    for (const details of emergencyAccessV1Memberships) {
      const dialogRef = EmergencyAccessTrustComponent.open(this.dialogService, {
        name: details.name,
        userId: details.grantee_id as string,
        publicKey: Utils.fromB64ToArray(details.public_key),
      });
      if (!(await firstValueFrom(dialogRef.closed))) {
        return {
          wasTrustDenied: true,
          trustedOrganizationPublicKeys: [],
          trustedEmergencyAccessUserPublicKeys: [],
        };
      }
    }

    return {
      wasTrustDenied: false,
      trustedOrganizationPublicKeys: organizationV1Memberships.map((d) => d.public_key),
      trustedEmergencyAccessUserPublicKeys: emergencyAccessV1Memberships.map((d) => d.public_key),
    };
  }
}
