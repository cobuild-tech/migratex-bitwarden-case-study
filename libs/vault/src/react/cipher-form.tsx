import { MutableRefObject, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom, switchMap } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { CipherArchiveService } from "@bitwarden/common/vault/abstractions/cipher-archive.service";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { SubmitForm, ToastService, useSubmitForm } from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import type { CipherFormConfig } from "../cipher-form/abstractions/cipher-form-config.service";
import { CipherFormService } from "../cipher-form/abstractions/cipher-form.service";

import {
  applyCachedCipher,
  CipherFormCache,
  cannotSaveWithoutOrgs,
  initialUpdatedCipher,
  noopCipherFormCache,
  savedToastKey,
} from "./cipher-form-data";
import { AdditionalOptionsSection, ItemDetailsSection, NewItemNudge } from "./cipher-form-sections";
import { CipherFormContainer, CipherFormProvider, useCipherFormStore } from "./cipher-form-store";
import { renderBuiltInTypeSection } from "./cipher-form-type-sections";

export type CipherFormSubmitState = { loading: boolean; disabled: boolean };

/**
 * Overrides the type section for `config.cipherType`. Without it the form renders the built-in
 * section (login, card, identity, passport, driver's license, bank account, SSH key).
 */
export type CipherTypeSectionRenderer = (props: {
  config: CipherFormConfig;
  originalCipherView: CipherView | null;
}) => ReactNode;

export type CipherFormProps = {
  /** Connects an outside submit button (`<button form={formId}>`). */
  formId: string;
  config: CipherFormConfig;
  /** Return `false` to cancel the save. */
  beforeSubmit?: () => Promise<boolean>;
  onCipherSaved?: (cipher: CipherView) => void;
  onFormReady?: () => void;
  /** `submitBtn` loading/disabled, for a button outside the form. */
  onSubmitStateChange?: (state: CipherFormSubmitState) => void;
  /** `CipherFormCacheService`; web uses the no-op view cache. */
  cache?: CipherFormCache;
  renderTypeSection?: CipherTypeSectionRenderer;
  /** `[slot=attachment-button]`, shown in edit mode only. */
  attachmentButton?: ReactNode;
  /** Receives the form container (`patchCipher`, …), like a `viewChild(CipherFormComponent)`. */
  containerRef?: MutableRefObject<CipherFormContainer | null>;
  /** `(formStatusChange$)`: emitted when the form is disabled or re-enabled. */
  onFormStatusChange?: (status: "disabled" | "enabled") => void;
};

type Initialized = {
  original: CipherView | null;
  updated: CipherView;
};

/** React port of `vault-cipher-form`. */
export function CipherForm(props: CipherFormProps) {
  const formService = useService(CipherFormService);
  const cache = useMemo(() => props.cache ?? noopCipherFormCache(), [props.cache]);
  const [init, setInit] = useState<{ config: CipherFormConfig; value: Initialized } | null>(null);

  // `ngOnInit` / `ngOnChanges`: re-initialize (and re-create every section) per config.
  useEffect(() => {
    let cancelled = false;
    const { config } = props;
    void (async () => {
      let original: CipherView | null = null;
      let decrypted: CipherView | null = null;
      if (config.mode !== "add") {
        if (config.originalCipher == null) {
          throw new Error("Original cipher is required for edit or clone mode");
        }
        original = await formService.decryptCipher(config.originalCipher);
        // Decrypt again for a separate instance.
        decrypted = await formService.decryptCipher(config.originalCipher);
      }
      const updated = initialUpdatedCipher(config, decrypted);
      const fromCache = applyCachedCipher(config, updated, cache.getCachedCipherView());
      if (fromCache.clearCache) {
        cache.clearCache();
      }
      if (!cancelled) {
        setInit({ config, value: { original, updated: fromCache.cipher } });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.config, formService, cache]);

  if (init == null || init.config !== props.config) {
    return <form id={props.formId} />;
  }
  return <CipherFormBody key={0} {...props} cache={cache} init={init.value} />;
}

function SubmitStateReporter({
  onChange,
}: {
  onChange?: (state: CipherFormSubmitState) => void;
}): null {
  const state = useSubmitForm();
  const loading = !!state?.loading;
  const disabled = !!state?.disabled;
  useEffect(() => {
    onChange?.({ loading, disabled });
  }, [loading, disabled, onChange]);
  return null;
}

function CipherFormBody({
  formId,
  config,
  beforeSubmit,
  onCipherSaved,
  onFormReady,
  onSubmitStateChange,
  cache,
  init,
  renderTypeSection,
  attachmentButton,
  containerRef,
  onFormStatusChange,
}: CipherFormProps & { cache: CipherFormCache; init: Initialized }) {
  const { t } = useI18n();
  const toast = useService(ToastService);
  const accounts = useService(AccountService);
  const archive = useService(CipherArchiveService);
  const store = useCipherFormStore(config, init.original, init.updated, cache);

  useEffect(() => {
    if (containerRef) {
      containerRef.current = store.container;
    }
  }, [containerRef, store.container]);

  // `formStatusChange$` is a BehaviorSubject seeded with `null`: only real changes reach the host.
  const formDisabled = store.container.formDisabled;
  const reportedDisabled = useRef(false);
  useEffect(() => {
    if (formDisabled !== reportedDisabled.current) {
      reportedDisabled.current = formDisabled;
      onFormStatusChange?.(formDisabled ? "disabled" : "enabled");
    }
  }, [formDisabled, onFormStatusChange]);

  useEffect(() => {
    onFormReady?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async () => {
    if (cannotSaveWithoutOrgs(config)) {
      toast.showToast({ variant: "error", message: t("cannotSaveItemNoConfirmedOrgs") });
      return;
    }
    const invalid = store.invalidCount();
    if (store.isInvalid()) {
      store.touchAll();
      if (invalid > 0) {
        toast.showToast({
          variant: "error",
          title: null as unknown as string,
          message:
            invalid === 1
              ? t("singleFieldNeedsAttention")
              : t("multipleFieldsNeedAttention", invalid),
        });
      }
      return;
    }
    if (beforeSubmit && !(await beforeSubmit())) {
      return;
    }
    const userCanArchive = await firstValueFrom(
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => archive.userCanArchive$(userId)),
      ),
    );
    const cipher = store.updatedCipher();
    let restored = false;
    if (!userCanArchive && cipher.archivedDate) {
      cipher.archivedDate = null as unknown as Date;
      restored = true;
    }
    const saved = await formService.saveCipher(cipher, config);
    cache.clearCache();
    toast.showToast({
      variant: "success",
      title: null as unknown as string,
      message: t(savedToastKey(config, restored)),
    });
    onCipherSaved?.(saved);
  };
  const formService = useService(CipherFormService);

  return (
    <CipherFormProvider container={store.container}>
      <NewItemNudge configType={config.cipherType} />
      <SubmitForm id={formId} noValidate onSubmit={submit}>
        <SubmitStateReporter onChange={onSubmitStateChange} />
        <ItemDetailsSection />
        {renderTypeSection
          ? renderTypeSection({ config, originalCipherView: init.original })
          : renderBuiltInTypeSection(config.cipherType, config.mode, init.original)}
        <AdditionalOptionsSection disableSectionMargin={config.mode !== "edit"} />
        {config.mode === "edit" && attachmentButton}
      </SubmitForm>
    </CipherFormProvider>
  );
}
