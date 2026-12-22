import { h, replaceChildren, text } from "../dom.js";
import { dateLabel, money, number } from "../format.js";
import { eventLinkKey, eventSales, eventTickets, getData, getProfiles } from "../store.js";
import { emptyRow } from "./table.js";

const COLUMN_COUNT = 5;

export function renderEvents() {
  const data = getData();
  const query = document.getElementById("event-filter").value.trim().toLowerCase();
  const location = document.getElementById("event-location-filter")?.value.trim().toLowerCase() || "";
  const date = document.getElementById("event-date-filter")?.value || "";
  const category = document.getElementById("event-category-filter")?.value || "";
  const events = [...data.events]
    .filter((event) => `${event.name} ${event.venue || ""} ${event.category || ""}`.toLowerCase().includes(query))
    .filter((event) => !location || (event.venue || "").toLowerCase().includes(location))
    .filter((event) => !date || event.date === date)
    .filter((event) => !category || event.category === category)
    .sort((a, b) => a.date.localeCompare(b.date));

  text("event-total", number(data.events.length));

  const rows = events.map((event) => h("tr", {},
    (() => {
      const host = getProfiles().find((profile) => profile.uid === event.organizerId || profile.ownerId === event.organizerId);
      return h("td", {},
        h("div", { class: "event-row-identity" },
          event.logoUrl ? h("img", { class: "event-row-art", src: event.logoUrl, alt: `${event.name} flyer or logo`, loading: "lazy" }) : "",
          h("div", {},
            h("a", { class: "cell-main event-link", href: `?event=${encodeURIComponent(eventLinkKey(event))}`, text: event.name }),
            h("span", { class: "cell-meta", text: event.venue || "" }),
            host ? h("button", { class: "link event-host-link", type: "button", dataset: { viewProfile: host.slug || host.uid } },
              host.avatarUrl || host.logoUrl ? h("img", { src: host.avatarUrl || host.logoUrl, alt: "", loading: "lazy" }) : "",
              `By ${host.name}`
            ) : ""
          )
        )
      );
    })(),
    h("td", {},
      h("span", { class: "cell-main", text: dateLabel(event.date, { day: "numeric", month: "short", year: "numeric" }) }),
      h("span", { class: "cell-meta", text: event.time || "" })
    ),
    h("td", { class: "num", text: `${number(eventTickets(event.id))} / ${number(event.capacity)}` }),
    h("td", { class: "num", text: money(eventSales(event.id)) }),
    h("td", { class: "num" },
      h("button", { class: "link", type: "button", dataset: { editEvent: event.id } }, "Edit"),
      h("button", { class: "link", type: "button", dataset: { copyEvent: eventLinkKey(event) } }, "Copy link")
    )
  ));

  replaceChildren(
    document.getElementById("events-table"),
    rows.length ? rows : emptyRow(COLUMN_COUNT, "No events match that search.")
  );
}
