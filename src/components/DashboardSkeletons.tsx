import React from 'react';

const KPI_SKELETON_SLOTS: Array<{hasTrend?: boolean; hasAction?: boolean; valueWidth: string}> = [
  {hasTrend: true, valueWidth: 'w-28 sm:w-32'},
  {valueWidth: 'w-28 sm:w-32'},
  {hasTrend: true, valueWidth: 'w-28 sm:w-32'},
  {valueWidth: 'w-24 sm:w-28'},
  {valueWidth: 'w-24 sm:w-28'},
  {valueWidth: 'w-16 sm:w-20'},
  {valueWidth: 'w-20 sm:w-24'},
  {hasAction: true, valueWidth: 'w-14'},
  {hasAction: true, valueWidth: 'w-14'},
  {hasAction: true, valueWidth: 'w-14'},
];

const CHART_BAR_PAIRS: Array<{a: string; b: string; hideOnMobile?: boolean}> = [
  {a: 'h-[42%]', b: 'h-[66%]'},
  {a: 'h-[58%]', b: 'h-[48%]'},
  {a: 'h-[34%]', b: 'h-[76%]'},
  {a: 'h-[70%]', b: 'h-[86%]'},
  {a: 'h-[52%]', b: 'h-[62%]'},
  {a: 'h-[64%]', b: 'h-[92%]'},
  {a: 'h-[45%]', b: 'h-[58%]', hideOnMobile: true},
  {a: 'h-[74%]', b: 'h-[80%]', hideOnMobile: true},
];

export const DashboardKpiGridSkeleton: React.FC = React.memo(() => (
  <div
    className="grid grid-cols-2 gap-2.5 sm:gap-3.5 md:grid-cols-3 xl:grid-cols-5"
    aria-busy="true"
    aria-label="Memuat ringkasan statistik apotek"
  >
    {KPI_SKELETON_SLOTS.map((slot, idx) => (
      <div
        key={idx}
        aria-hidden="true"
        className="min-h-[84px] rounded-2xl border border-slate-200 bg-white p-3 sm:min-h-[96px] sm:p-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="skeleton-shimmer h-3 w-20 rounded-md sm:h-3.5 sm:w-24" />
          {slot.hasTrend && <div className="skeleton-shimmer h-3 w-10 rounded-md sm:h-3.5 sm:w-11" />}
        </div>
        <div className={`skeleton-shimmer mt-1.5 h-5 rounded-lg sm:mt-2 sm:h-7 ${slot.valueWidth}`} />
        {slot.hasAction && <div className="skeleton-shimmer mt-1 hidden h-3.5 w-20 rounded-md sm:block" />}
      </div>
    ))}
  </div>
));

DashboardKpiGridSkeleton.displayName = 'DashboardKpiGridSkeleton';

export const DashboardChartBodySkeleton: React.FC<{showAxisTicks?: boolean}> = React.memo(
  ({showAxisTicks = true}) => (
    <div
      className="relative flex h-[230px] w-full flex-col justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 pt-4 pb-3 dark:border-slate-800/80 dark:bg-slate-950/40"
      aria-busy="true"
      aria-hidden="true"
    >
      <div className="relative flex flex-1 gap-3">
        {showAxisTicks && (
          <div className="hidden w-11 shrink-0 flex-col justify-between py-1 sm:flex">
            <div className="skeleton-shimmer ml-auto h-2.5 w-9 rounded-sm" />
            <div className="skeleton-shimmer ml-auto h-2.5 w-8 rounded-sm" />
            <div className="skeleton-shimmer ml-auto h-2.5 w-9 rounded-sm" />
            <div className="skeleton-shimmer ml-auto h-2.5 w-7 rounded-sm" />
            <div className="skeleton-shimmer ml-auto h-2.5 w-5 rounded-sm" />
          </div>
        )}

        <div className="relative flex flex-1 items-end gap-2 sm:gap-3">
          {/* Gridline latar */}
          <div className="pointer-events-none absolute inset-0 flex flex-col justify-between py-1">
            {[0, 1, 2, 3, 4].map((line) => (
              <div
                key={line}
                className="w-full border-b border-dashed border-slate-200/80 dark:border-slate-800"
              />
            ))}
          </div>

          {/* Batang perbandingan berpasangan */}
          {CHART_BAR_PAIRS.map((pair, idx) => (
            <div
              key={idx}
              className={`relative z-10 flex h-full flex-1 flex-col items-center justify-end gap-2 ${
                pair.hideOnMobile ? 'hidden sm:flex' : 'flex'
              }`}
            >
              <div className="flex h-full w-full items-end justify-center gap-1 pt-2">
                <div className={`skeleton-shimmer w-2.5 rounded-t-sm sm:w-3.5 ${pair.a}`} />
                <div className={`skeleton-shimmer w-2.5 rounded-t-sm sm:w-3.5 ${pair.b}`} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Label sumbu X */}
      <div className={`mt-2 flex items-center gap-2 sm:gap-3 ${showAxisTicks ? 'sm:pl-14' : ''}`}>
        {CHART_BAR_PAIRS.map((pair, idx) => (
          <div
            key={idx}
            className={`flex-1 justify-center ${pair.hideOnMobile ? 'hidden sm:flex' : 'flex'}`}
          >
            <div className="skeleton-shimmer h-2.5 w-7 rounded-sm sm:w-8" />
          </div>
        ))}
      </div>
    </div>
  ),
);

DashboardChartBodySkeleton.displayName = 'DashboardChartBodySkeleton';

export const DashboardTableCardSkeleton: React.FC = React.memo(() => (
  <section
    className="min-h-[280px] rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900"
    aria-busy="true"
    aria-hidden="true"
  >
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <div className="skeleton-shimmer h-4 w-4 rounded-sm" />
        <div className="skeleton-shimmer h-4 w-44 rounded-md" />
      </div>
      <div className="skeleton-shimmer h-7 w-16 rounded-lg" />
    </div>

    <div className="mt-4 space-y-2.5">
      <div className="grid grid-cols-4 gap-3 border-b border-slate-200 pb-2 dark:border-slate-800">
        <div className="skeleton-shimmer h-3 w-20 rounded-sm" />
        <div className="skeleton-shimmer h-3 w-14 rounded-sm" />
        <div className="skeleton-shimmer ml-auto h-3 w-12 rounded-sm" />
        <div className="skeleton-shimmer ml-auto h-3 w-14 rounded-sm" />
      </div>
      {Array.from({length: 5}).map((_, idx) => (
        <div
          key={idx}
          className="grid grid-cols-4 items-center gap-3 border-b border-slate-100 py-2 last:border-b-0 dark:border-slate-800/80"
        >
          <div className="skeleton-shimmer h-3.5 w-full max-w-[140px] rounded-sm" />
          <div className="skeleton-shimmer h-3.5 w-16 rounded-sm" />
          <div className="skeleton-shimmer ml-auto h-3.5 w-14 rounded-sm" />
          <div className="skeleton-shimmer ml-auto h-3.5 w-16 rounded-sm" />
        </div>
      ))}
    </div>
  </section>
));

DashboardTableCardSkeleton.displayName = 'DashboardTableCardSkeleton';

export const DashboardTopListCardSkeleton: React.FC = React.memo(() => (
  <section
    className="min-h-[228px] rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900"
    aria-busy="true"
    aria-hidden="true"
  >
    <div className="skeleton-shimmer h-4 w-40 rounded-md" />
    <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
      {Array.from({length: 5}).map((_, idx) => (
        <div key={idx} className="flex items-center justify-between gap-3 py-2.5">
          <div className="skeleton-shimmer h-3.5 w-44 rounded-sm" />
          <div className="skeleton-shimmer h-3.5 w-20 rounded-sm" />
        </div>
      ))}
    </div>
  </section>
));

DashboardTopListCardSkeleton.displayName = 'DashboardTopListCardSkeleton';
