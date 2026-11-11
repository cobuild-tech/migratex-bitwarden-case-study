import { useEffect, useMemo, useRef } from "react";
import { map, Observable, of } from "rxjs";

import { TotpService } from "@bitwarden/common/vault/abstractions/totp.service";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { TotpInfo } from "@bitwarden/common/vault/services/totp.service";
import { cx, Typography } from "@bitwarden/react-components";
import { useObservable, useService } from "@bitwarden/react-core";

/** Splits a code longer than four digits in half: `"123456"` → `"123 456"`. */
export function formatTotpCode(code: string): string {
  if (code.length > 4) {
    const half = Math.floor(code.length / 2);
    return code.substring(0, half) + " " + code.substring(half);
  }
  return code;
}

/** `BitTotpCountdownComponent`'s mapping from a TOTP response to the display info. */
export function toTotpInfo(
  response: { code: string; period: number },
  nowMs: number = new Date().getTime(),
): TotpInfo {
  const epoch = Math.round(nowMs / 1000.0);
  const mod = epoch % response.period;
  return {
    totpCode: response.code,
    totpCodeFormatted: formatTotpCode(response.code),
    totpSec: response.period - mod,
    // Same rounding expression as the Angular component.
    totpDash: +(Math.round(((60 / response.period) * mod + "e+2") as unknown as number) + "e-2"),
    totpLow: response.period - mod <= 7,
  } as TotpInfo;
}

export type TotpCopyCode = { totpCode: string; totpCodeFormatted: string };

export type TotpCountdownProps = {
  cipher: CipherView;
  /** `(sendCopyCode)`: emitted for every code longer than four characters. */
  onSendCopyCode?: (code: TotpCopyCode) => void;
};

/** React port of `[bitTotpCountdown]`. */
export function TotpCountdown({ cipher, onSendCopyCode }: TotpCountdownProps) {
  const totpService = useService(TotpService);
  const totp = cipher?.login?.totp;
  const totpInfo$: Observable<TotpInfo | undefined> = useMemo(
    () => (totp ? totpService.getCode$(totp).pipe(map((r) => toTotpInfo(r))) : of(undefined)),
    [totp, totpService],
  );
  const info = useObservable(totpInfo$, undefined);

  // One emission per code tick (the snapshot can be recomputed for the same tick).
  const lastEmitted = useRef<string | null>(null);
  useEffect(() => {
    const key = info ? `${info.totpCode}|${info.totpSec}` : null;
    if (key === lastEmitted.current) {
      return;
    }
    lastEmitted.current = key;
    if (info?.totpCode && info.totpCode.length > 4) {
      onSendCopyCode?.({ totpCode: info.totpCode, totpCodeFormatted: info.totpCodeFormatted });
    }
    // Emit once per new code, like the `tap` in the Angular stream.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info]);

  if (!info) {
    return null;
  }
  const stroke = info.totpLow ? "tw-stroke-danger-600" : "tw-stroke-text-main";
  return (
    <div className="tw-flex tw-items-center tw-justify-center">
      <span className="tw-relative tw-flex tw-justify-center tw-items-center" aria-hidden="true">
        <Typography
          as="span"
          variant="helper"
          className={cx("tw-absolute", info.totpLow ? "tw-text-danger" : "tw-text-main")}
        >
          {info.totpSec}
        </Typography>
        <svg className="tw-size-7" transform="rotate(-90)" viewBox="0 0 28 28">
          <g>
            <circle
              className={cx("tw-fill-none", stroke)}
              r="9.5"
              cy="14"
              cx="14"
              strokeWidth="2"
              strokeDasharray="60"
              style={{ strokeDashoffset: `${info.totpDash}px` }}
            />
            <circle
              className={cx("tw-fill-none", stroke)}
              r="11"
              cy="14"
              cx="14"
              strokeWidth="1"
              strokeDasharray="71"
              strokeDashoffset="0"
            />
          </g>
        </svg>
      </span>
    </div>
  );
}
