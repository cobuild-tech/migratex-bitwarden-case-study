import { Card, Skeleton, SkeletonGroup, SkeletonText } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

/** Skeleton of one activity card; widths differ per card as in the Angular template. */
function CardSkeleton({
  titleWidth,
  valueWidth,
  footerWidth,
}: {
  titleWidth: string;
  valueWidth: string;
  footerWidth: string;
}) {
  return (
    <div className="tw-flex tw-flex-col">
      <Skeleton className={`tw-h-6 ${titleWidth} tw-mb-4`} />
      <Skeleton className={`tw-h-9 ${valueWidth} tw-mb-4`} />
      <SkeletonText lines={2} className="tw-w-full tw-mb-4" />
      <Skeleton className={`tw-h-6 ${footerWidth}`} />
    </div>
  );
}

/**
 * React port of `<dirt-page-loading>`: a skeleton of the header, tabs and activity cards.
 * The Angular `:leave` fade-out is not ported (React unmounts immediately).
 */
export function PageLoading() {
  const { t } = useI18n();

  return (
    <>
      <div className="tw-sr-only" role="status">
        {t("loading")}
      </div>

      <div className="tw-min-h-screen tw-flex tw-flex-col">
        <header>
          <Skeleton className="tw-h-10 tw-w-48 tw-mb-2" />
          <Skeleton className="tw-h-5 tw-w-96 tw-mb-2" />
          <div className="tw-bg-primary-100 tw-rounded-lg tw-w-full tw-px-8 tw-py-4 tw-my-4 tw-flex tw-items-center tw-gap-4">
            <Skeleton className="tw-size-5" />
            <Skeleton className="tw-h-4 tw-flex-1 tw-max-w-md" />
            <Skeleton className="tw-h-8 tw-w-32" />
          </div>
        </header>

        <div className="tw-flex-1 tw-flex tw-flex-col">
          <div className="tw-flex tw-gap-6 tw-mb-6">
            <Skeleton className="tw-h-10 tw-w-24" />
            <Skeleton className="tw-h-10 tw-w-32" />
            <Skeleton className="tw-h-10 tw-w-40" />
          </div>

          <ul className="tw-inline-grid tw-grid-cols-3 tw-gap-6 tw-m-0 tw-p-0 tw-w-full tw-auto-cols-auto tw-list-none">
            <li className="tw-col-span-1">
              <Card className="tw-h-56">
                <div className="tw-flex tw-flex-col">
                  <Skeleton className="tw-h-6 tw-w-48 tw-mb-2" />
                  <Skeleton className="tw-h-9 tw-w-full tw-mb-2" />
                  <SkeletonText lines={2} className="tw-w-3/4" />
                </div>
              </Card>
            </li>
            <li className="tw-col-span-1">
              <Card className="tw-h-56">
                <CardSkeleton titleWidth="tw-w-32" valueWidth="tw-w-24" footerWidth="tw-w-40" />
              </Card>
            </li>
            <li className="tw-col-span-1">
              <Card className="tw-h-56">
                <CardSkeleton titleWidth="tw-w-36" valueWidth="tw-w-32" footerWidth="tw-w-44" />
              </Card>
            </li>
            <li className="tw-col-span-1">
              <Card className="tw-h-56">
                <div className="tw-flex tw-flex-col">
                  <Skeleton className="tw-h-6 tw-w-44 tw-mb-4" />
                  <SkeletonGroup
                    className="tw-mb-4"
                    start={<Skeleton edgeShape="circle" className="tw-size-5" />}
                  >
                    <Skeleton className="tw-h-9 tw-w-28" />
                  </SkeletonGroup>
                  <SkeletonText lines={2} className="tw-w-full tw-mb-4" />
                  <Skeleton className="tw-h-8 tw-w-28" />
                </div>
              </Card>
            </li>
          </ul>
        </div>
      </div>
    </>
  );
}
