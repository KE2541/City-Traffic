(function () {
  "use strict";

  var REFRESH_MS = 30000;
  var grid = document.getElementById("routes-grid");
  if (!grid) {
    return;
  }

  var STATUS_LABELS = { CLEAR: "Clear", SLOW: "Slow", HEAVY: "Heavy" };
  var SEVERITY = { HEAVY: 0, SLOW: 1, CLEAR: 2 };
  var INCIDENT_LABELS = {
    ACCIDENT: "Accident",
    ROADWORK: "Road work",
    CLOSURE: "Closure",
    FLOOD: "Flooding",
  };
  var INCIDENT_CLASSES = {
    ACCIDENT: "type-accident",
    ROADWORK: "type-roadwork",
    CLOSURE: "type-closure",
    FLOOD: "type-flood",
  };
  var MAX_INCIDENTS = 50;

  var els = {
    grid: grid,
    empty: document.getElementById("empty-state"),
    emptyTitle: document.getElementById("empty-title"),
    emptyMessage: document.getElementById("empty-message"),
    trafficError: document.getElementById("traffic-error"),
    trafficErrorMessage: document.getElementById("traffic-error-message"),
    retry: document.getElementById("retry-traffic"),
    alert: document.getElementById("traffic-alert"),
    liveStatus: document.getElementById("live-status"),
    liveLabel: document.getElementById("live-label"),
    refresh: document.getElementById("refresh-traffic"),
    search: document.getElementById("route-search"),
    city: document.getElementById("city-filter"),
    reset: document.getElementById("reset-filters"),
    incidentList: document.getElementById("incident-list"),
    incidentForm: document.getElementById("incident-form"),
    incidentAlert: document.getElementById("incident-alert"),
    incidentFeedback: document.getElementById("incident-feedback"),
    incidentRoute: document.getElementById("incident-route"),
    realtimeStatus: document.getElementById("realtime-status"),
    realtimeLabel: document.getElementById("realtime-label"),
    routesPagination: document.getElementById("routes-pagination"),
    incidentsPagination: document.getElementById("incidents-pagination"),
    routesPageSize: document.getElementById("routes-page-size"),
    incidentsPageSize: document.getElementById("incidents-page-size"),
    suggestions: document.getElementById("route-search-suggestions"),
    cityEyebrow: document.getElementById("city-eyebrow"),
  };

  var state = {
    routes: [],
    cities: [],
    incidents: [],
    incidentIds: {},
    status: "ALL",
    city: "ALL",
    query: "",
    lastFetchAt: 0,
    loading: false,
    socket: null,
    socketRetry: null,
    routeLimit: 20,
    routeOffset: 0,
    routeTotal: 0,
    incidentLimit: 20,
    incidentOffset: 0,
    incidentTotal: 0,
    view: "auto",
    searchTimer: null,
  };

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text !== undefined && text !== null) {
      node.textContent = text;
    }
    return node;
  }

  function fetchTraffic(url, options) {
    if (typeof window.authFetch === "function") {
      return window.authFetch(url, options);
    }
    return fetch(url, Object.assign({ credentials: "same-origin" }, options));
  }

  function relativeTime(isoString) {
    if (!isoString) {
      return "just now";
    }
    var then = new Date(isoString).getTime();
    if (Number.isNaN(then)) {
      return "just now";
    }
    var minutes = Math.max(0, Math.floor((Date.now() - then) / 60000));
    if (minutes < 1) {
      return "just now";
    }
    if (minutes === 1) {
      return "1 min ago";
    }
    if (minutes < 60) {
      return minutes + " min ago";
    }
    var hours = Math.floor(minutes / 60);
    if (hours === 1) {
      return "1 hr ago";
    }
    if (hours < 24) {
      return hours + " hr ago";
    }
    var days = Math.floor(hours / 24);
    return days === 1 ? "1 day ago" : days + " days ago";
  }

  function formatDistance(value) {
    var number = Number(value);
    if (Number.isNaN(number)) {
      return "";
    }
    var text = Number.isInteger(number) ? String(number) : number.toFixed(1);
    return text + " km";
  }

  function setLiveState(kind, label) {
    if (els.liveStatus) {
      els.liveStatus.setAttribute("data-state", kind);
    }
    if (els.liveLabel) {
      els.liveLabel.textContent = label;
    }
  }

  function updateLiveTicker() {
    if (!state.lastFetchAt || (els.liveStatus && els.liveStatus.getAttribute("data-state") === "offline")) {
      return;
    }
    var seconds = Math.max(0, Math.floor((Date.now() - state.lastFetchAt) / 1000));
    var label = seconds < 5 ? "Live - refreshed just now" : "Live - refreshed " + seconds + "s ago";
    setLiveState("live", label);
  }

  function showAlert(message) {
    if (!els.alert) {
      return;
    }
    els.alert.textContent = message;
    els.alert.hidden = false;
  }

  function hideAlert() {
    if (els.alert) {
      els.alert.hidden = true;
    }
  }

  function applyEmpty(kind) {
    if (!els.empty) {
      return;
    }
    if (kind === "none") {
      els.empty.hidden = true;
      return;
    }
    els.empty.hidden = false;
    if (kind === "no-data") {
      if (els.emptyTitle) {
        els.emptyTitle.textContent = "No traffic reports yet";
      }
      if (els.emptyMessage) {
        els.emptyMessage.textContent =
          "Live conditions will appear here as soon as they are reported.";
      }
      if (els.reset) {
        els.reset.hidden = true;
      }
    } else {
      if (els.emptyTitle) {
        els.emptyTitle.textContent = "No routes match";
      }
      if (els.emptyMessage) {
        els.emptyMessage.textContent = "Try a different status, city, or search term.";
      }
      if (els.reset) {
        els.reset.hidden = false;
      }
    }
  }

  function showTrafficError(message) {
    if (!els.trafficError) {
      return;
    }
    if (els.trafficErrorMessage && message) {
      els.trafficErrorMessage.textContent = message;
    }
    els.trafficError.hidden = false;
  }

  function hideTrafficError() {
    if (els.trafficError) {
      els.trafficError.hidden = true;
    }
  }

  function setRealtime(kind, label) {
    if (els.realtimeStatus) {
      els.realtimeStatus.setAttribute("data-state", kind);
    }
    if (els.realtimeLabel) {
      els.realtimeLabel.textContent = label;
    }
  }

  function showIncidentError(message) {
    if (!els.incidentAlert) {
      return;
    }
    els.incidentAlert.textContent = message;
    els.incidentAlert.hidden = false;
  }

  function hideIncidentError() {
    if (els.incidentAlert) {
      els.incidentAlert.hidden = true;
    }
  }

  function showIncidentFeedback(message) {
    if (!els.incidentFeedback) {
      return;
    }
    els.incidentFeedback.textContent = message;
    els.incidentFeedback.hidden = false;
  }

  function hideIncidentFeedback() {
    if (els.incidentFeedback) {
      els.incidentFeedback.hidden = true;
    }
  }

  function populateRouteOptions() {
    if (!els.incidentRoute) {
      return;
    }
    var current = els.incidentRoute.value;
    var sorted = state.routes.slice().sort(function (a, b) {
      return a.name.localeCompare(b.name);
    });
    els.incidentRoute.replaceChildren(
      new Option("Select a route...", "", true, false)
    );
    sorted.forEach(function (route) {
      els.incidentRoute.appendChild(new Option(route.name, String(route.id)));
    });
    if (current && els.incidentRoute.querySelector('option[value="' + current + '"]')) {
      els.incidentRoute.value = current;
    }
  }

  function buildIncidentCard(incident) {
    var card = el("article", "card incident-card");
    var top = el("div", "incident-card-top");
    var typeClass = INCIDENT_CLASSES[incident.type] || "type-other";
    top.appendChild(
      el("span", "incident-type " + typeClass, INCIDENT_LABELS[incident.type] || incident.type)
    );
    var resolved = incident.status === "RESOLVED";
    top.appendChild(
      el("span", "badge " + (resolved ? "badge-success" : "badge-muted"), resolved ? "Resolved" : "Open")
    );
    card.appendChild(top);

    card.appendChild(el("h3", "incident-title", incident.title));

    var meta = el("p", "incident-meta");
    meta.appendChild(el("span", "incident-route", incident.route_name || "Unknown route"));
    meta.appendChild(document.createTextNode(" - reported by "));
    meta.appendChild(el("span", "incident-reporter", incident.reported_by || "Anonymous"));
    card.appendChild(meta);

    if (incident.description) {
      card.appendChild(el("p", "incident-desc", incident.description));
    }

    var foot = el("div", "incident-card-foot");
    var time = el("span", "incident-time", relativeTime(incident.created_at));
    if (incident.created_at) {
      var stamp = new Date(incident.created_at);
      if (!Number.isNaN(stamp.getTime())) {
        time.setAttribute("title", stamp.toLocaleString());
      }
    }
    foot.appendChild(time);
    card.appendChild(foot);

    return card;
  }

  function renderIncidents() {
    if (!els.incidentList) {
      return;
    }
    if (!state.incidents.length) {
      els.incidentList.replaceChildren(
        el(
          "div",
          "card incident-empty",
          "No incidents reported yet. Be the first to add one."
        )
      );
      return;
    }

    var fragment = document.createDocumentFragment();
    state.incidents.forEach(function (incident) {
      fragment.appendChild(buildIncidentCard(incident));
    });
    els.incidentList.replaceChildren(fragment);
  }

  function rememberIncident(incident) {
    if (!incident || incident.id === undefined || incident.id === null) {
      return false;
    }
    if (state.incidentIds[incident.id]) {
      for (var i = 0; i < state.incidents.length; i += 1) {
        if (state.incidents[i].id === incident.id) {
          state.incidents[i] = incident;
          break;
        }
      }
      return true;
    }
    state.incidentIds[incident.id] = true;
    state.incidents.unshift(incident);
    if (state.incidents.length > MAX_INCIDENTS) {
      state.incidents.length = MAX_INCIDENTS;
    }
    return true;
  }

  function upsertIncident(incident) {
    if (rememberIncident(incident)) {
      renderIncidents();
    }
  }

  function renderPagination(container, total, limit, offset, onPrev, onNext, onSize) {
    if (!container) return;
    container.replaceChildren();
    var start = total ? Math.min(offset + 1, total) : 0;
    var end = Math.min(offset + limit, total);
    var meta = el("span", "pagination-meta", total ? ("Showing " + start + "-" + end + " of " + total) : "No items");
    var actions = el("div", "pagination-actions");
    var size = document.createElement("select");
    size.className = "page-size";
    [10, 20, 50, 100].forEach(function (n) {
      var opt = document.createElement("option");
      opt.value = String(n);
      opt.textContent = n + " / page";
      if (n === limit) opt.selected = true;
      size.appendChild(opt);
    });
    size.addEventListener("change", function () { onSize(parseInt(size.value, 10) || 20); });
    var prev = el("button", "btn btn-secondary btn-sm", "Prev");
    prev.type = "button";
    prev.disabled = offset <= 0;
    prev.addEventListener("click", onPrev);
    var next = el("button", "btn btn-secondary btn-sm", "Next");
    next.type = "button";
    next.disabled = offset + limit >= total;
    next.addEventListener("click", onNext);
    actions.appendChild(size);
    actions.appendChild(prev);
    actions.appendChild(next);
    container.appendChild(meta);
    container.appendChild(actions);
  }

  async function loadIncidents() {
    if (!els.incidentList) {
      return;
    }
    try {
      var url = "/api/incidents?limit=" + encodeURIComponent(state.incidentLimit) + "&offset=" + encodeURIComponent(state.incidentOffset);
      var response = await fetchTraffic(url, { headers: { Accept: "application/json" } });
      if (!response || !response.ok) {
        throw new Error("Request failed with status " + (response ? response.status : "unknown"));
      }
      var data = (await response.json()).data;
      var items = Array.isArray(data) ? data : data.items;
      if (!Array.isArray(items)) {
        throw new Error("Unexpected response");
      }
      state.incidents = state.city === "ALL"
        ? items
        : items.filter(function (incident) {
            var route = state.routes.find(function (item) {
              return item.name === incident.route_name;
            });
            return !route || route.city === state.city;
          });
      state.incidentTotal = Array.isArray(data) ? items.length : (data.total || 0);
      state.incidentLimit = Array.isArray(data) ? (items.length || 20) : (data.limit || state.incidentLimit);
      state.incidentOffset = Array.isArray(data) ? 0 : (data.offset || 0);
      state.incidentIds = {};
      state.incidents.forEach(function (incident) {
        if (incident && incident.id !== undefined) {
          state.incidentIds[incident.id] = true;
        }
      });
      renderIncidents();
      renderPagination(els.incidentsPagination, state.incidentTotal, state.incidentLimit, state.incidentOffset,
        function () { state.incidentOffset = Math.max(0, state.incidentOffset - state.incidentLimit); loadIncidents(); },
        function () { state.incidentOffset = state.incidentOffset + state.incidentLimit; loadIncidents(); },
        function (n) { state.incidentLimit = n; state.incidentOffset = 0; loadIncidents(); }
      );
    } catch (error) {
      if (!state.incidents.length) {
        els.incidentList.replaceChildren(
          el("div", "card incident-empty", "Could not load incidents. Retrying automatically.")
        );
      }
    }
  }

  function upsertRoute(route) {
    if (!route || route.id === undefined) {
      return;
    }
    var replaced = false;
    for (var i = 0; i < state.routes.length; i += 1) {
      if (state.routes[i].id === route.id) {
        state.routes[i] = route;
        replaced = true;
        break;
      }
    }
    if (!replaced) {
      state.routes.push(route);
    }
    state.lastFetchAt = Date.now();
    updateCityOptions();
    updateSuggestions();
    populateRouteOptions();
    render();
    hideAlert();
    updateLiveTicker();
    if (!els.incidentList) {
      return;
    }
    renderIncidents();
  }

  function removeIncident(incident) {
    if (!incident || incident.id === undefined) return;
    delete state.incidentIds[incident.id];
    state.incidents = state.incidents.filter(function (item) { return item.id !== incident.id; });
    renderIncidents();
  }

  function removeRoute(route) {
    if (!route || route.id === undefined) return;
    state.routes = state.routes.filter(function (item) { return item.id !== route.id; });
    updateCityOptions();
    updateSuggestions();
    populateRouteOptions();
    render();
    updateLiveTicker();
  }

  function handleSocketMessage(event) {
    var message;
    try {
      message = JSON.parse(event.data);
    } catch (error) {
      return;
    }
    if (!message || typeof message !== "object") {
      return;
    }

    if (message.type === "connected") {
      setRealtime("live", "Live - real-time updates");
      loadIncidents();
      return;
    }
    if (message.type === "traffic.updated" || message.type === "route.created" || message.type === "route.updated") {
      upsertRoute(message.route);
      return;
    }
    if (message.type === "route.deleted") {
      removeRoute(message.route);
      return;
    }
    if (message.type === "incident.created" || message.type === "incident.updated") {
      upsertIncident(message.incident);
      return;
    }
    if (message.type === "incident.deleted") {
      removeIncident(message.incident);
      return;
    }
    if (message.type === "city.created" || message.type === "city.deleted") {
      loadCities();
    }
  }

  function scheduleSocketReconnect() {
    if (state.socketRetry) {
      return;
    }
    state.socketRetry = window.setTimeout(function () {
      state.socketRetry = null;
      connectSocket();
    }, 5000);
  }

  function connectSocket() {
    if (!("WebSocket" in window)) {
      setRealtime("offline", "Real-time updates unavailable");
      return;
    }
    if (
      state.socket &&
      (state.socket.readyState === WebSocket.OPEN || state.socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    setRealtime("loading", "Connecting live feed...");
    var protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    var socket;
    try {
      socket = new WebSocket(protocol + "//" + window.location.host + "/ws/traffic");
    } catch (error) {
      scheduleSocketReconnect();
      return;
    }
    state.socket = socket;

    socket.addEventListener("open", function () {
      setRealtime("loading", "Live feed connected");
    });
    socket.addEventListener("message", handleSocketMessage);
    socket.addEventListener("error", function () {
      socket.close();
    });
    socket.addEventListener("close", function () {
      if (state.socket === socket) {
        state.socket = null;
      }
      setRealtime("offline", "Live feed reconnecting…");
      scheduleSocketReconnect();
    });
  }

  function renderSkeletons() {
    var fragment = document.createDocumentFragment();
    for (var i = 0; i < 6; i += 1) {
      var card = el("div", "card skeleton-card");
      card.setAttribute("aria-hidden", "true");
      card.appendChild(el("div", "skeleton-bar skeleton-title"));
      card.appendChild(el("div", "skeleton-bar", null));
      card.lastChild.style.width = "42%";
      card.appendChild(el("div", "skeleton-bar skeleton-path"));
      var metrics = el("div", "skeleton-metrics");
      metrics.appendChild(el("div", "skeleton-bar"));
      metrics.appendChild(el("div", "skeleton-bar"));
      card.appendChild(metrics);
      card.appendChild(el("div", "skeleton-bar skeleton-desc"));
      card.appendChild(el("div", "skeleton-bar"));
      card.lastChild.style.width = "58%";
      fragment.appendChild(card);
    }
    grid.replaceChildren(fragment);
    grid.hidden = false;
    applyEmpty("none");
    hideTrafficError();
  }

  function buildCard(route) {
    var status = route.status || "UNKNOWN";
    var statusKey = status.toLowerCase();
    var card = el("article", "card route-card status-" + statusKey);
    var top = el("div", "route-card-top");
    var heading = el("div", "route-heading");
    heading.appendChild(el("h2", "route-name", route.name));
    heading.appendChild(
      el("p", "route-meta", route.city + " - " + formatDistance(route.distance_km))
    );

    var pill = el("span", "pill pill-" + statusKey);
    pill.appendChild(el("span", "pill-dot"));
    pill.appendChild(document.createTextNode(STATUS_LABELS[status] || "No data"));
    top.appendChild(heading);
    top.appendChild(pill);
    card.appendChild(top);

    var path = el("p", "route-path");
    path.setAttribute("aria-label", route.start_point + " to " + route.end_point);
    path.appendChild(el("span", "path-point", route.start_point));
    var arrow = el("span", "path-arrow", "→");
    arrow.setAttribute("aria-hidden", "true");
    path.appendChild(arrow);
    path.appendChild(el("span", "path-point", route.end_point));
    card.appendChild(path);

    var metrics = el("div", "route-metrics");

    var travelMetric = el("div", "metric");
    travelMetric.appendChild(el("span", "metric-label", "Travel time"));
    travelMetric.appendChild(
      el(
        "strong",
        "metric-value",
        route.travel_time_minutes !== null && route.travel_time_minutes !== undefined
          ? route.travel_time_minutes + " min"
          : "—"
      )
    );

    var delayMetric = el("div", "metric");
    delayMetric.appendChild(el("span", "metric-label", "Delay"));
    var delay = route.delay_minutes;
    var delayText = delay !== null && delay !== undefined && delay > 0 ? "+" + delay + " min" : "No delay";
    var delayValue = el("strong", "metric-value delay-value", delayText);
    if (delay !== null && delay !== undefined && delay > 0) {
      delayValue.classList.add("is-positive");
    }
    delayMetric.appendChild(delayValue);

    metrics.appendChild(travelMetric);
    metrics.appendChild(delayMetric);
    card.appendChild(metrics);

    if (route.description) {
      card.appendChild(el("p", "route-desc", route.description));
    }

    var foot = el("div", "route-card-foot");
    var updated = el("span", "route-updated", "Updated " + relativeTime(route.updated_at));
    if (route.updated_at) {
      var stamp = new Date(route.updated_at);
      if (!Number.isNaN(stamp.getTime())) {
        updated.setAttribute("title", stamp.toLocaleString());
      }
    }
    foot.appendChild(updated);
    foot.appendChild(el("span", "route-status-text", "Status: " + (STATUS_LABELS[status] || "Unknown")));
    card.appendChild(foot);

    return card;
  }

  function updateCounts(routes) {
    var counts = { ALL: routes.length, CLEAR: 0, SLOW: 0, HEAVY: 0 };
    routes.forEach(function (route) {
      if (Object.prototype.hasOwnProperty.call(counts, route.status)) {
        counts[route.status] += 1;
      }
    });
    document.querySelectorAll("[data-count]").forEach(function (node) {
      var key = node.getAttribute("data-count");
      node.textContent = counts[key] !== undefined ? counts[key] : 0;
    });
  }

  function updateCityOptions() {
    var cities = state.cities.slice();
    state.routes.forEach(function (route) {
      if (route.city && cities.indexOf(route.city) === -1) {
        cities.push(route.city);
      }
    });
    cities.sort(function (a, b) {
      return a.localeCompare(b);
    });

    if (state.city !== "ALL" && cities.indexOf(state.city) === -1) {
      state.city = "ALL";
    }

    els.city.replaceChildren();
    els.city.appendChild(new Option("All cities", "ALL"));
    cities.forEach(function (city) {
      var label = city;
      var match = state.citiesData && state.citiesData[city];
      if (match) {
        label = city + ", " + match.country;
      }
      els.city.appendChild(new Option(label, city));
    });
    els.city.value = state.city;
    if (els.cityEyebrow) {
      els.cityEyebrow.textContent =
        state.city === "ALL" ? "Live traffic · Worldwide" : "Live traffic · " + state.city;
    }
  }

  async function loadCities() {
    try {
      var response = await fetchTraffic("/api/traffic/cities?limit=500", {
        headers: { Accept: "application/json" },
      });
      if (!response || !response.ok) {
        return;
      }
      var data = (await response.json()).data;
      state.citiesData = {};
      state.cities = data.map(function (city) {
        state.citiesData[city.name] = city;
        return city.name;
      });
      updateCityOptions();
    } catch (error) {
      /* city filters remain available from loaded routes */
    }
  }

  function updateSuggestions() {
    if (!els.suggestions) {
      return;
    }
    var query = state.query;
    var names = state.routes
      .map(function (route) {
        return route.name;
      })
      .concat(state.cities);
    var seen = {};
    els.suggestions.replaceChildren();
    names.forEach(function (name) {
      var key = name.toLowerCase();
      if (!query || key.indexOf(query) === -1 || seen[key]) {
        return;
      }
      seen[key] = true;
      els.suggestions.appendChild(new Option(name));
    });
  }

  function applyView(view) {
    state.view = view;
    document.body.classList.remove("view-mobile", "view-pc");
    if (view !== "auto") {
      document.body.classList.add("view-" + view);
    }
    try {
      localStorage.setItem("traffic-view", view);
    } catch (error) {
      /* storage is optional */
    }
    document.querySelectorAll(".view-switch [data-view]").forEach(function (button) {
      var active = button.getAttribute("data-view") === view;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function render() {
    if (!state.routes.length) {
      updateCounts([]);
      grid.replaceChildren();
      grid.hidden = true;
      applyEmpty("no-data");
      return;
    }

    var base = state.routes.filter(function (route) {
      var cityMatch = state.city === "ALL" || route.city === state.city;
      var haystack = [route.name, route.city, route.start_point, route.end_point]
        .join(" ")
        .toLowerCase();
      var queryMatch = !state.query || haystack.indexOf(state.query) !== -1;
      return cityMatch && queryMatch;
    });

    hideTrafficError();
    updateCounts(base);

    var filtered = base.filter(function (route) {
      return state.status === "ALL" || route.status === state.status;
    });

    filtered.sort(function (a, b) {
      var severityA = SEVERITY[a.status] !== undefined ? SEVERITY[a.status] : 3;
      var severityB = SEVERITY[b.status] !== undefined ? SEVERITY[b.status] : 3;
      if (severityA !== severityB) {
        return severityA - severityB;
      }
      var delayA = a.delay_minutes || 0;
      var delayB = b.delay_minutes || 0;
      if (delayA !== delayB) {
        return delayB - delayA;
      }
      return a.name.localeCompare(b.name);
    });

    var fragment = document.createDocumentFragment();
    filtered.forEach(function (route) {
      fragment.appendChild(buildCard(route));
    });
    grid.replaceChildren(fragment);
    grid.hidden = filtered.length === 0;
    applyEmpty(filtered.length === 0 ? "filter" : "none");
  }

  async function loadTraffic() {
    if (state.loading) {
      return;
    }
    state.loading = true;
    grid.setAttribute("aria-busy", "true");
    if (els.refresh) {
      els.refresh.classList.add("is-spinning");
    }
    if (!state.lastFetchAt) {
      setLiveState("loading", "Loading live traffic...");
    }

    try {
      var url = "/api/traffic/live?limit=" + encodeURIComponent(state.routeLimit) + "&offset=" + encodeURIComponent(state.routeOffset);
      if (state.city && state.city !== "ALL") {
        url += "&city=" + encodeURIComponent(state.city);
      }
      if (state.query) {
        url += "&search=" + encodeURIComponent(state.query);
      }
      var response = await fetchTraffic(url, { headers: { Accept: "application/json" } });
      if (!response || !response.ok) {
        throw new Error("Request failed with status " + (response ? response.status : "unknown"));
      }
      var data = (await response.json()).data;
      var items = Array.isArray(data) ? data : data.items;
      if (!Array.isArray(items)) {
        throw new Error("Unexpected response");
      }
      state.routes = items;
      state.routeTotal = Array.isArray(data) ? items.length : (data.total || 0);
      state.routeLimit = Array.isArray(data) ? (items.length || 20) : (data.limit || state.routeLimit);
      state.routeOffset = Array.isArray(data) ? 0 : (data.offset || 0);
      state.lastFetchAt = Date.now();
      updateCityOptions();
      updateSuggestions();
      populateRouteOptions();
      hideAlert();
      hideTrafficError();
      render();
      renderPagination(els.routesPagination, state.routeTotal, state.routeLimit, state.routeOffset,
        function () { state.routeOffset = Math.max(0, state.routeOffset - state.routeLimit); loadTraffic(); },
        function () { state.routeOffset = state.routeOffset + state.routeLimit; loadTraffic(); },
        function (n) { state.routeLimit = n; state.routeOffset = 0; loadTraffic(); }
      );
      updateLiveTicker();
    } catch (error) {
      if (!state.lastFetchAt) {
        grid.replaceChildren();
        grid.hidden = true;
        applyEmpty("none");
        showTrafficError("We couldn't load live traffic. Check your connection and try again.");
      } else {
        showAlert("Could not refresh live traffic. It will retry automatically.");
      }
      setLiveState("offline", "Offline - retrying");
    } finally {
      state.loading = false;
      grid.setAttribute("aria-busy", "false");
      if (els.refresh) {
        els.refresh.classList.remove("is-spinning");
      }
    }
  }

  document.querySelectorAll(".segmented [data-status]").forEach(function (button) {
    button.addEventListener("click", function () {
      state.status = button.getAttribute("data-status");
      document.querySelectorAll(".segmented [data-status]").forEach(function (other) {
        var active = other === button;
        other.classList.toggle("is-active", active);
        other.setAttribute("aria-pressed", active ? "true" : "false");
      });
      render();
    });
  });

  if (els.search) {
    els.search.addEventListener("input", function () {
      state.query = els.search.value.trim().toLowerCase();
      state.routeOffset = 0;
      updateSuggestions();
      render();
      if (state.searchTimer) {
        window.clearTimeout(state.searchTimer);
      }
      state.searchTimer = window.setTimeout(loadTraffic, 250);
    });
  }

  if (els.city) {
    els.city.addEventListener("change", function () {
      state.city = els.city.value;
      state.routeOffset = 0;
      if (state.socket && state.socket.readyState === WebSocket.OPEN) {
        state.socket.send(
          JSON.stringify({ type: "subscribe", city: state.city })
        );
      }
      loadTraffic();
      loadIncidents();
    });
  }

  document.querySelectorAll(".view-switch [data-view]").forEach(function (button) {
    button.addEventListener("click", function () {
      applyView(button.getAttribute("data-view"));
    });
  });

  if (els.refresh) {
    els.refresh.addEventListener("click", function () {
      hideAlert();
      loadTraffic();
    });
  }

  if (els.retry) {
    els.retry.addEventListener("click", function () {
      hideTrafficError();
      hideAlert();
      if (!state.routes.length) {
        renderSkeletons();
      }
      loadTraffic();
    });
  }

  if (els.reset) {
    els.reset.addEventListener("click", function () {
      state.status = "ALL";
      state.city = "ALL";
      state.query = "";
      state.routeOffset = 0;
      if (els.search) {
        els.search.value = "";
      }
      if (els.city) {
        els.city.value = "ALL";
      }
      document.querySelectorAll(".segmented [data-status]").forEach(function (other) {
        var active = other.getAttribute("data-status") === "ALL";
        other.classList.toggle("is-active", active);
        other.setAttribute("aria-pressed", active ? "true" : "false");
      });
      updateSuggestions();
      render();
      loadTraffic();
      loadIncidents();
    });
  }

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && Date.now() - state.lastFetchAt > REFRESH_MS) {
      loadTraffic();
    }
  });

  if (els.incidentForm) {
    els.incidentForm.addEventListener("submit", async function (event) {
      if (typeof window.fetch !== "function") {
        return;
      }
      event.preventDefault();
      hideIncidentError();
      hideIncidentFeedback();

      var submitter = els.incidentForm.querySelector('button[type="submit"]');
      var originalText = submitter ? submitter.textContent : "";
      if (submitter) {
        submitter.disabled = true;
        submitter.textContent = "Reporting...";
      }

      try {
        var response = await fetchTraffic("/api/incidents", {
          method: "POST",
          headers: { Accept: "application/json" },
          body: new FormData(els.incidentForm),
        });
        if (!response || !response.ok) {
          var message = "Could not submit your report. Please try again.";
          try {
            var body = await response.json();
            if (body && (body.message || body.detail)) {
              message = body.message || body.detail;
            }
          } catch (parseError) {
            /* keep the generic message */
          }
          showIncidentError(message);
          return;
        }
        var incident = (await response.json()).data;
        els.incidentForm.reset();
        if (els.incidentRoute) {
          els.incidentRoute.selectedIndex = 0;
        }
        upsertIncident(incident);
        showIncidentFeedback("Thanks! Your report is now live.");
      } catch (error) {
        showIncidentError("Network error - your report was not sent.");
      } finally {
        if (submitter) {
          submitter.disabled = false;
          submitter.textContent = originalText || "Submit report";
        }
      }
    });
  }

  var initialView = "auto";
  try {
    initialView = localStorage.getItem("traffic-view") || "auto";
  } catch (error) {
    initialView = "auto";
  }
  applyView(["auto", "mobile", "pc"].indexOf(initialView) !== -1 ? initialView : "auto");
  renderSkeletons();
  loadCities();
  loadTraffic();
  loadIncidents();
  connectSocket();
  window.setInterval(loadTraffic, REFRESH_MS);
  window.setInterval(updateLiveTicker, 5000);
  window.setInterval(function () {
    if (state.socket && state.socket.readyState === WebSocket.OPEN) {
      state.socket.send(JSON.stringify({ type: "ping" }));
    }
  }, 25000);

  if (els.incidentFeedback && els.incidentFeedback.textContent.trim()) {
    els.incidentFeedback.hidden = false;
  }
})();
