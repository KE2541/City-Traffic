(function () {
  var root = document.getElementById("swagger-ui")
  if (!root || typeof window.SwaggerUIBundle !== "function") return
  var standalone =
    window.SwaggerUIStandalonePreset ||
    (window.SwaggerUIBundle && window.SwaggerUIBundle.SwaggerUIStandalonePreset)
  var presets = [window.SwaggerUIBundle.presets.apis]
  if (standalone) presets.push(standalone)
  window.ui = window.SwaggerUIBundle({
    url: root.dataset.openapiUrl || "/openapi.json",
    dom_id: "#swagger-ui",
    deepLinking: true,
    showExtensions: true,
    showCommonExtensions: true,
    oauth2RedirectUrl: window.location.origin + (root.dataset.oauth2RedirectUrl || "/docs/oauth2-redirect"),
    layout: "BaseLayout",
    presets: presets
  })
})()
