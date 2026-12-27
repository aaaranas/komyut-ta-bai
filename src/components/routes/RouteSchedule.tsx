import { formatClock, parseClock } from "@/core/transit/time";
import type { DayType, Service } from "@/core/transit/types";

const DAY_LABEL: Record<DayType, string> = { weekday: "Weekdays", saturday: "Saturday", sunday: "Sunday" };
const daysLabel = (days: DayType[]) => (days.length === 3 ? "Every day" : days.map((day) => DAY_LABEL[day]).join(" and "));

/** Hours by day for frequency services, or every departure of a timetable. */
export default function RouteSchedule({ service }: { service: Service }) {
  if (service.kind === "scheduled") {
    return (
      <section className="mt-8" aria-labelledby="schedule">
        <h2 id="schedule" className="text-base font-bold">
          Departures from the first stop
        </h2>
        {service.departures.map((set) => (
          <div key={set.days.join()} className="mt-3">
            {service.departures.length > 1 && <h3 className="text-sm font-medium">{daysLabel(set.days)}</h3>}
            <ul className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(4.75rem,1fr))] gap-y-2 border-y py-3 text-sm tabular-nums">
              {set.times.map((time) => (
                <li key={time}>{formatClock(parseClock(time))}</li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    );
  }
  const rows = service.windows.map((window) => ({
    days: daysLabel(window.days),
    detail: window.headway_label,
    time: `${window.start}–${window.end}`,
  }));
  // A single all-week window already appears in the facts above.
  if (rows.length <= 1) return null;
  return (
    <section className="mt-8" aria-labelledby="schedule">
      <h2 id="schedule" className="text-base font-bold">
        Schedule
      </h2>
      <table className="mt-2 w-full border-y text-sm">
        <tbody className="divide-y">
          {rows.map((row, index) => (
            <tr key={`${row.days}-${index}`}>
              <th scope="row" className="py-2.5 text-left font-medium">
                {row.days}
              </th>
              <td className="py-2.5 text-muted-foreground">{row.detail}</td>
              <td className="py-2.5 text-right font-medium tabular-nums">{row.time}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
