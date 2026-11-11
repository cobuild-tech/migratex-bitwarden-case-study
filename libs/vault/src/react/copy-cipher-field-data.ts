import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";

import type { CopyAction } from "../services/copy-cipher-field.service";

/**
 * The value `CopyCipherFieldDirective.getValueToCopy()` reads for each action, on a decrypted
 * cipher. Framework-free so the React hook and its spec share the exact same mapping.
 */
export function cipherFieldValue(
  cipher: CipherView,
  action: CopyAction,
): string | null | undefined {
  switch (action) {
    case "username":
      return cipher.login?.username || cipher.identity?.username;
    case "password":
      return cipher.login?.password;
    case "totp":
      return cipher.login?.totp;
    case "cardNumber":
      return cipher.card?.number;
    case "securityCode":
      return cipher.card?.code;
    case "email":
      return cipher.identity?.email;
    case "phone":
      return cipher.identity?.phone;
    case "address":
      return cipher.identity?.fullAddressForCopy;
    case "secureNote":
      return cipher.notes;
    case "privateKey":
      return cipher.sshKey?.privateKey;
    case "publicKey":
      return cipher.sshKey?.publicKey;
    case "keyFingerprint":
      return cipher.sshKey?.keyFingerprint;
    case "nameOnAccount":
      return cipher.bankAccount?.nameOnAccount;
    case "accountNumber":
      return cipher.bankAccount?.accountNumber;
    case "routingNumber":
      return cipher.bankAccount?.routingNumber;
    case "branchNumber":
      return cipher.bankAccount?.branchNumber;
    case "pin":
      return cipher.bankAccount?.pin;
    case "iban":
      return cipher.bankAccount?.iban;
    case "swiftCode":
      return cipher.bankAccount?.swiftCode;
    case "firstNameLicense":
      return cipher.driversLicense?.firstName;
    case "middleNameLicense":
      return cipher.driversLicense?.middleName;
    case "lastNameLicense":
      return cipher.driversLicense?.lastName;
    case "licenseNumber":
      return cipher.driversLicense?.licenseNumber;
    case "passportNumber":
      return cipher.passport?.passportNumber;
    case "nationalIdentificationNumber":
      return cipher.passport?.nationalIdentificationNumber;
    case "givenName":
      return cipher.passport?.givenName;
    case "surname":
      return cipher.passport?.surname;
    default:
      return null;
  }
}
