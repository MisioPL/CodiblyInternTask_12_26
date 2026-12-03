import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DayMix, Fuel } from '../../api/types';
import { formatDayLabel } from '../../lib/format';
import { FUEL_ORDER, SOURCES } from '../../lib/sources';

type ChartRow = { day: string } & Partial<Record<Fuel, number>>;

function toChartRows(days: DayMix[]): ChartRow[] {
  return days.map((day) => ({
    day: formatDayLabel(day.date),
    ...Object.fromEntries(day.mix.map((share) => [share.fuel, share.perc])),
  }));
}

export function EnergyMixChart({ days }: { days: DayMix[] }) {
  return (
    <div className="chart" role="img" aria-label="Miks energetyczny w kolejnych dniach">
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={toChartRows(days)} layout="vertical" margin={{ left: 8, right: 16 }}>
          <CartesianGrid horizontal={false} strokeOpacity={0.3} />
          <XAxis type="number" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} unit="%" />
          <YAxis type="category" dataKey="day" width={90} />
          <Tooltip
            shared={false}
            formatter={(value) => `${Number(value).toFixed(1)}%`}
            itemStyle={{ color: 'var(--text)' }}
          />
          <Legend />
          {FUEL_ORDER.map((fuel) => (
            <Bar
              key={fuel}
              dataKey={fuel}
              name={SOURCES[fuel].label}
              stackId="mix"
              fill={SOURCES[fuel].color}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
