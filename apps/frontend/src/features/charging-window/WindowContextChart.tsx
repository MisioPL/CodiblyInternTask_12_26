import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ContextSlot } from "../../api/types";
import { useI18n } from "../../i18n/I18nContext";
import { percentDomain, toContextPoints } from "../../lib/chart";
import { formatDateTime, formatPercent, formatTime } from "../../lib/format";
import { SLOT_MS } from '../../lib/time';
import { useTimeZone } from "../../lib/timeZoneContext";
import { TOOLTIP_STYLES } from "../../lib/chartTooltip";

interface WindowContextChartProps {
  context: ContextSlot[];
  start: string;
  end: string;
  // A second window drawn as a dashed outline, e.g. the ideal one when it is not free.
  outline?: { start: string; end: string };
}

export function WindowContextChart({
  context,
  start,
  end,
  outline,
}: WindowContextChartProps) {
  const { timeZone } = useTimeZone();
  const { t } = useI18n();
  const points = toContextPoints(context);
  const startMs = new Date(start).getTime();
  const endMs = new Date(end).getTime();
  const first = points[0]?.t ?? startMs;
  const last = (points.at(-1)?.t ?? endMs) + SLOT_MS;

  return (
    <>
      <div className="chart" role="img" aria-label={t("window.chartLabel")}>
        <ResponsiveContainer width="100%" height={260}>
          <AreaChart data={points} margin={{ left: 0, right: 16 }}>
            <CartesianGrid strokeOpacity={0.3} />
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={[Math.min(first, startMs), Math.max(last, endMs)]}
              tickFormatter={(value: number) => formatTime(value, timeZone)}
            />
            <YAxis
              domain={percentDomain(context.map((slot) => slot.cleanShare))}
              unit="%"
              width={48}
            />
            <Tooltip
              {...TOOLTIP_STYLES}
              labelFormatter={(value) =>
                formatDateTime(Number(value), timeZone)
              }
              formatter={(value) => [
                `${Number(value).toFixed(1)}%`,
                t("window.chartCleanEnergy"),
              ]}
            />
            <ReferenceArea
              x1={startMs}
              x2={endMs}
              fill="#2f9e44"
              fillOpacity={0.25}
            />
            {outline && (
              <ReferenceArea
                x1={new Date(outline.start).getTime()}
                x2={new Date(outline.end).getTime()}
                fill="none"
                stroke="#2f9e44"
                strokeDasharray="6 4"
              />
            )}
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
      {/* The chart is a picture for a screen reader; the same numbers as a table. */}
      <table className="visually-hidden">
        <caption>{t("window.chartLabel")}</caption>
        <thead>
          <tr>
            <th scope="col">{t("chart.slotStart")}</th>
            <th scope="col">{t("window.chartCleanEnergy")}</th>
            <th scope="col">{t("chart.inWindow")}</th>
          </tr>
        </thead>
        <tbody>
          {context.map((slot) => {
            const at = new Date(slot.from).getTime();
            return (
              <tr key={slot.from}>
                <th scope="row">{formatDateTime(slot.from, timeZone)}</th>
                <td>{formatPercent(slot.cleanShare)}</td>
                <td>{at >= startMs && at < endMs ? t("chart.yes") : ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
