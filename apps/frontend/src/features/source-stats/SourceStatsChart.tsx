import {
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
  const meta = single ? SOURCES[single] : null;
  const start = rows[0]?.t ?? 0;
  const end = domainEnd(rows);
  const numbers = (key: 'total' | 'clean' | Fuel) =>
    rows.flatMap((row) => (row[key] == null ? [] : [row[key] as number]));
  const cleanValues = numbers('clean');
  // Shares of the clean energy are shown for one clean source; for several they would only crowd the chart.
  const showClean = meta?.clean === true && cleanValues.length > 0;
  const domain = percentDomain(
    [...numbers('total'), ...(single ? cleanValues : []), ...fuels.flatMap((fuel) => numbers(fuel))],
    true,
  );

  const label = t(single ? 'stats.chartLabel' : 'stats.chartLabelMany', { fuel: names });
  // The columns of the table are the lines of the chart, with the same names.
  const columns: { key: 'total' | 'clean' | Fuel; name: string }[] = [
    ...fuels.map((fuel) => ({ key: fuel, name: t('stats.seriesMix', { fuel: t(`fuel.${fuel}`) }) })),
    ...(!single ? [{ key: 'total' as const, name: t('stats.seriesTotal', { fuel: names }) }] : []),
    ...(showClean && single
      ? [{ key: 'clean' as const, name: t('stats.seriesClean', { fuel: names }) }]
      : []),
  ];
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
              ticks={axisTicks(days, end)}
              tickFormatter={(value: number) => formatTime(value, timeZone)}
            />
            <YAxis domain={domain} unit="%" width={48} />
            <Tooltip
              {...TOOLTIP_STYLES}
              labelFormatter={(value) => formatDateTime(Number(value), timeZone)}
              formatter={(value) => formatPercent(Number(value))}
            />
            <Legend />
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
            {!single && (
              <Line
                type="monotone"
                dataKey="total"
                name={t('stats.seriesTotal', { fuel: names })}
                stroke="currentColor"
                strokeWidth={3}
                dot={false}
                connectNulls={false}
                isAnimationActive={false}
              />
            )}
            {showClean && single && meta && (
              <Line
                type="monotone"
                dataKey="clean"
                name={t('stats.seriesClean', { fuel: names })}
                stroke={meta.color}
                strokeWidth={2}
                strokeDasharray="6 4"
                dot={false}
                connectNulls={false}
                isAnimationActive={false}
              />
            )}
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
