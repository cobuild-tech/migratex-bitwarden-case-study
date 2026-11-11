import { ReactNode } from "react";

import { HostAttributes } from "../shared/host-elements";
import { cx } from "../shared/cx";

export type SkeletonProps = HostAttributes & {
  /** The shape of the corners of the skeleton element */
  edgeShape?: "box" | "circle";
  /** Size the skeleton with classes, e.g. `tw-w-40 tw-h-8`. */
  className?: string;
};

/** A placeholder shape for content that is loading. Not for interactive elements. */
export function Skeleton({ edgeShape = "box", className, ...rest }: SkeletonProps) {
  return (
    <bit-skeleton {...rest} className={cx(className, "tw-block")}>
      <div
        className={cx(
          "tw-size-full tw-bg-secondary-100 tw-animate-pulse",
          edgeShape === "box" && "tw-rounded",
          edgeShape === "circle" && "tw-rounded-full",
        )}
        aria-hidden="true"
      ></div>
    </bit-skeleton>
  );
}

export type SkeletonTextProps = HostAttributes & {
  /** The number of text lines to display */
  lines?: number;
  className?: string;
};

/** Skeleton lines standing in for text. The last of several lines is a third wide. */
export function SkeletonText({ lines = 1, className, ...rest }: SkeletonTextProps) {
  return (
    <bit-skeleton-text {...rest} className={cx(className, "tw-block")}>
      <div className="tw-w-full tw-flex tw-flex-col tw-gap-2">
        {[...Array(lines).keys()].map((i) => {
          const first = i === 0;
          const last = i === lines - 1;
          return (
            <Skeleton
              key={i}
              className={cx(
                "tw-h-3",
                (first || !last) && "tw-w-full",
                !first && last && "tw-w-1/3",
              )}
            />
          );
        })}
      </div>
    </bit-skeleton-text>
  );
}

export type SkeletonGroupProps = HostAttributes & {
  start?: ReactNode;
  end?: ReactNode;
  children?: ReactNode;
  className?: string;
};

/** Arranges skeletons like the table and item components: start, default and end slots. */
export function SkeletonGroup({ start, end, children, className, ...rest }: SkeletonGroupProps) {
  return (
    <bit-skeleton-group {...rest} className={cx(className, "tw-block")}>
      <div className="tw-flex tw-flex-row tw-justify-between tw-gap-2">
        <div className="tw-flex tw-gap-2 tw-w-full">
          {start}
          {children}
        </div>
        {end}
      </div>
    </bit-skeleton-group>
  );
}
