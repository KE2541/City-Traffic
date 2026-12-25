(function () {
  "use strict";

  function applyTheme(theme) {
    var next = theme === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch (e) {}
    var btn = document.getElementById("theme-toggle");
    if (btn) {
      var isDark = next === "dark";
      btn.setAttribute("aria-label", isDark ? "Switch to light mode" : "Switch to dark mode");
      btn.setAttribute("title", isDark ? "Switch to light mode" : "Switch to dark mode");
      var icon = btn.querySelector(".theme-toggle-icon");
      var text = btn.querySelector(".theme-toggle-text");
      if (icon) icon.textContent = isDark ? "☀️" : "🌙";
      if (text) text.textContent = isDark ? "Light" : "Dark";
    }
  }

  function initTheme() {
    var stored = null;
    try { stored = localStorage.getItem("theme"); } catch (e) {}
    var prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    var theme = stored || (prefersDark ? "dark" : "light");
    // Default/auto: prefer dark unless user/system explicitly chose light.
    if (!stored && !window.matchMedia) theme = "dark";
    applyTheme(theme);
    var btn = document.getElementById("theme-toggle");
    if (btn) {
      btn.addEventListener("click", function () {
        var current = document.documentElement.dataset.theme || "dark";
        applyTheme(current === "dark" ? "light" : "dark");
      });
    }
    if (window.matchMedia) {
      var mq = window.matchMedia("(prefers-color-scheme: dark)");
      var handler = function (e) {
        var hasStored = null;
        try { hasStored = localStorage.getItem("theme"); } catch (err) {}
        if (!hasStored) applyTheme(e.matches ? "dark" : "light");
      };
      if (mq.addEventListener) mq.addEventListener("change", handler);
      else if (mq.addListener) mq.addListener(handler);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initTheme);
  } else {
    initTheme();
  }

  document.addEventListener("click", function (event) {
    var toggle = event.target.closest("[data-pw-toggle]");
    if (!toggle) {
      return;
    }
    var input = document.getElementById(toggle.getAttribute("data-pw-toggle"));
    if (!input) {
      return;
    }
    var show = input.type === "password";
    input.type = show ? "text" : "password";
    toggle.textContent = show ? "Hide" : "Show";
    toggle.setAttribute("aria-label", show ? "Hide password" : "Show password");
  });

  document.querySelectorAll("form[data-loading]").forEach(function (form) {
    form.addEventListener("submit", function (event) {
      var submitter = event.submitter || form.querySelector('button[type="submit"]');
      if (!submitter || submitter.disabled) {
        return;
      }
      var label =
        submitter.getAttribute("data-loading-label") ||
        form.getAttribute("data-loading-label") ||
        "Please wait…";
      submitter.setAttribute("data-original-text", submitter.textContent);
      submitter.textContent = label;
      submitter.disabled = true;
    });
  });

  window.addEventListener("pageshow", function () {
    document
      .querySelectorAll("button[data-original-text]")
      .forEach(function (button) {
        button.textContent = button.getAttribute("data-original-text");
        button.removeAttribute("data-original-text");
        button.disabled = false;
      });
  });

  async function refreshSession() {
    try {
      var response = await fetch("/auth/refresh", {
        method: "POST",
        headers: { Accept: "application/json" },
        credentials: "same-origin",
      });
      return response.ok;
    } catch (error) {
      return false;
    }
  }

  async function authFetch(url, options) {
    options = options || {};
    var requestOptions = Object.assign({ credentials: "same-origin" }, options);
    var response = await fetch(url, requestOptions);
    if (response.status === 401) {
      var refreshed = await refreshSession();
      if (refreshed) {
        response = await fetch(url, requestOptions);
      } else {
        window.location.href = "/login?next=" + encodeURIComponent(window.location.pathname);
        return response;
      }
    }
    return response;
  }

  window.authFetch = authFetch;

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("/static/sw.js").catch(function () {});
    });
  }

  var verifyButton = document.getElementById("verify-session");
  if (verifyButton) {
    verifyButton.addEventListener("click", async function () {
      var output = document.getElementById("verify-result");
      if (!output) {
        return;
      }
      output.textContent = "Checking session…";
      try {
        var response = await authFetch("/auth/me", {
          headers: { Accept: "application/json" },
        });
        if (!response.ok) {
          output.textContent = "Session check failed. Please log in again.";
          return;
        }
        var body = await response.json();
        output.textContent = "Session valid for " + body.data.email + ".";
      } catch (error) {
        output.textContent = "Network error while checking session.";
      }
    });
  }
})();
