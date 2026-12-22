import { h, replaceChildren, text } from "../dom.js";
import { dateLabel, initials, money, number, parseDate } from "../format.js";
import {
  attendeeCount,
  completedTransactions,
  eventSales,
  eventTickets,
  getData,
  getProfiles,
  eventLinkKey,
  getEvent,
  totalSales,
  totalTickets
} from "../store.js";

const UPCOMING_LIMIT = 3;
const LATEST_SALES_LIMIT = 3;

function eventRow(event) {
  const date = parseDate(event.date);
  const organizer = getProfiles().find((profile) => profile.uid === event.organizerId || profile.ownerId === event.organizerId);
  const organizerImage = organizer?.avatarUrl || organizer?.logoUrl;
  return h("article", { class: "row" },
    h("div", { class: "row-date" },
      h("span", { class: "row-day", text: date ? String(date.getDate()) : "–" }),
      h("span", { class: "row-month", text: date ? date.toLocaleDateString("en-KE", { month: "short" }).toUpperCase() : "" })
    ),
    h("div", { class: "row-main" },
      h("div", { class: "overview-event-identity" },
        organizerImage
          ? h("img", { class: "overview-organizer-avatar", src: organizerImage, alt: `${organizer.name} profile`, loading: "lazy" })
          : organizer ? h("span", { class: "overview-organizer-avatar overview-organizer-placeholder", text: initials(organizer.name) }) : "",
        h("div", {},
          h("a", { class: "row-title event-link", href: `?event=${encodeURIComponent(eventLinkKey(event))}`, text: event.name }),
          organizer ? h("button", { class: "link overview-organizer-link", type: "button", dataset: { viewProfile: organizer.slug || organizer.uid }, text: organizer.name }) : ""
        )
      ),
      h("span", { class: "row-meta", text: [event.venue, event.time].filter(Boolean).join(" · ") })
    ),
    h("div", { class: "row-end" },
      h("span", { class: "row-value", text: money(eventSales(event.id)) }),
      h("span", { class: "row-sub", text: `${number(eventTickets(event.id))} sold` })
    )
  );
}

function saleRow(transaction) {
  const event = getEvent(transaction.eventId);
  return h("article", { class: "row" },
    h("span", { class: "row-avatar", text: transaction.initials || initials(transaction.client) }),
    h("div", { class: "row-main" },
      h("span", { class: "row-title", text: transaction.client }),
      h("span", { class: "row-meta", text: [event?.name || "Event", transaction.channel].filter(Boolean).join(" · ") })
    ),
    h("div", { class: "row-end" },
      h("span", { class: "row-value", text: money(transaction.amount) }),
      h("span", { class: "row-sub", text: dateLabel(transaction.date, { day: "numeric", month: "short" }) })
    )
  );
}

export function renderOverview() {
  const data = getData();
  text("metric-gross", money(totalSales()));
  text("metric-tickets", number(totalTickets()));
  text("metric-clients", number(attendeeCount()));
  text("metric-events", String(data.events.length));

  const upcoming = [...data.events].sort((a, b) => a.date.localeCompare(b.date)).slice(0, UPCOMING_LIMIT);
  replaceChildren(
    document.getElementById("overview-events"),
    upcoming.length ? upcoming.map(eventRow) : h("p", { class: "empty", text: "No events yet." })
  );

  const latest = [...completedTransactions()]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, LATEST_SALES_LIMIT);
  replaceChildren(
    document.getElementById("overview-sales"),
    latest.length ? latest.map(saleRow) : h("p", { class: "empty", text: "No sales yet." })
  );
}
