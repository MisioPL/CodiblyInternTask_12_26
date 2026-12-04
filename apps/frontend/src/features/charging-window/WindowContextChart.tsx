import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ContextSlot } from '../../api/types';
import { SLOT_MS, percentDomain, toContextPoints } from '../../lib/chart';
import { formatDateTime, formatTime } from '../../lib/format';

interface WindowContextChartProps {
  context: ContextSlot[];
  start: string;
  end: string;
}

export function WindowContextChart({ context, start, end }: WindowContextChartProps) {
  const points = toContextPoints(context);
  const startMs = new Date(start).getTime();
  const endMs = new Date(end).getTime();
  const first = points[0]?.t ?? startMs;
  const last = (points.at(-1)?.t ?? endMs) + SLOT_MS;

  return (
    <div className="chart" role="img" aria-label="Udział czystej energii wokół najlepszego okna">
      <ResponsiveContainer width="100%" height={260}>
        <AreaChart data={points} margin={{ left: 0, right: 16 }}>
          <CartesianGrid strokeOpacity={0.3} />
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={[Math.min(first, startMs), Math.max(last, endMs)]}
            tickFormatter={(value: number) => formatTime(value)}
          />
          <YAxis domain={percentDomain(context.map((slot) => slot.cleanShare))} unit="%" width={48} />
          <Tooltip
            labelFormatter={(value) => formatDateTime(Number(value))}
            formatter={(value) => [`${Number(value).toFixed(1)}%`, 'Czysta energia']}
          />
          <ReferenceArea x1={startMs} x2={endMs} fill="#2f9e44" fillOpacity={0.25} />
          <Area
            type="stepAfter"
            dataKey="cleanShare"
            stroke="#2f9e44"
            fill="#2f9e44"
            fillOpacity={0.15}
            connectNulls={false}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
