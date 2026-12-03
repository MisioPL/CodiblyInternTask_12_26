import { useEnergyMix } from '../../api/energy';
import { DayCard } from './DayCard';
import { EnergyMixChart } from './EnergyMixChart';

export function EnergyMixSection() {
  const { data, isPending, isError } = useEnergyMix();

  return (
    <section aria-labelledby="energy-mix-title">
      <h2 id="energy-mix-title">Miks energetyczny na 3 dni</h2>
      {isPending && <p>Ładowanie…</p>}
      {isError && <p role="alert">Nie udało się pobrać danych o miksie energetycznym.</p>}
      {data && (
        <>
          <div className="day-cards">
            {data.days.map((day) => (
              <DayCard key={day.date} day={day} isCleanest={day.date === data.cleanestDate} />
            ))}
          </div>
          <EnergyMixChart days={data.days} />
        </>
      )}
    </section>
  );
}
