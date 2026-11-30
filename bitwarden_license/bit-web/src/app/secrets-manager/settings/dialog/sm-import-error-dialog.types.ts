import { SecretsManagerImportError } from "../models/error/sm-import-error";

export interface SecretsManagerImportErrorDialogOperation {
  error: SecretsManagerImportError;
}
