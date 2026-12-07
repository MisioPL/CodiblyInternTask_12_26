import type { Fuel } from '../api/types';
import { SOURCES } from './sources';
import { cleanKey, type StatsRow } from './stats';

// What the chart can show for the chosen sources: how much of the whole mix each of them is, and
// how much of the clean energy (only the clean sources have that).
export type Measure = 'mix' | 'clean';

export interface Series {
  // The key of the value in a row of the chart.
  key: keyof StatsRow;
  // Names the line in the legend, the tooltip and the table; the text is chosen by the chart.
  name: { id: 'seriesMix' | 'seriesClean' | 'totalMix' | 'totalClean'; fuel?: Fuel };
  // CSS colour; the total uses the text colour of the page.
  color: string;
  measure: Measure;
  total: boolean;
}

export const hasCleanSource = (fuels: readonly Fuel[]) => fuels.some((fuel) => SOURCES[fuel].clean);

// The measures that can be shown for these sources: the share in the clean energy needs a clean
// source, and one of the two is always shown.
export function usableMeasures(chosen: readonly Measure[], fuels: readonly Fuel[]): Measure[] {
  const usable = chosen.filter((measure) => measure === 'mix' || hasCleanSource(fuels));
  return usable.length > 0 ? usable : ['mix'];
}

// One line per source and measure and, when there are several sources, the sum of them for each
// measure ("Razem").
export function buildSeries(fuels: readonly Fuel[], measures: readonly Measure[]): Series[] {
  const mix = measures.includes('mix');
  const clean = measures.includes('clean');
  const series: Series[] = [];

  for (const fuel of fuels) {
    const { color, clean: isClean } = SOURCES[fuel];
    if (mix) series.push({ key: fuel, name: { id: 'seriesMix', fuel }, color, measure: 'mix', total: false });
    if (clean && isClean) {
      series.push({
        key: cleanKey(fuel),
        name: { id: 'seriesClean', fuel },
        color,
        measure: 'clean',
        total: false,
      });
    }
  }
  if (fuels.length > 1) {
    const color = 'currentColor';
    if (mix) series.push({ key: 'total', name: { id: 'totalMix' }, color, measure: 'mix', total: true });
    if (clean && hasCleanSource(fuels)) {
      series.push({ key: 'clean', name: { id: 'totalClean' }, color, measure: 'clean', total: true });
    }
  }
  return series;
}
