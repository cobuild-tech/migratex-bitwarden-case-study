import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";

import type { CipherFormConfig } from "../cipher-form/abstractions/cipher-form-config.service";

import type { CipherFormCache } from "./cipher-form-data";

/**
 * The React `CipherFormContainer`: one store for the whole form instead of a nested
 * `FormGroup` tree. Sections read the config and initial cipher from it, patch the cipher it
 * holds, and report how many of their fields are invalid (Angular's `registerChildForm` +
 * `countInvalidFields`).
 */
export type CipherFormContainer = {
  readonly config: CipherFormConfig;
  /** The original cipher being edited or cloned; `null` in add mode. */
  readonly originalCipherView: CipherView | null;
  /** The first login URI of the cipher being edited, or `null`. */
  readonly website: string | null;
  patchCipher(updateFn: (current: CipherView) => CipherView): void;
  /** The cached cipher when the form started with one, else the original cipher. */
  getInitialCipherView(): CipherView | null;
  initializedWithCachedCipher(): boolean;
  /** `cipherForm.disable()`: every control except the ones a section re-enables. */
  readonly formDisabled: boolean;
  disableFormFields(): void;
  /** Enables the form only when it was disabled at this level. */
  enableFormFields(): void;
  /** `registerChildForm`: a section's invalid-field count (0 when valid or disabled). */
  setInvalidCount(section: string, count: number, invalid?: boolean): void;
  /** Bumped by a failed submit: every section shows its errors (`markAllAsTouched`). */
  readonly touchAllVersion: number;
};

const CipherFormContext = createContext<CipherFormContainer | null>(null);

export function useCipherFormContainer(): CipherFormContainer {
  const container = useContext(CipherFormContext);
  if (container == null) {
    throw new Error("useCipherFormContainer must be used inside a CipherForm");
  }
  return container;
}

/** Reports a section's invalid-field count and clears it on unmount. */
export function useInvalidCount(section: string, count: number, invalid = count > 0) {
  const { setInvalidCount } = useCipherFormContainer();
  useEffect(() => {
    setInvalidCount(section, count, invalid);
  }, [section, count, invalid, setInvalidCount]);
  useEffect(() => () => setInvalidCount(section, 0, false), [section, setInvalidCount]);
}

export type CipherFormStore = {
  container: CipherFormContainer;
  /** The cipher as patched so far (the object Angular's `updatedCipherView` holds). */
  updatedCipher(): CipherView;
  setUpdatedCipher(cipher: CipherView): void;
  invalidCount(): number;
  /** Form validity is separate from the display count: Angular can report an invalid group with
   * zero countable fields, and that state must still block submission. */
  isInvalid(): boolean;
  touchAll(): void;
};

/** Builds the store; `CipherForm` owns one per initialization. */
export function useCipherFormStore(
  config: CipherFormConfig,
  originalCipherView: CipherView | null,
  initialCipher: CipherView,
  cache: CipherFormCache,
): CipherFormStore {
  const updated = useRef(initialCipher);
  const invalid = useRef(new Map<string, { count: number; invalid: boolean }>());
  const [website, setWebsite] = useState<string | null>(
    initialCipher.login?.uris?.[0]?.uri ?? null,
  );
  const [formDisabled, setFormDisabled] = useState(false);
  const disabledRef = useRef<"enabled" | "disabled" | null>(null);
  const [touchAllVersion, setTouchAllVersion] = useState(0);

  const patchCipher = useCallback(
    (updateFn: (current: CipherView) => CipherView) => {
      updated.current = updateFn(updated.current);
      cache.cacheCipherView(updated.current);
      setWebsite(updated.current?.login?.uris?.[0]?.uri ?? null);
    },
    [cache],
  );
  const setInvalidCount = useCallback((section: string, count: number, isInvalid = count > 0) => {
    invalid.current.set(section, { count, invalid: isInvalid });
  }, []);
  const disableFormFields = useCallback(() => {
    disabledRef.current = "disabled";
    setFormDisabled(true);
  }, []);
  const enableFormFields = useCallback(() => {
    if (disabledRef.current === "disabled") {
      disabledRef.current = "enabled";
      setFormDisabled(false);
    }
  }, []);
  const getInitialCipherView = useCallback(() => {
    const cached = cache.getCachedCipherView();
    return cached && cache.initializedWithValue ? cached : originalCipherView;
  }, [cache, originalCipherView]);
  const initializedWithCachedCipher = useCallback(() => cache.initializedWithValue, [cache]);

  const container = useMemo<CipherFormContainer>(
    () => ({
      config,
      originalCipherView,
      website,
      patchCipher,
      getInitialCipherView,
      initializedWithCachedCipher,
      formDisabled,
      disableFormFields,
      enableFormFields,
      setInvalidCount,
      touchAllVersion,
    }),
    [
      config,
      originalCipherView,
      website,
      patchCipher,
      getInitialCipherView,
      initializedWithCachedCipher,
      formDisabled,
      disableFormFields,
      enableFormFields,
      setInvalidCount,
      touchAllVersion,
    ],
  );

  return {
    container,
    updatedCipher: () => updated.current,
    setUpdatedCipher: (cipher) => {
      updated.current = cipher;
    },
    invalidCount: () =>
      formDisabled
        ? 0
        : Array.from(invalid.current.values()).reduce((total, state) => total + state.count, 0),
    isInvalid: () =>
      !formDisabled &&
      (invalid.current.size === 0 ||
        Array.from(invalid.current.values()).some((state) => state.invalid)),
    touchAll: () => setTouchAllVersion((v) => v + 1),
  };
}

export function CipherFormProvider({
  container,
  children,
}: {
  container: CipherFormContainer;
  children?: ReactNode;
}) {
  return <CipherFormContext.Provider value={container}>{children}</CipherFormContext.Provider>;
}
