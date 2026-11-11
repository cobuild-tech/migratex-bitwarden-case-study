import { formatDate } from "@angular/common";
import {
  ImgHTMLAttributes,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { combineLatest, map, Observable, of } from "rxjs";

import { SYSTEM_THEME_OBSERVABLE } from "@bitwarden/angular/services/injection-tokens";
import { Unassigned } from "@bitwarden/common/admin-console/models/collections";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { Theme } from "@bitwarden/common/platform/enums";
import { ThemeStateService } from "@bitwarden/common/platform/theming/theme-state.service";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import {
  ChipAction,
  ColorPassword,
  cx,
  IconButton,
  Item,
  ItemAction,
  Tooltip,
  useCopyClick,
} from "@bitwarden/react-components";
import {
  ServiceToken,
  useI18n,
  useNavigate,
  useObservable,
  useOptionalService,
  useService,
} from "@bitwarden/react-core";

import { getOrgIconForTier, OrgIconSize } from "../components/org-icon.directive";
import { truncateFilename } from "../components/truncated-filename/truncate-filename";

// ---------------------------------------------------------------------------------------------
// OrgIcon (`[appOrgIcon]`)
// ---------------------------------------------------------------------------------------------

const orgIconSizes: Record<OrgIconSize, string> = { default: "", small: "bwi-sm", large: "bwi-lg" };

/** The classes `OrgIconDirective` binds on its host. */
export function orgIconClasses(tierType: ProductTierType, size: OrgIconSize = "default"): string {
  return cx("bwi", orgIconSizes[size] ?? "", getOrgIconForTier(tierType));
}

export function OrgIcon({
  tierType,
  size = "default",
  className,
  title,
}: {
  tierType: ProductTierType;
  size?: OrgIconSize;
  className?: string;
  title?: string;
}) {
  return (
    <i
      aria-hidden="true"
      className={cx(className, orgIconClasses(tierType, size))}
      title={title}
    />
  );
}

// ---------------------------------------------------------------------------------------------
// Dark image source (`[appDarkImgSrc]`)
// ---------------------------------------------------------------------------------------------

const SystemTheme = SYSTEM_THEME_OBSERVABLE as unknown as ServiceToken<Observable<Theme>>;

/** Whether the applied theme (selected theme, or the system theme for "system") is dark. */
export function useDarkTheme(): boolean {
  const themeService = useService(ThemeStateService);
  const systemTheme$ = useOptionalService(SystemTheme);
  const dark$ = useMemo(
    () =>
      combineLatest([themeService.selectedTheme$, systemTheme$ ?? of<Theme>("light")]).pipe(
        map(([theme, system]) => (theme === "system" ? system : theme) === "dark"),
      ),
    [themeService, systemTheme$],
  );
  return useObservable(dark$, false);
}

/** `<img src appDarkImgSrc>`: swaps to `darkSrc` while the dark theme is applied. */
export function DarkImage({
  src,
  darkSrc,
  ...rest
}: ImgHTMLAttributes<HTMLImageElement> & { src: string; darkSrc: string }) {
  const dark = useDarkTheme();
  return <img {...rest} src={dark ? darkSrc : src} />;
}

// ---------------------------------------------------------------------------------------------
// TruncatedFilename (`bit-truncated-filename`)
// ---------------------------------------------------------------------------------------------

let measureCanvas: HTMLCanvasElement | undefined;
function measureContext(): CanvasRenderingContext2D | null {
  measureCanvas ??= document.createElement("canvas");
  try {
    return measureCanvas.getContext("2d");
  } catch {
    // jsdom without canvas support.
    return null;
  }
}

/** `TruncatedFilenameComponent.recalculate()`: the text that fits `el`'s width. */
export function fitFilename(name: string, el: HTMLElement | null): string {
  if (!name || !el) {
    return name ?? "";
  }
  const availableWidth = el.clientWidth;
  if (availableWidth <= 0) {
    return name;
  }
  const ctx = measureContext();
  if (!ctx) {
    return name;
  }
  const style = getComputedStyle(el);
  ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const fullWidth = Math.round(ctx.measureText(name).width);
  if (fullWidth <= availableWidth) {
    return name;
  }
  const avgCharWidth = fullWidth / name.length;
  let maxChars = Math.max(5, Math.floor(availableWidth / avgCharWidth));
  let truncated = truncateFilename(name, maxChars);
  while (ctx.measureText(truncated).width > availableWidth && maxChars > 5) {
    maxChars--;
    truncated = truncateFilename(name, maxChars);
  }
  return truncated;
}

/** Middle-truncates a filename to its container, keeping the extension. Full name in tooltip. */
export function TruncatedFilename({ filename }: { filename: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [displayText, setDisplayText] = useState(filename ?? "");

  const recalculate = useCallback(
    () => setDisplayText(fitFilename(filename, ref.current)),
    [filename],
  );

  useLayoutEffect(recalculate, [recalculate]);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(() => recalculate());
    observer.observe(el);
    return () => observer.disconnect();
  }, [recalculate]);

  return (
    <Tooltip content={filename}>
      <span
        ref={ref}
        className="tw-block tw-flex-1 tw-min-w-0 tw-overflow-hidden tw-whitespace-nowrap tw-relative"
        aria-label={filename}
      >
        {/* Invisible full text drives intrinsic width so ResizeObserver fires */}
        <span className="tw-invisible" aria-hidden="true">
          {filename}
        </span>
        <span className="tw-absolute tw-inset-0">{displayText}</span>
      </span>
    </Tooltip>
  );
}

// ---------------------------------------------------------------------------------------------
// OrganizationNameBadge (`app-org-badge`)
// ---------------------------------------------------------------------------------------------

/** `EllipsisPipe` with its defaults (`completeWords = false`, `"..."`). */
export function ellipsis(value: string, limit = 25, suffix = "..."): string {
  if (value.length <= limit) {
    return value;
  }
  return value.substring(0, limit - suffix.length) + suffix;
}

export type OrganizationNameBadgeProps = {
  organizationId?: string;
  organizationName?: string | null;
  disabled?: boolean;
};

/** Chip that filters the current route by organization (`?organizationId=`, merged). */
export function OrganizationNameBadge({
  organizationId,
  organizationName,
  disabled = false,
}: OrganizationNameBadgeProps) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const name = organizationName == null || organizationName === "" ? t("me") : organizationName;
  const a11y = t("ownerBadgeA11yDescription", name);
  return (
    <ChipAction
      type="button"
      disabled={disabled}
      title={a11y}
      aria-label={a11y}
      label={ellipsis(name, 13)}
      onClick={() => {
        if (disabled) {
          return;
        }
        void navigate([], {
          relative: true,
          queryParams: { organizationId: organizationId ?? Unassigned },
          queryParamsHandling: "merge",
        });
      }}
    />
  );
}

// ---------------------------------------------------------------------------------------------
// PasswordHistoryView (`vault-password-history-view`)
// ---------------------------------------------------------------------------------------------

function HistoryCopyButton({ password }: { password: string }) {
  const { t } = useI18n();
  const copy = useCopyClick({ value: password, valueLabel: t("password"), showToast: true });
  return (
    <IconButton
      type="button"
      icon="bwi-clone"
      label={t("copyPassword")}
      onClick={(event) => {
        // `appStopClick`
        event.preventDefault();
        event.stopPropagation();
        copy();
      }}
    />
  );
}

export function PasswordHistoryView({ cipher }: { cipher: CipherView }) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const history = cipher.passwordHistory ?? [];

  if (!history.length) {
    return (
      <div className="tw-absolute tw-top-1/2 tw-left-1/2 tw-transform tw--translate-x-1/2 tw--translate-y-1/2 tw-text-center">
        <p>{t("noPasswordsInList")}</p>
      </div>
    );
  }
  return (
    <div>
      {history.map((h, index) => (
        <Item
          key={index}
          end={
            <ItemAction>
              <HistoryCopyButton password={h.password} />
            </ItemAction>
          }
        >
          <div className="tw-pl-3 tw-py-2">
            <ColorPassword className="tw-text-base" password={h.password} showCount={false} />
            <div className="tw-text-sm tw-text-muted">
              {h.lastUsedDate == null
                ? ""
                : formatDate(h.lastUsedDate, "medium", i18n.translationLocale)}
            </div>
          </div>
        </Item>
      ))}
    </div>
  );
}
