import { useState } from 'react';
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
import { SOURCES } from '../../lib/sources';
import { axisTicks, domainEnd, type DayStart, type StatsRow } from '../../lib/stats';
import { TOOLTIP_STYLES } from '../../lib/chartTooltip';

interface SourceStatsChartProps {
  fuels: Fuel[];
  rows: StatsRow[];
  days: DayStart[];
}

export function SourceStatsChart({ fuels, rows, days }: SourceStatsChartProps) {
  const { timeZone } = useTimeZone();
  const { t, locale } = useI18n();
  const single = fuels.length === 1 ? fuels[0]! : null;
  const names = fuels.map((fuel) => t(`fuel.${fuel}`)).join(', ');
  // The slider below the chart picks which part of all the days is shown (indexes of the rows).
  const [brush, setBrush] = useState<{ start: number; end: number } | null>(null);
  const lastIndex = Math.max(0, rows.length - 1);
  const firstShown = Math.min(brush?.start ?? 0, lastIndex);
  const lastShown = Math.min(brush?.end ?? lastIndex, lastIndex);
  const start = rows[firstShown]?.t ?? 0;
  const end = domainEnd(rows.slice(0, lastShown + 1));
  const ticks = axisTicks(days, end).filter((tick) => tick >= start);
  const numbers = (key: Fuel) => rows.flatMap((row) => (row[key] == null ? [] : [row[key] as number]));
  const domain = percentDomain(
    fuels.flatMap((fuel) => numbers(fuel)),
    true,
  );

  const label = t(single ? 'stats.chartLabel' : 'stats.chartLabelMany', { fuel: names });
  // The columns of the table are the lines of the chart, with the same names.
  const columns = fuels.map((fuel) => ({
    key: fuel,
    name: t('stats.seriesMix', { fuel: t(`fuel.${fuel}`) }),
  }));
  // A row that only marks a gap in the data has nothing to read out.
  const dataRows = rows.filter((row) => columns.some(({ key }) => row[key] != null));

  return (
    <>
      <div className="chart" role="img" aria-label={label}>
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
            <YAxis domain={domain} unit="%" width={48} />
            <Tooltip
              {...TOOLTIP_STYLES}
              labelFormatter={(value) => formatDateTime(Number(value), timeZone)}
              formatter={(value) => formatPercent(Number(value))}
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
            {fuels.map((fuel) => (
              <Line
                key={fuel}
                type="monotone"
                dataKey={fuel}
                name={t('stats.seriesMix', { fuel: t(`fuel.${fuel}`) })}
                stroke={SOURCES[fuel].color}
                strokeWidth={2}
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
              tickFormatter={(value: number) => formatDateTime(value, timeZone)}
              startIndex={firstShown}
              endIndex={lastShown}
              onChange={(range) =>
                setBrush({ start: range.startIndex ?? 0, end: range.endIndex ?? lastIndex })
              }
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {/* The chart is a picture for a screen reader; the same numbers as a table. */}
      <table className="visually-hidden">
        <caption>{label}</caption>
        <thead>
          <tr>
            <th scope="col">{t('chart.slotStart')}</th>
            {columns.map(({ key, name }) => (
              <th key={key} scope="col">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dataRows.map((row) => (
            <tr key={row.t}>
              <th scope="row">{formatDateTime(row.t, timeZone)}</th>
              {columns.map(({ key }) => (
                <td key={key}>{row[key] == null ? '–' : formatPercent(row[key])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
