// Builds the app once per isolate so in-memory caches and counters live across requests.
export function makeHandler(buildApp) {
  let app = null;
  return async (request, env) => {
    if (!app) app = buildApp(env);
    return app(request);
  };
}
