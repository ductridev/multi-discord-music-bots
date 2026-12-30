const clientId = process.env.NEXT_PUBLIC_DISCORD_CLIENT_ID;
const dashboardUrl = process.env.NEXT_PUBLIC_DASHBOARD_URL;

const STATE_KEY = "oauth_state";
const RETURN_KEY = "oauth_return";

export const canSignIn = Boolean(clientId && dashboardUrl);

// Generate a random state string for CSRF protection
function generateState(): string {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  return Array.from(array, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** With `wrappedPath` the visitor signs in only to that page, otherwise as an owner to the dashboard. */
export function startDiscordLogin(wrappedPath?: string) {
  const state = generateState();
  sessionStorage.setItem(STATE_KEY, state);
  if (wrappedPath) sessionStorage.setItem(RETURN_KEY, wrappedPath);
  else sessionStorage.removeItem(RETURN_KEY);

  const params = new URLSearchParams({
    client_id: clientId ?? "",
    redirect_uri: `${dashboardUrl}/auth/callback`,
    response_type: "code",
    scope: wrappedPath ? "identify" : "identify email guilds",
    state,
  });
  window.location.assign(`https://discord.com/api/oauth2/authorize?${params}`);
}

/** What startDiscordLogin left behind. Works once. */
export function takeLogin() {
  const login = {
    state: sessionStorage.getItem(STATE_KEY),
    wrappedPath: sessionStorage.getItem(RETURN_KEY),
  };
  sessionStorage.removeItem(STATE_KEY);
  sessionStorage.removeItem(RETURN_KEY);
  return login;
}
