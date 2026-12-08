import { useEffect, useRef, useState } from 'react';
import { HiddenTable } from '../../components/HiddenTable';
import {
  Brush,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Fuel } from '../../api/types';
import { percentDomain } from '../../lib/chart';
import { formatDateTime, formatDayLabel, formatPercent, formatTime } from '../../lib/format';
import { useI18n } from '../../i18n/I18nContext';
import { useTimeZone } from '../../lib/timeZoneContext';
import { axisTicks, domainEnd, type DayStart, type StatsRow } from '../../lib/stats';
import { buildSeries, type Measure, type Series } from '../../lib/statsSeries';
import { SLOT_MS } from '../../lib/time';
import { TOOLTIP_STYLES } from '../../lib/chartTooltip';

interface SourceStatsChartProps {
  fuels: Fuel[];
  // Which of the two shares are drawn (see usableMeasures).
  measures: readonly Measure[];
  rows: StatsRow[];
  days: DayStart[];
}

// How long the dates of the slider stay on the screen after it was last moved.
const BRUSH_HINT_MS = 1200;

export function SourceStatsChart({ fuels, measures, rows, days }: SourceStatsChartProps) {
  const { timeZone } = useTimeZone();
  const { t, locale } = useI18n();
  const single = fuels.length === 1;
  const names = fuels.map((fuel) => t(`fuel.${fuel}`)).join(', ');
  const series = buildSeries(fuels, measures);
  const nameOf = ({ name }: Series) =>
    name.fuel ? t(`stats.${name.id}`, { fuel: t(`fuel.${name.fuel}`) }) : t(`stats.${name.id}`);

  // The slider below the chart picks which part of all the days is shown (indexes of the rows).
  const [brush, setBrush] = useState<{ start: number; end: number } | null>(null);
  const lastIndex = Math.max(0, rows.length - 1);
  const firstShown = Math.min(brush?.start ?? 0, lastIndex);
  const lastShown = Math.min(brush?.end ?? lastIndex, lastIndex);
  const start = rows[firstShown]?.t ?? 0;
  const end = domainEnd(rows.slice(0, lastShown + 1));
  const ticks = axisTicks(days, end).filter((tick) => tick >= start);

  // The dates the slider covers are shown in a box only while it is being moved.
  const [moving, setMoving] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const showDates = () => {
    setMoving(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setMoving(false), BRUSH_HINT_MS);
  };
  useEffect(() => () => clearTimeout(hideTimer.current), []);

  const values = series.flatMap(({ key }) => rows.flatMap((row) => (row[key] == null ? [] : [row[key]])));
  const domain = percentDomain(values, true);

  const label = t(single ? 'stats.chartLabel' : 'stats.chartLabelMany', { fuel: names });
  // A row that only marks a gap in the data has nothing to read out.
  const dataRows = rows.filter((row) => series.some(({ key }) => row[key] != null));

  return (
    <>
      <div className="chart chart--stats" role="img" aria-label={label}>
        <ResponsiveContainer width="100%" height={300}>
          <LineChart data={rows} margin={{ left: 0, right: 16, top: 16 }}>
            <CartesianGrid strokeOpacity={0.3} />
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={[start, end]}
              ticks={ticks.length >= 2 ? ticks : undefined}
              tickFormatter={(value: number) => formatTime(value, timeZone)}
            />
            <YAxis domain={domain} tickFormatter={(value: number) => `${Math.round(value)}%`} width={60} />
            <Tooltip
              {...TOOLTIP_STYLES}
              labelFormatter={(value) => formatDateTime(Number(value), timeZone)}
              formatter={(value) => formatPercent(Number(value), locale)}
            />
            <Legend iconType="plainline" iconSize={24} />
            {days.slice(1).map((day) => (
              <ReferenceLine
                key={day.date}
                x={day.t}
                stroke="currentColor"
                strokeOpacity={0.4}
                label={{ value: formatDayLabel(day.date, locale), position: 'insideTopRight', fontSize: 12 }}
              />
            ))}
            {series.map((line) => (
              <Line
                key={line.key}
                type="monotone"
                dataKey={line.key}
                name={nameOf(line)}
                stroke={line.color}
                strokeWidth={line.total ? 3 : 2}
                // The share in the clean energy is dashed, the share in the mix is solid.
                strokeDasharray={line.measure === 'clean' ? '6 4' : undefined}
                dot={false}
                connectNulls={false}
                isAnimationActive={false}
              />
            ))}
            <Brush
              key={`${fuels.join()}-${rows.length}`}
              dataKey="t"
              height={28}
              travellerWidth={10}
              stroke="currentColor"
              // The dates are shown in the box below, and only while the slider is moved.
              tickFormatter={() => ''}
              startIndex={firstShown}
              endIndex={lastShown}
              onChange={(range) => {
                setBrush({ start: range.startIndex ?? 0, end: range.endIndex ?? lastIndex });
                showDates();
              }}
              onDragEnd={showDates}
            />
          </LineChart>
        </ResponsiveContainer>
        {moving && rows[firstShown] && (
          <div className="chart__dates" aria-hidden="true">
            <span>{formatDateTime(start, timeZone)}</span>
            <span aria-hidden="true">–</span>
            <span>{formatDateTime(end - SLOT_MS, timeZone)}</span>
          </div>
        )}
      </div>
      {/* The chart is a picture for a screen reader; the same numbers as a table. */}
      <HiddenTable caption={label}>
        <thead>
          <tr>
            <th scope="col">{t('chart.slotStart')}</th>
            {series.map((line) => (
              <th key={line.key} scope="col">
                {nameOf(line)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dataRows.map((row) => (
            <tr key={row.t}>
              <th scope="row">{formatDateTime(row.t, timeZone)}</th>
              {series.map(({ key }) => (
                <td key={key}>{row[key] == null ? '–' : formatPercent(row[key], locale)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </HiddenTable>
    </>
  );
}
