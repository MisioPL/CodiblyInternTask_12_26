import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DayMix, Fuel } from "../../api/types";
import { useI18n } from "../../i18n/I18nContext";
import { formatDayLabel, formatPercent } from "../../lib/format";
import { FUEL_ORDER, SOURCES } from "../../lib/sources";
import { TOOLTIP_STYLES } from "../../lib/chartTooltip";

type ChartRow = { day: string } & Partial<Record<Fuel, number>>;

function toChartRows(days: DayMix[], locale: string): ChartRow[] {
  return days.map((day) => ({
    day: formatDayLabel(day.date, locale),
    ...Object.fromEntries(day.mix.map((share) => [share.fuel, share.perc])),
  }));
}

export function EnergyMixChart({ days }: { days: DayMix[] }) {
  const { t, locale } = useI18n();
  return (
    <>
      <div className="chart" role="img" aria-label={t("energy.chartLabel")}>
        <ResponsiveContainer width="100%" height={240}>
          <BarChart
            data={toChartRows(days, locale)}
            layout="vertical"
            margin={{ left: 8, right: 16 }}
          >
            <CartesianGrid horizontal={false} strokeOpacity={0.3} />
            <XAxis
              type="number"
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              unit="%"
            />
            <YAxis type="category" dataKey="day" width={90} />
            <Tooltip
              {...TOOLTIP_STYLES}
              shared={false}
              formatter={(value) => `${Number(value).toFixed(1)}%`}
            />
            <Legend />
            {FUEL_ORDER.map((fuel) => (
              <Bar
                key={fuel}
                dataKey={fuel}
                name={t(`fuel.${fuel}`)}
                stackId="mix"
                fill={SOURCES[fuel].color}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      {/* The chart is a picture for a screen reader; the same numbers as a table. */}
      <table className="visually-hidden">
        <caption>{t("energy.chartLabel")}</caption>
        <thead>
          <tr>
            <th scope="col">{t("chart.day")}</th>
            {FUEL_ORDER.map((fuel) => (
              <th key={fuel} scope="col">
                {t(`fuel.${fuel}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <tr key={day.date}>
              <th scope="row">{formatDayLabel(day.date, locale)}</th>
              {FUEL_ORDER.map((fuel) => {
                const share = day.mix.find((entry) => entry.fuel === fuel);
                return (
                  <td key={fuel}>{share ? formatPercent(share.perc) : "–"}</td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
