const API_URL = "https://jsonplaceholder.typicode.com/users";
const MOCK_SAVES_URL = "https://jsonplaceholder.typicode.com/posts";
const EVENTS_URL = "https://events.vcu.edu/Default.aspx";
const FAVORITES_KEY = "personal-dashboard-favorite-users";
const AVATAR_COLORS = [
  ["#fff2c6", "#775300"],
  ["#f2b51c", "#191919"],
  ["#f1f1ef", "#191919"],
  ["#292929", "#f2b51c"],
  ["#fff8e4", "#5e4300"],
];

const grid = document.querySelector("#people-grid");
const statusMessage = document.querySelector("#status-message");
const retryButton = document.querySelector("#retry-button");
const refreshButton = document.querySelector("#refresh-button");
const searchInput = document.querySelector("#search-input");
const favoritesButton = document.querySelector("#favorites-button");
const sortSelect = document.querySelector("#sort-select");
const visibleCount = document.querySelector("#visible-count");
const totalCount = document.querySelector("#total-count");
const summaryFavoriteCount = document.querySelector("#summary-favorite-count");
const eventsPreviewDate = document.querySelector("#events-preview-date");
const eventsPreviewList = document.querySelector("#events-preview-list");
const eventsRange = document.querySelector("#events-range");
const eventsCategory = document.querySelector("#events-category");
const resourceSearch = document.querySelector("#resource-search");
const resourceCategory = document.querySelector("#resource-category");
const resourceResultCount = document.querySelector("#resource-result-count");
const resourceEmptyState = document.querySelector("#resource-empty-state");
const resourceCards = [...document.querySelectorAll(".explore-card")];

let people = [];
let showFavoritesOnly = false;
let favorites = loadFavorites();
let isLoadingPeople = false;
let isSavingFavorite = false;
let failedFavoriteSave = null;
let favoriteFeedback = null;
let favoriteFocusId = null;
let eventsRequestId = 0;
const eventsCache = new Map();

function loadFavorites() {
  try {
    const stored = JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]");
    return new Set(Array.isArray(stored) ? stored.filter(Number.isInteger) : []);
  } catch (error) {
    console.error("Could not read saved favorites:", error);
    return new Set();
  }
}

function saveFavorites() {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify([...favorites]));
    return true;
  } catch (error) {
    console.error("Could not save favorites:", error);
    return false;
  }
}

function setStatus(message, isError = false, retryLabel = "", retryAction = undefined) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("is-error", isError);
  if (retryAction !== undefined) {
    retryButton.hidden = !retryAction;
    retryButton.textContent = retryLabel || "Retry";
    retryButton.onclick = retryAction;
  }
  retryButton.disabled = isLoadingPeople || isSavingFavorite;
}

function getVisiblePeople() {
  const query = searchInput.value.trim().toLocaleLowerCase();
  const visiblePeople = people.filter((person) => {
    const matchesQuery = [person.name, person.email, person.company.name]
      .some((value) => value.toLocaleLowerCase().includes(query));
    return matchesQuery && (!showFavoritesOnly || favorites.has(person.id));
  });

  const direction = sortSelect.value === "desc" ? -1 : 1;
  return visiblePeople.sort((first, second) =>
    direction * first.name.localeCompare(second.name, undefined, { sensitivity: "base" }),
  );
}

function makeDetail(label, value) {
  const line = document.createElement("p");
  const title = document.createElement("strong");
  title.textContent = `${label}: `;
  line.append(title, document.createTextNode(value));
  return line;
}

function makeCard(person, index) {
  const card = document.createElement("article");
  card.className = "person-card";
  card.style.animationDelay = `${Math.min(index, 9) * 35}ms`;

  const main = document.createElement("div");
  main.className = "person-main";

  const avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = person.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const [background, foreground] = AVATAR_COLORS[index % AVATAR_COLORS.length];
  avatar.style.backgroundColor = background;
  avatar.style.color = foreground;

  const heading = document.createElement("div");
  heading.className = "person-heading";
  const name = document.createElement("h3");
  name.textContent = person.name;
  const email = document.createElement("p");
  email.textContent = person.email;
  heading.append(name, email);
  main.append(avatar, heading);

  const actions = document.createElement("div");
  actions.className = "person-actions";
  const company = document.createElement("span");
  company.className = "company-label";
  company.textContent = person.company.name;

  const buttons = document.createElement("div");
  buttons.className = "card-buttons";
  const favorite = document.createElement("button");
  favorite.className = "favorite-button";
  favorite.type = "button";
  favorite.setAttribute("aria-label", `${favorites.has(person.id) ? "Remove" : "Add"} ${person.name} ${favorites.has(person.id) ? "from" : "to"} favorites`);
  favorite.setAttribute("aria-pressed", String(favorites.has(person.id)));
  favorite.title = favorites.has(person.id) ? "Remove from favorites" : "Add to favorites";
  favorite.textContent = favorites.has(person.id) ? "♥" : "♡";
  favorite.disabled = isSavingFavorite || failedFavoriteSave !== null;
  favorite.dataset.personId = String(person.id);

  const favoriteMessage = favoriteFeedback?.personId === person.id
    ? document.createElement("span")
    : null;
  if (favoriteMessage) {
    favoriteMessage.className = `favorite-feedback${favoriteFeedback.isError ? " is-error" : ""}`;
    favoriteMessage.textContent = favoriteFeedback.message;
  }

  const detailsButton = document.createElement("button");
  detailsButton.className = "details-button";
  detailsButton.type = "button";
  detailsButton.textContent = "See details";
  detailsButton.id = `details-button-${person.id}`;
  detailsButton.setAttribute("aria-expanded", "false");

  const details = document.createElement("div");
  details.className = "person-details";
  details.id = `person-details-${person.id}`;
  detailsButton.setAttribute("aria-controls", details.id);
  details.hidden = true;
  details.append(
    makeDetail("Phone", person.phone),
    makeDetail("Website", person.website),
    makeDetail("Address", `${person.address.suite}, ${person.address.street}, ${person.address.city}`),
  );

  favorite.addEventListener("click", (event) => {
    if (isSavingFavorite || failedFavoriteSave !== null) {
      return;
    }

    const isFavorite = favorites.has(person.id);
    if (favorites.has(person.id)) {
      favorites.delete(person.id);
    } else {
      favorites.add(person.id);
    }
    const savedInBrowser = saveFavorites();
    favoriteFeedback = {
      personId: person.id,
      message: savedInBrowser
        ? favorites.has(person.id) ? "Saved in this browser" : "Removed from this browser"
        : "This change could not be saved in this browser",
      isError: !savedInBrowser,
    };
    if (event.detail === 0 && document.activeElement === favorite) {
      favoriteFocusId = person.id;
    }
    void simulateFavoriteSave(person, !isFavorite, savedInBrowser);
  });

  detailsButton.addEventListener("click", () => {
    details.hidden = !details.hidden;
    detailsButton.setAttribute("aria-expanded", String(!details.hidden));
    detailsButton.textContent = details.hidden ? "See details" : "Hide details";
  });

  buttons.append(favorite, detailsButton);
  if (favoriteMessage) {
    buttons.append(favoriteMessage);
  }
  actions.append(company, buttons);
  card.append(main, actions, details);
  return card;
}

async function simulateFavoriteSave(person, isFavorite, savedInBrowser) {
  if (isSavingFavorite || isLoadingPeople) {
    return;
  }

  isSavingFavorite = true;
  failedFavoriteSave = null;
  refreshButton.disabled = true;
  renderPeople();
  setStatus(
    savedInBrowser
      ? "Favorite updated in this browser. Sending a demo API request..."
      : "This browser could not save the favorite. Sending a demo API request...",
    !savedInBrowser,
    "",
    null,
  );

  try {
    const response = await fetch(MOCK_SAVES_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: person.id, favorite: isFavorite }),
    });
    if (!response.ok) {
      throw new Error(`The demo API responded with status ${response.status}.`);
    }

    setStatus(
      savedInBrowser
        ? "Demo API request succeeded. The favorite is saved in this browser; the API does not persist it."
        : "Demo API request succeeded, but this browser could not save the favorite.",
      !savedInBrowser,
      "",
      null,
    );
  } catch (error) {
    console.error("Could not save favorite to the demo API:", error);
    failedFavoriteSave = { person, isFavorite, savedInBrowser };
    setStatus(
      savedInBrowser
        ? "Favorite saved in this browser; the demo API could not be reached."
        : "The demo API could not be reached, and this browser could not save the favorite.",
      true,
      "Retry save",
      () => {
        const failedSave = failedFavoriteSave;
        if (failedSave) {
          failedFavoriteSave = null;
          void simulateFavoriteSave(failedSave.person, failedSave.isFavorite, failedSave.savedInBrowser);
        }
      },
    );
  } finally {
    isSavingFavorite = false;
    refreshButton.disabled = failedFavoriteSave !== null;
    retryButton.disabled = false;
    renderPeople();
  }
}

function renderPeople() {
  grid.replaceChildren();
  favoritesButton.setAttribute("aria-pressed", String(showFavoritesOnly));

  const visiblePeople = getVisiblePeople();
  visibleCount.textContent = String(visiblePeople.length);
  totalCount.textContent = String(people.length);
  summaryFavoriteCount.textContent = String(people.filter((person) => favorites.has(person.id)).length);

  if (visiblePeople.length === 0) {
    const emptyState = document.createElement("div");
    emptyState.className = "empty-state";
    const title = document.createElement("strong");
    title.textContent = people.length === 0 ? "No results found" : "No people found";
    const message = document.createElement("span");
    message.textContent = people.length === 0
      ? "There are no people to display right now."
      : showFavoritesOnly && searchInput.value.trim() === ""
        ? "Mark someone as a favorite to see them here."
        : "Try another name, email, or company.";
    emptyState.append(title, message);
    grid.append(emptyState);
    restoreFavoriteFocus();
    return;
  }

  visiblePeople.forEach((person, index) => grid.append(makeCard(person, index)));
  restoreFavoriteFocus();
}

function filterResources() {
  const query = resourceSearch.value.trim().toLocaleLowerCase();
  const category = resourceCategory.value;
  let visibleCount = 0;

  resourceCards.forEach((card) => {
    const matchesCategory = category === "" || card.dataset.category === category;
    const matchesQuery = card.textContent.toLocaleLowerCase().includes(query);
    const isVisible = matchesCategory && matchesQuery;
    card.hidden = !isVisible;
    if (isVisible) {
      visibleCount += 1;
    }
  });

  resourceResultCount.textContent = `${visibleCount} of ${resourceCards.length} resources`;
  resourceEmptyState.hidden = visibleCount > 0;
}

function restoreFavoriteFocus() {
  if (favoriteFocusId !== null) {
    const favoriteButton = [...grid.querySelectorAll(".favorite-button")]
      .find((button) => button.dataset.personId === String(favoriteFocusId));
    if (favoriteButton && !favoriteButton.disabled) {
      favoriteButton.focus();
      favoriteFocusId = null;
    } else if (failedFavoriteSave !== null && !isSavingFavorite) {
      retryButton.focus();
      favoriteFocusId = null;
    } else if (!favoriteButton && showFavoritesOnly) {
      favoritesButton.focus();
      favoriteFocusId = null;
    }
  }
}

function renderEventsMessage(message, isError = false, canRetry = false) {
  eventsPreviewList.replaceChildren();
  const notice = document.createElement("p");
  notice.className = `events-preview-message${isError ? " is-error" : ""}`;
  notice.textContent = message;
  eventsPreviewList.append(notice);

  if (canRetry) {
    const retry = document.createElement("button");
    retry.className = "events-retry-button";
    retry.type = "button";
    retry.textContent = "Retry";
    retry.addEventListener("click", () => loadTodayEvents(true));
    eventsPreviewList.append(retry);
  }
}

function renderEvent(event) {
  const link = document.createElement("a");
  link.className = "event-preview-item";
  link.href = event.url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";

  const date = document.createElement("span");
  date.className = "event-preview-date-label";
  date.textContent = event.date;
  const time = document.createElement("span");
  time.className = "event-preview-time";
  time.textContent = event.time;
  const title = document.createElement("span");
  title.className = "event-preview-title";
  title.textContent = event.title;
  link.append(date, time, title);

  if (event.location) {
    const location = document.createElement("span");
    location.className = "event-preview-location";
    location.textContent = event.location;
    link.append(location);
  }

  if (event.category) {
    const category = document.createElement("span");
    category.className = "event-preview-category";
    category.textContent = event.category;
    link.append(category);
  }

  return link;
}

function formatEventDate(date) {
  return date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function formatCalendarDate(date) {
  return `${date.getMonth() + 1}/${date.getDate()}/${date.getFullYear()}`;
}

function parseEventsForDate(calendarHtml, date) {
  const calendarDocument = new DOMParser().parseFromString(calendarHtml, "text/html");
  const eventSection = calendarDocument.querySelector(".todays-events");
  if (!eventSection) {
    throw new Error("The VCU calendar did not include an event list.");
  }

  return [...eventSection.querySelectorAll(".dt")].map((item) => {
    const eventLink = item.querySelector(".fLeft > a");
    if (!eventLink) {
      return null;
    }

    const categoryElement = item.querySelector('[title^="Category:"]');
    const categoryTitle = categoryElement?.getAttribute("title")?.replace(/^Category:\s*/, "").trim();
    return {
      title: eventLink.textContent.trim(),
      url: new URL(eventLink.getAttribute("href"), EVENTS_URL).href,
      date: formatEventDate(date),
      time: (item.querySelector("dt")?.textContent.trim() || "All day")
        .replace(/^\d{1,2}\/\d{1,2}\/\d{4}\s*/, ""),
      location: item.querySelector('[title="Location"]')?.textContent.trim() || "",
      category: categoryTitle || categoryElement?.textContent.trim() || "",
    };
  }).filter(Boolean);
}

async function fetchEventsForDate(date) {
  const calendarDate = formatCalendarDate(date);
  const form = new URLSearchParams({
    keyword: "",
    category: "",
    myFlag: "0",
    myVal: calendarDate,
    myDate: calendarDate,
  });
  const response = await fetch(EVENTS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
  });
  if (!response.ok) {
    throw new Error(`The VCU calendar responded with status ${response.status}.`);
  }
  return parseEventsForDate(await response.text(), date);
}

async function loadTodayEvents(forceRefresh = false) {
  const requestId = ++eventsRequestId;
  const daysToLoad = Number(eventsRange.value);
  const category = eventsCategory.value;
  eventsRange.disabled = true;
  eventsCategory.disabled = true;
  eventsPreviewList.setAttribute("aria-busy", "true");
  eventsPreviewDate.textContent = daysToLoad === 1 ? "Loading today's events…" : "Loading the next 7 days…";
  renderEventsMessage("Checking the official VCU calendar…");

  try {
    const dates = Array.from({ length: daysToLoad }, (_, index) => {
      const date = new Date();
      date.setHours(12, 0, 0, 0);
      date.setDate(date.getDate() + index);
      return date;
    });
    if (forceRefresh) {
      dates.forEach((date) => eventsCache.delete(formatCalendarDate(date)));
    }

    for (const date of dates) {
      if (requestId !== eventsRequestId) {
        return;
      }
      const key = formatCalendarDate(date);
      if (!eventsCache.has(key)) {
        eventsCache.set(key, await fetchEventsForDate(date));
      }
    }

    const allEvents = dates.flatMap((date) => eventsCache.get(formatCalendarDate(date)));
    const matchingEvents = allEvents.filter((event) => category === "" || event.category === category);
    const events = matchingEvents.slice(0, 4);
    const rangeLabel = daysToLoad === 1 ? "Today" : `Next ${daysToLoad} days`;
    const categoryLabel = category || "All categories";
    const resultLabel = matchingEvents.length > events.length
      ? `Showing first ${events.length} of ${matchingEvents.length}`
      : `${matchingEvents.length} ${matchingEvents.length === 1 ? "event" : "events"}`;
    eventsPreviewDate.textContent = `${rangeLabel} · ${categoryLabel} · ${resultLabel}`;

    eventsPreviewList.replaceChildren();
    if (events.length === 0) {
      renderEventsMessage("No events match these filters. Try another date range or category.");
    } else {
      events.forEach((event) => eventsPreviewList.append(renderEvent(event)));
    }
  } catch (error) {
    if (requestId !== eventsRequestId) {
      return;
    }
    console.error("Could not load today's VCU events:", error);
    eventsPreviewDate.textContent = "Live calendar preview unavailable";
    renderEventsMessage("Open the official calendar to see current event listings.", true, true);
  } finally {
    if (requestId === eventsRequestId) {
      eventsRange.disabled = false;
      eventsCategory.disabled = false;
      eventsPreviewList.setAttribute("aria-busy", "false");
    }
  }
}

async function loadPeople() {
  if (isLoadingPeople || isSavingFavorite || failedFavoriteSave !== null) {
    return;
  }

  isLoadingPeople = true;
  refreshButton.disabled = true;
  refreshButton.querySelector("span:last-child").textContent = "Loading...";
  grid.setAttribute("aria-busy", "true");
  grid.replaceChildren();
  setStatus("Loading people...", false, "", null);

  try {
    const response = await fetch(API_URL);
    if (!response.ok) {
      throw new Error(`The API responded with status ${response.status}.`);
    }

    const results = await response.json();
    if (!Array.isArray(results)) {
      throw new Error("The API returned data in an unexpected format.");
    }

    people = results.filter((person) =>
      Number.isInteger(person.id)
      && typeof person.name === "string"
      && typeof person.email === "string"
      && typeof person.company?.name === "string"
      && person.address
      && typeof person.phone === "string"
      && typeof person.website === "string",
    );
    renderPeople();
    setStatus(people.length === 0 ? "No results found." : `Showing ${getVisiblePeople().length} of ${people.length} people.`, false, "", null);
  } catch (error) {
    console.error("Could not load people:", error);
    people = [];
    renderPeople();
    setStatus("We couldn't load the directory. Check your connection and try again.", true, "Retry", loadPeople);
  } finally {
    isLoadingPeople = false;
    refreshButton.disabled = false;
    refreshButton.querySelector("span:last-child").textContent = "Refresh";
    grid.setAttribute("aria-busy", "false");
    retryButton.disabled = false;
  }
}

searchInput.addEventListener("input", () => {
  renderPeople();
  if (people.length > 0) {
    const count = getVisiblePeople().length;
    setStatus(count === 0 ? "No results found." : `Showing ${count} of ${people.length} people.`);
  }
});

favoritesButton.addEventListener("click", () => {
  showFavoritesOnly = !showFavoritesOnly;
  renderPeople();
  if (people.length > 0) {
    const count = getVisiblePeople().length;
    setStatus(count === 0 ? "No results found." : `Showing ${count} of ${people.length} people.`);
  }
});

sortSelect.addEventListener("change", renderPeople);

refreshButton.addEventListener("click", loadPeople);
eventsRange.addEventListener("change", loadTodayEvents);
eventsCategory.addEventListener("change", loadTodayEvents);
resourceSearch.addEventListener("input", filterResources);
resourceCategory.addEventListener("change", filterResources);

filterResources();
loadPeople();
loadTodayEvents();
