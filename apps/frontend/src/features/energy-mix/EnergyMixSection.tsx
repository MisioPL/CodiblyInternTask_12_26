import { useEnergyMix } from '../../api/energy';
import { getErrorMessage } from '../../lib/errorMessages';
import { DayCard } from './DayCard';
import { EnergyMixChart } from './EnergyMixChart';

export function EnergyMixSection() {
  const { data, error, isPending, isError, isFetching, refetch } = useEnergyMix();

  return (
    <section aria-labelledby="energy-mix-title">
      <h2 id="energy-mix-title">Miks energetyczny na 3 dni</h2>
      {isPending && <p role="status">Ładowanie danych…</p>}
      {isError && (
        <div className="error" role="alert">
          <p>{getErrorMessage(error)}</p>
          <button type="button" onClick={() => void refetch()} disabled={isFetching}>
            Spróbuj ponownie
          </button>
        </div>
      )}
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
