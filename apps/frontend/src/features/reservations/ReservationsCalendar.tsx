import dayGridPlugin from '@fullcalendar/daygrid';
import { Collapsible } from '../../components/Collapsible';
import { ErrorBlock } from '../../components/ErrorBlock';
import FullCalendar from '@fullcalendar/react';
import timeGridPlugin from '@fullcalendar/timegrid';
import plLocale from '@fullcalendar/core/locales/pl';
import type { DatesSetArg, EventClickArg } from '@fullcalendar/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useCalendar, useCancelReservation, useChargers, useMyReservations } from '../../api/reservations';
import { SuccessMessage } from '../../components/SuccessMessage';
import { useI18n } from '../../i18n/I18nContext';
import { getErrorMessage } from '../../lib/errorMessages';
import { formatWindowRange } from '../../lib/format';
import { useTimeZone } from '../../lib/timeZoneContext';
import { useNow } from '../../lib/useNow';
import { CancelDialog } from './ReservationList';
import { fromWallClock, pastBackground, toCalendarEvents, readEventProps } from './calendarEvents';
import type { DayJump } from './slot';
import { validRangeFor, viewLimits } from './viewRange';

// Stable references: FullCalendar re-initialises, and reports its dates again, when a prop changes.
const LOCALES = [plLocale];

// At most this many reservations of the same time are drawn side by side; the rest is behind a
// "+N" link that opens the whole list.
const MAX_SIDE_BY_SIDE = 3;
const moreLinkContent = (arg: { num: number }) => `+${arg.num}`;

// The visible range as FullCalendar reports it: dates whose UTC fields hold the wall clock.
interface WallRange {
  start: Date;
  end: Date;
}

export default function ReservationsCalendar({ jump = null }: { jump?: DayJump | null }) {
  const { timeZone } = useTimeZone();
  const { t, language } = useI18n();
  const [wallRange, setWallRange] = useState<WallRange | null>(null);
  // Converted with the zone in use, so switching the zone refetches the right instants.
  const range = useMemo(
    () =>
      wallRange && {
        from: fromWallClock(wallRange.start, timeZone),
        to: fromWallClock(wallRange.end, timeZone),
      },
    [wallRange, timeZone],
  );
  const buttonText = useMemo(
    () => ({ today: t('calendar.today'), week: t('calendar.week'), month: t('calendar.month') }),
    [t],
  );
  const calendarRef = useRef<FullCalendar>(null);
  // Booking a found window takes the calendar to the week of that window. The dates are read as
  // UTC wall clock, which is how this calendar runs (timeZone="UTC").
  const jumpId = jump?.id;
  const jumpDate = jump?.date;
  useEffect(() => {
    if (jumpId && jumpDate) calendarRef.current?.getApi().gotoDate(jumpDate);
  }, [jumpId, jumpDate]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [cancelled, setCancelled] = useState<'one' | 'plan'>('one');

  const calendar = useCalendar(range);
  const chargers = useChargers();
  const mine = useMyReservations();
  const cancel = useCancelReservation();

  const now = useNow();
  const events = useMemo(
    () => [
      pastBackground(now, timeZone),
      // The calendar is only mine: what is taken by others is on the chart of the chargers.
      ...toCalendarEvents(
        (calendar.data ?? []).filter((entry) => entry.mine),
        chargers.data ?? [],
        timeZone,
        t,
        now,
      ),
    ],
    [calendar.data, chargers.data, timeZone, t, now],
  );

  const today = now;
  const validRange = validRangeFor(viewLimits(today, timeZone));
  const viewIsPast = range ? range.to.getTime() <= today.getTime() : false;

  const selected = mine.data?.find((reservation) => reservation.id === selectedId);
  // The reservation that was clicked may be on a page of the list that is not loaded yet.
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = mine;
  useEffect(() => {
    if (selectedId && !selected && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [selectedId, selected, hasNextPage, isFetchingNextPage, fetchNextPage]);
  const selectedIsOver = selected ? new Date(selected.end).getTime() <= now.getTime() : false;

  const handleDatesSet = (arg: DatesSetArg) => {
    setWallRange({ start: arg.start, end: arg.end });
  };

  const handleEventClick = (arg: EventClickArg) => {
    const props = readEventProps(arg.event.extendedProps);
    setSelectedId(props?.mine && props.reservationId ? props.reservationId : null);
  };

  return (
    <div className="reservations-calendar">
      <Collapsible level={3} title={t('calendar.title')} keepMounted={false}>
        <p className="hint">{t('calendar.hint', { zone: timeZone })}</p>
        {viewIsPast && (
          <p className="warning" role="note">
            {t('calendar.past')}
          </p>
        )}
        {calendar.isError && <ErrorBlock error={calendar.error} onRetry={() => void calendar.refetch()} />}
        <FullCalendar
          ref={calendarRef}
          plugins={[timeGridPlugin, dayGridPlugin]}
          initialView="timeGridWeek"
          validRange={validRange}
          timeZone="UTC"
          locales={LOCALES}
          locale={language}
          firstDay={1}
          height="auto"
          allDaySlot={false}
          slotDuration="01:00:00"
          titleFormat={{ day: '2-digit', month: '2-digit', year: '2-digit' }}
          dayHeaderFormat={{ weekday: 'short', day: '2-digit', month: '2-digit' }}
          slotLabelFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
          eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
          headerToolbar={{ left: 'prev,next today', center: 'title', right: 'timeGridWeek,dayGridMonth' }}
          buttonText={buttonText}
          events={events}
          slotEventOverlap={false}
          eventMaxStack={MAX_SIDE_BY_SIDE}
          dayMaxEvents={MAX_SIDE_BY_SIDE}
          moreLinkClick="popover"
          moreLinkContent={moreLinkContent}
          datesSet={handleDatesSet}
          eventClick={handleEventClick}
        />
        {cancel.isSuccess && (
          <SuccessMessage>
            {t(cancelled === 'plan' ? 'reservations.planCancelled' : 'reservations.cancelled')}
          </SuccessMessage>
        )}
        {cancel.isError && (
          <p role="alert" className="warning">
            {t('reservations.cancelFailed')} {getErrorMessage(cancel.error, t)}
          </p>
        )}
        {selected && asking && (
          <CancelDialog
            reservation={selected}
            total={selected.plan?.total ?? null}
            onConfirm={() => {
              setCancelled(selected.plan ? 'plan' : 'one');
              cancel.mutate(selected.id);
              setAsking(false);
              setSelectedId(null);
            }}
            onCancel={() => setAsking(false)}
          />
        )}
        {selected && (
          <div className="calendar-selection" role="status">
            <div>
              <strong>{selected.charger.code}</strong> · {selected.charger.location}
              <div>
                {formatWindowRange(selected.start, selected.end, timeZone)} ·{' '}
                {t('common.hours', { n: selected.hours })}
              </div>
            </div>
            {!selectedIsOver && (
              <button
                type="button"
                className="secondary"
                disabled={cancel.isPending}
                onClick={() => setAsking(true)}
              >
                {t('calendar.cancel')}
              </button>
            )}
          </div>
        )}
      </Collapsible>
    </div>
  );
}
