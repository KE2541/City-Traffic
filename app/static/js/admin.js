(function () {
  "use strict";

  var alertBox = document.getElementById("admin-alert");
  var successBox = document.getElementById("admin-success");
  if (!alertBox) {
    return;
  }

  var state = { cities: [], routes: [], incidents: [], users: [], socket: null, retry: null };

  function request(url, options) {
    var opts = Object.assign({ credentials: "same-origin", headers: { Accept: "application/json" } }, options || {});
    return window.authFetch ? window.authFetch(url, opts) : fetch(url, opts);
  }

  function showError(message) {
    alertBox.textContent = message;
    alertBox.hidden = false;
    if (successBox) {
      successBox.hidden = true;
    }
  }

  function showSuccess(message) {
    if (!successBox) {
      return;
    }
    successBox.textContent = message;
    successBox.hidden = false;
    alertBox.hidden = true;
  }

  function clearMessages() {
    alertBox.hidden = true;
    if (successBox) {
      successBox.hidden = true;
    }
  }

  function button(text) {
    var node = document.createElement("button");
    node.type = "button";
    node.className = "btn btn-secondary btn-sm";
    node.textContent = text;
    return node;
  }

  function cell(text) {
    var node = document.createElement("span");
    node.textContent = text === null || text === undefined ? "—" : String(text);
    return node;
  }

  function row(values) {
    var node = document.createElement("div");
    node.className = "admin-row";
    values.forEach(function (value) {
      node.appendChild(value);
    });
    return node;
  }

  function payload(form) {
    var data = {};
    new FormData(form).forEach(function (value, key) {
      data[key] = value;
    });
    return data;
  }

  async function jsonRequest(url, options, successMessage) {
    clearMessages();
    try {
      var response = await request(url, options);
      if (!response.ok) {
        var body = await response.json().catch(function () { return {}; });
        throw new Error(body.message || body.detail || "Request failed (" + response.status + ")");
      }
      if (successMessage) {
        showSuccess(successMessage);
      }
      await loadAll();
      return response;
    } catch (error) {
      showError(error.message || "Request failed.");
      return null;
    }
  }

  async function loadStats() {
    var response = await request("/api/admin/stats");
    if (!response.ok) {
      return;
    }
    var data = (await response.json()).data;
    Object.keys(data).forEach(function (key) {
      var node = document.getElementById("stat-" + key.replace(/_/g, "_"));
      if (node) {
        node.textContent = data[key];
      }
    });
  }

  async function loadCities() {
    var response = await request("/api/admin/cities");
    if (!response.ok) {
      return;
    }
    state.cities = (await response.json()).data;
    var container = document.getElementById("admin-cities");
    container.replaceChildren();
    state.cities.forEach(function (city) {
      container.appendChild(row([
        cell(city.name),
        cell(city.country),
        cell(city.timezone),
        cell(city.latitude.toFixed(2) + ", " + city.longitude.toFixed(2)),
      ]));
    });
    if (!state.cities.length) {
      container.textContent = "No cities yet.";
    }
  }

  async function loadRoutes() {
    var response = await request("/api/admin/routes");
    if (!response.ok) {
      return;
    }
    state.routes = (await response.json()).data;
    var container = document.getElementById("admin-routes");
    container.replaceChildren();
    state.routes.forEach(function (route) {
      var statusButton = button(route.status || "Set update");
      statusButton.addEventListener("click", function () {
        var status = window.prompt("New status (CLEAR / SLOW / HEAVY)", route.status || "CLEAR");
        if (!status) {
          return;
        }
        var minutes = window.prompt("Travel time in minutes", String(route.travel_time_minutes || 20));
        var delay = window.prompt("Delay in minutes", String(route.delay_minutes || 0));
        var description = window.prompt("Description", route.description || "Traffic update from admin") || "";
        jsonRequest(
          "/api/admin/traffic-updates",
          {
            method: "POST",
            headers: { Accept: "application/json", "Content-Type": "application/json" },
            body: JSON.stringify({
              route_id: route.id,
              status: status.toUpperCase(),
              travel_time_minutes: Number(minutes) || 1,
              delay_minutes: Number(delay) || 0,
              description: description,
            }),
          },
          "Traffic update published to all clients."
        );
      });
      var removeButton = button("Delete");
      removeButton.addEventListener("click", function () {
        if (!window.confirm("Delete " + route.name + "?")) {
          return;
        }
        jsonRequest("/api/admin/routes/" + route.id, { method: "DELETE" }, "Route deleted.");
      });
      container.appendChild(row([
        cell(route.city + " · " + route.name),
        cell(route.status || "No update"),
        cell((route.travel_time_minutes || "—") + " min"),
        cell((route.delay_minutes ? "+" + route.delay_minutes + " min" : "No delay")),
        statusButton,
        removeButton,
      ]));
    });
    if (!state.routes.length) {
      container.textContent = "No routes yet.";
    }
  }

  async function loadIncidents() {
    var response = await request("/api/admin/incidents");
    if (!response.ok) {
      return;
    }
    state.incidents = (await response.json()).data;
    var container = document.getElementById("admin-incidents");
    container.replaceChildren();
    state.incidents.forEach(function (incident) {
      var toggle = button(incident.status === "OPEN" ? "Resolve" : "Reopen");
      toggle.addEventListener("click", function () {
        var next = incident.status === "OPEN" ? "RESOLVED" : "OPEN";
        jsonRequest(
          "/api/admin/incidents/" + incident.id,
          {
            method: "PATCH",
            headers: { Accept: "application/json", "Content-Type": "application/json" },
            body: JSON.stringify({ status: next }),
          },
          "Incident status synced."
        );
      });
      var remove = button("Delete");
      remove.addEventListener("click", function () {
        if (!window.confirm("Delete this incident report?")) {
          return;
        }
        jsonRequest("/api/admin/incidents/" + incident.id, { method: "DELETE" }, "Incident deleted.");
      });
      container.appendChild(row([
        cell(incident.route_name),
        cell(incident.title),
        cell(incident.type),
        cell(incident.status),
        toggle,
        remove,
      ]));
    });
    if (!state.incidents.length) {
      container.textContent = "No incidents yet.";
    }
  }

  async function loadUsers() {
    var response = await request("/api/admin/users");
    if (!response.ok) {
      return;
    }
    state.users = (await response.json()).data;
    var container = document.getElementById("admin-users");
    container.replaceChildren();
    state.users.forEach(function (user) {
      var active = button(user.is_active ? "Disable" : "Enable");
      active.addEventListener("click", function () {
        jsonRequest(
          "/api/admin/users/" + user.id,
          {
            method: "PATCH",
            headers: { Accept: "application/json", "Content-Type": "application/json" },
            body: JSON.stringify({ is_active: !user.is_active }),
          },
          "User access updated."
        );
      });
      var admin = button(user.is_admin ? "Remove admin" : "Make admin");
      admin.addEventListener("click", function () {
        jsonRequest(
          "/api/admin/users/" + user.id,
          {
            method: "PATCH",
            headers: { Accept: "application/json", "Content-Type": "application/json" },
            body: JSON.stringify({ is_admin: !user.is_admin }),
          },
          "User role updated."
        );
      });
      container.appendChild(row([
        cell(user.email),
        cell(user.full_name),
        cell(user.is_active ? "Active" : "Disabled"),
        cell(user.is_admin ? "Admin" : "Motorist"),
        active,
        admin,
      ]));
    });
  }

  function setSync(kind, label) {
    var status = document.getElementById("admin-sync-status");
    var text = document.getElementById("admin-sync-label");
    if (status) {
      status.setAttribute("data-state", kind);
    }
    if (text) {
      text.textContent = label;
    }
  }

  function connectSocket() {
    if (!("WebSocket" in window)) {
      setSync("offline", "Live sync unavailable");
      return;
    }
    var protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    var socket = new WebSocket(protocol + "//" + window.location.host + "/ws/traffic");
    state.socket = socket;
    socket.addEventListener("message", function (event) {
      var message;
      try {
        message = JSON.parse(event.data);
      } catch (error) {
        return;
      }
      if (message.type === "connected") {
        setSync("live", "Live - front and back end synced");
        return;
      }
      if (message.type === "traffic.updated" || (message.type && message.type.indexOf("route.") === 0)) {
        loadRoutes();
        loadStats();
      } else if (message.type && message.type.indexOf("incident.") === 0) {
        loadIncidents();
        loadStats();
      } else if (message.type && message.type.indexOf("city.") === 0) {
        loadCities();
        loadStats();
      }
    });
    socket.addEventListener("close", function () {
      setSync("offline", "Live feed reconnecting…");
      if (!state.retry) {
        state.retry = window.setTimeout(function () {
          state.retry = null;
          connectSocket();
        }, 5000);
      }
    });
  }

  function loadAll() {
    loadStats();
    loadCities();
    loadRoutes();
    loadIncidents();
    loadUsers();
  }

  document.getElementById("city-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    var form = event.currentTarget;
    var data = payload(form);
    data.latitude = Number(data.latitude);
    data.longitude = Number(data.longitude);
    var response = await jsonRequest(
      "/api/admin/cities",
      {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(data),
      },
      "City added and available to all users."
    );
    if (response) {
      form.reset();
    }
  });

  document.getElementById("route-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    var form = event.currentTarget;
    var data = payload(form);
    data.distance_km = Number(data.distance_km);
    var response = await jsonRequest(
      "/api/admin/routes",
      {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(data),
      },
      "Route added and broadcast to connected clients."
    );
    if (response) {
      form.reset();
    }
  });

  document.getElementById("refresh-admin").addEventListener("click", loadAll);
  document.getElementById("simulate-session").addEventListener("click", function () {
    jsonRequest("/api/admin/simulate/session", { method: "POST" }, "Simulated update broadcast.");
  });

  loadAll();
  connectSocket();
})();
