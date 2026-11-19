import { useEffect } from "react";

import { BitSvg } from "@bitwarden/assets/svg";
import { Button, Svg } from "@bitwarden/react-components";

export type EmptyStateCardProps = {
  icon?: BitSvg | null;
  videoSrc?: string | null;
  title?: string;
  description?: string;
  /** `[title, description]` pairs, rendered as a numbered list. */
  benefits?: [string, string][];
  buttonText?: string;
  buttonAction?: (() => void) | null;
  /** Icon class string, e.g. `"bwi bwi-plus"`. */
  buttonIcon?: string;
};

/** React port of `<>`. */
export function EmptyStateCard({
  icon = null,
  videoSrc = null,
  title = "",
  description = "",
  benefits = [],
  buttonText = "",
  buttonAction = null,
  buttonIcon,
}: EmptyStateCardProps) {
  useEffect(() => {
    if (!title && process.env.NODE_ENV !== "production") {
      console.warn("EmptyStateCardComponent: title is required for proper display");
    }
    // Angular warns once, in ngOnInit.
  }, []);

  const media = (iconClassName: string) =>
    videoSrc ? (
      <video
        className="tw-size-full tw-rounded-lg"
        src={videoSrc}
        autoPlay
        loop
        muted
        playsInline
        aria-hidden="true"
      ></video>
    ) : icon ? (
      <div className="tw-size-full tw-flex tw-items-center tw-justify-center tw-bg-secondary-100 tw-rounded-lg">
        <Svg content={icon} className={iconClassName} aria-hidden="true" />
      </div>
    ) : null;

  return (
    <>
      <div
        className="tw-w-full tw-max-w-4xl tw-p-6 sm:tw-p-8 tw-bg-background tw-rounded-xl tw-border tw-border-solid tw-border-secondary-300 tw-flex tw-flex-col lg:tw-flex-row tw-gap-6 tw-items-center"
        data-testid="empty-state-card"
      >
        <div className="tw-flex-1 tw-flex tw-flex-col tw-gap-4 sm:tw-gap-5 tw-w-full lg:tw-w-auto">
          <div className="tw-text-main tw-text-lg sm:tw-text-xl tw-font-medium tw-leading-6 sm:tw-leading-7">
            {title}
          </div>

          {description && (
            <div className="tw-text-main tw-text-sm sm:tw-text-base tw-font-normal tw-leading-normal">
              {description}
            </div>
          )}
          {benefits.length > 0 && (
            <div className="tw-flex tw-flex-col tw-gap-4 sm:tw-gap-5" data-testid="benefits-list">
              {benefits.map((benefit, index) => (
                <div key={index} className="tw-flex tw-items-start tw-gap-3">
                  <div className="tw-size-8 sm:tw-size-9 tw-bg-secondary-100 tw-rounded-full tw-flex tw-justify-center tw-items-center tw-flex-shrink-0">
                    <div className="tw-text-center tw-text-main tw-text-sm sm:tw-text-base tw-font-medium tw-leading-normal">
                      {index + 1}
                    </div>
                  </div>
                  <div className="tw-flex-1 tw-pt-1 sm:tw-pt-1.5 tw-flex tw-flex-col tw-gap-1">
                    <div className="tw-text-main tw-text-sm sm:tw-text-base tw-font-medium tw-leading-normal">
                      {benefit[0]}
                    </div>
                    <div className="tw-text-main tw-text-xs tw-font-normal tw-leading-none">
                      {benefit[1]}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {buttonText && buttonAction && (
            <div className="tw-flex tw-justify-start">
              <Button
                type="button"
                buttonType="primary"
                className="tw-px-3 tw-py-1.5 sm:tw-px-4 tw-rounded-full tw-text-sm sm:tw-text-base"
                onClick={() => buttonAction()}
              >
                {buttonIcon && <i className={buttonIcon + " tw-mr-2"}></i>}
                {buttonText}
              </Button>
            </div>
          )}
        </div>

        {(videoSrc || icon) && (
          <>
            <div
              className="tw-hidden lg:tw-block tw-flex-shrink-0"
              data-testid="media-container-desktop"
            >
              <div className="tw-size-64 xl:tw-size-80 tw-relative">
                {media("tw-size-16 xl:tw-size-24 tw-text-muted")}
              </div>
            </div>
            <div
              className="tw-flex lg:tw-hidden tw-w-full tw-justify-center"
              data-testid="media-container-mobile"
            >
              <div className="tw-size-48 sm:tw-size-64 tw-relative">
                {media("tw-size-12 sm:tw-size-16 tw-text-muted")}
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
