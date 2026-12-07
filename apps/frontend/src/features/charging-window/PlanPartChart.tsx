import type { CalendarEntry, Charger, PlanPart } from '../../api/types';
import { useTimeZone } from '../../lib/timeZoneContext';
import { DayAxis, DayTrack } from '../reservations/DayTrack';
import { alignedTicks, type DayRange } from '../reservations/gantt';

interface PlanPartChartProps {
  // The chargers of the city of the plan; each gets its own chart, like in the reservation form.
  chargers: readonly Charger[];
  part: PlanPart;
  // The time around the middle of the part.
  range: DayRange;
  now: Date;
  entries: readonly CalendarEntry[];
}

// One part of a plan on the charts of the chargers of its city: the part itself is drawn on its
// charger (red where it overlaps a reservation), the others show how busy they are at that time.
export function PlanPartChart({ chargers, part, range, now, entries }: PlanPartChartProps) {
  const { timeZone } = useTimeZone();
  const ticks = alignedTicks(range, timeZone);

  return (
    <div className="plan-variant__chart chargers">
      {chargers.map((charger) => (
        <div key={charger.id} className="charger-block">
          <span
            className={charger.id === part.chargerId ? 'charger-name charger-name--chosen' : 'charger-name'}
          >
            <strong>{charger.code}</strong> {charger.name}, {charger.location}
          </span>
          <DayAxis ticks={ticks} range={range} now={now} />
          <div className="gantt__row">
            <DayTrack
              code={charger.code}
              range={range}
              ticks={ticks}
              now={now}
              entries={entries.filter((entry) => entry.chargerId === charger.id)}
              draft={charger.id === part.chargerId ? part : null}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
