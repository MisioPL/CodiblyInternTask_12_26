import dayGridPlugin from '@fullcalendar/daygrid';
import FullCalendar from '@fullcalendar/react';
import timeGridPlugin from '@fullcalendar/timegrid';
import type { DatesSetArg, EventClickArg } from '@fullcalendar/core';
import { useMemo, useState } from 'react';
import {
  useCalendar,
  useCancelReservation,
  useChargers,
  useMyReservations,
} from '../../api/reservations';
import { getErrorMessage } from '../../lib/errorMessages';
import { formatWindowRange } from '../../lib/format';
import { DEFAULT_TIME_ZONE } from '../../lib/timeZone';
import { fromWallClock, toCalendarEvents } from './calendarEvents';

interface Range {
  from: Date;
  to: Date;
}

export default function ReservationsCalendar() {
  const timeZone = DEFAULT_TIME_ZONE;
  const [range, setRange] = useState<Range | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const calendar = useCalendar(range);
  const chargers = useChargers();
  const mine = useMyReservations();
  const cancel = useCancelReservation();

  const events = useMemo(
    () => toCalendarEvents(calendar.data ?? [], chargers.data ?? [], timeZone),
    [calendar.data, chargers.data, timeZone],
  );

  const selected = mine.data?.find((reservation) => reservation.id === selectedId);
  const selectedIsOver = selected ? new Date(selected.end).getTime() <= new Date().getTime() : false;

  const handleDatesSet = (arg: DatesSetArg) => {
    setRange({ from: fromWallClock(arg.start, timeZone), to: fromWallClock(arg.end, timeZone) });
  };

  const handleEventClick = (arg: EventClickArg) => {
    const { mine: isMine, reservationId } = arg.event.extendedProps as {
      mine: boolean;
      reservationId?: string;
    };
    setSelectedId(isMine && reservationId ? reservationId : null);
  };

  return (
    <div className="reservations-calendar">
      <h3>Kalendarz zajętości</h3>
      <p className="hint">
        Zajęte terminy wszystkich ładowarek. Twoje rezerwacje są zielone; kliknij je, aby zobaczyć
        szczegóły. Godziny w czasie {timeZone}.
      </p>
      {calendar.isError && (
        <div className="error" role="alert">
          <p>{getErrorMessage(calendar.error)}</p>
          <button type="button" onClick={() => void calendar.refetch()}>
            Spróbuj ponownie
          </button>
        </div>
      )}
      <FullCalendar
        plugins={[timeGridPlugin, dayGridPlugin]}
        initialView="timeGridWeek"
        timeZone="UTC"
        locale="pl"
        firstDay={1}
        height="auto"
        allDaySlot={false}
        slotDuration="01:00:00"
        slotLabelFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
        eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
        headerToolbar={{ left: 'prev,next today', center: 'title', right: 'timeGridWeek,dayGridMonth' }}
        buttonText={{ today: 'Dziś', week: 'Tydzień', month: 'Miesiąc' }}
        events={events}
        datesSet={handleDatesSet}
        eventClick={handleEventClick}
      />
      {selected && (
        <div className="calendar-selection" role="status">
          <div>
            <strong>{selected.charger.code}</strong> · {selected.charger.location}
            <div>
              {formatWindowRange(selected.start, selected.end)} · {selected.hours} h
            </div>
          </div>
          {!selectedIsOver && (
            <button
              type="button"
              className="secondary"
              disabled={cancel.isPending}
              onClick={() => {
                cancel.mutate(selected.id);
                setSelectedId(null);
              }}
            >
              Anuluj rezerwację
            </button>
          )}
        </div>
      )}
    </div>
  );
}
