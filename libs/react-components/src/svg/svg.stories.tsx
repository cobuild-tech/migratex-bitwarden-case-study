import type { Meta } from "@storybook/react-vite";

import * as SvgIcons from "@bitwarden/assets/svg";
import type { BitSvg } from "@bitwarden/assets/svg";

import { Svg } from "./svg";

export default {
  title: "Component Library/Svg",
  component: Svg,
} as Meta;

const {
  // Filtering out the few non-icons in the libs/assets/svg import, as the Angular story does
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  DynamicContentNotAllowedError: _DynamicContentNotAllowedError,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  isBitSvg,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  svg,
  ...Icons
}: {
  [key: string]: unknown;
} = SvgIcons;

export const Default = {
  render: (args: { icons: [string, BitSvg][] }) => (
    <div className="tw-bg-secondary-100 tw-p-2 tw-grid tw-grid-cols-[repeat(auto-fit,minmax(224px,1fr))] tw-gap-2">
      {args.icons.map(([name, content]) => (
        <div key={name} className="tw-size-56 tw-border tw-border-secondary-300 tw-rounded-md">
          <div className="tw-text-xs tw-text-center">{name}</div>
          <div className="tw-size-52 tw-w-full tw-content-center">
            <Svg content={content} />
          </div>
        </div>
      ))}
    </div>
  ),
  args: {
    icons: Object.entries(Icons) as [string, BitSvg][],
  },
};
