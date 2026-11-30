export interface ScimApiKeyDialogData {
  organizationId: string;
  titleKey: string;
  isRotation: boolean;
}

export interface ScimApiKeyDialogResult {
  apiKey: string;
}
