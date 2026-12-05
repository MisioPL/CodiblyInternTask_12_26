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
import { axisTicks, domainEnd, type DayStart, type SourcePoint } from '../../lib/stats';
import { TOOLTIP_STYLES } from '../../lib/chartTooltip';

interface SourceStatsChartProps {
  fuel: Fuel;
  points: SourcePoint[];
  days: DayStart[];
}

export function SourceStatsChart({ fuel, points, days }: SourceStatsChartProps) {
  const { timeZone } = useTimeZone();
  const { t, locale } = useI18n();
  const meta = SOURCES[fuel];
  const fuelName = t(`fuel.${fuel}`);
  const start = points[0]?.t ?? 0;
  const end = domainEnd(points);
  const values = points.flatMap((point) => (point.perc === null ? [] : [point.perc]));
  const cleanValues = points.flatMap((point) => (point.shareOfClean === null ? [] : [point.shareOfClean]));
  const showClean = meta.clean && cleanValues.length > 0;
  const domain = percentDomain([...values, ...cleanValues], true);

  return (
    <div className="chart" role="img" aria-label={t('stats.chartLabel', { fuel: fuelName })}>
      <ResponsiveContainer width="100%" height={300}>
        <LineChart data={points} margin={{ left: 0, right: 16, top: 16 }}>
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
            labelFormatter={(value) => formatDateTime(Number(value), timeZone, locale)}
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
          <Line
            type="monotone"
            dataKey="perc"
            name={t('stats.seriesMix', { fuel: fuelName })}
            stroke={meta.color}
            strokeWidth={2}
            dot={false}
            connectNulls={false}
            isAnimationActive={false}
          />
          {showClean && (
            <Line
              type="monotone"
              dataKey="shareOfClean"
              name={t('stats.seriesClean', { fuel: fuelName })}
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
  );
}
