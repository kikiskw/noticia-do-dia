const SESSION_DURATION_SECONDS = 30 * 60;
const MAX_CREDENTIAL_BODY_BYTES = 2_048;
const SESSION_COOKIE_NAME = "tv_session";
const MAX_LOGIN_ATTEMPTS = 3;
const LOGIN_LOCKOUT_SECONDS = 15 * 60;

function pageHeaders(frameSource = "'none'", formAction = "'none'") {
  return {
    "Cache-Control": "private, no-store",
    "Content-Security-Policy": `default-src 'none'; frame-src ${frameSource}; script-src 'none'; style-src 'none'; img-src 'none'; connect-src 'none'; base-uri 'none'; form-action ${formAction}; object-src 'none'; frame-ancestors 'none'; upgrade-insecure-requests`,
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY"
  };
}

function textResponse(body, status, extraHeaders = {}) {
  return new Response(body, {
    status,
    headers: {
      ...pageHeaders(),
      "Content-Type": "text/plain; charset=utf-8",
      ...extraHeaders
    }
  });
}

function htmlResponse(body, status, frameSource = "'none'", formAction = "'none'", extraHeaders = {}) {
  return new Response(body, {
    status,
    headers: {
      ...pageHeaders(frameSource, formAction),
      "Content-Type": "text/html; charset=utf-8",
      ...extraHeaders
    }
  });
}

function constantTimeEqual(left, right) {
  const encoder = new TextEncoder();
  const leftBytes = encoder.encode(left);
  const rightBytes = encoder.encode(right);
  let mismatch = leftBytes.length ^ rightBytes.length;
  const length = Math.max(leftBytes.length, rightBytes.length);

  for (let index = 0; index < length; index += 1) {
    mismatch |= (leftBytes[index] || 0) ^ (rightBytes[index] || 0);
  }

  return mismatch === 0;
}

function base64UrlEncode(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;

  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const binary = atob(padded);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch {
    return null;
  }
}

function getSessionToken(request) {
  const cookieHeader = request.headers.get("Cookie") || "";
  const prefix = `${SESSION_COOKIE_NAME}=`;
  const cookie = cookieHeader.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  return cookie ? cookie.slice(prefix.length) : "";
}

async function createSession(secret) {
  const expiresAt = Math.floor(Date.now() / 1_000) + SESSION_DURATION_SECONDS;
  const payload = String(expiresAt);
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload))
  );
  return `${payload}.${base64UrlEncode(signature)}`;
}

async function isValidSession(token, secret) {
  if (typeof token !== "string" || token.length > 128) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;

  const expiresAt = Number(parts[0]);
  const now = Math.floor(Date.now() / 1_000);
  if (!Number.isSafeInteger(expiresAt)
    || expiresAt <= now
    || expiresAt > now + SESSION_DURATION_SECONDS) {
    return false;
  }

  const signature = base64UrlDecode(parts[1]);
  if (!signature || signature.length !== 32) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );
  return crypto.subtle.verify(
    "HMAC",
    key,
    signature,
    new TextEncoder().encode(parts[0])
  );
}

async function readFormBody(request) {
  const reader = request.body?.getReader();
  if (!reader) return "";

  const decoder = new TextDecoder();
  let body = "";
  let byteLength = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    byteLength += value.byteLength;
    if (byteLength > MAX_CREDENTIAL_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }

  return body + decoder.decode();
}

function escapeAttribute(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function loginPage(errorMessage = "") {
  const error = errorMessage
    ? `<p role="alert">${errorMessage}</p>`
    : "";

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Acesso à TV ao vivo | Notícia do Dia</title>
</head>
<body>
  <main>
    <h1>Acesso à TV ao vivo</h1>
    <p>Entre com seu usuário e senha para continuar.</p>
    ${error}
    <form method="post" action="/tv" autocomplete="on">
      <p>
        <label for="username">Usuário</label><br>
        <input id="username" name="username" type="text" autocomplete="username" maxlength="100" required>
      </p>
      <p>
        <label for="password">Senha</label><br>
        <input id="password" name="password" type="password" autocomplete="current-password" maxlength="256" required>
      </p>
      <button type="submit">Entrar</button>
    </form>
  </main>
</body>
</html>`;
}

function loginCookie(token) {
  return `${SESSION_COOKIE_NAME}=${token}; Max-Age=${SESSION_DURATION_SECONDS}; Path=/tv; Secure; HttpOnly; SameSite=Strict`;
}

function clearSessionCookie() {
  return `${SESSION_COOKIE_NAME}=; Max-Age=0; Path=/tv; Secure; HttpOnly; SameSite=Strict`;
}

async function getLoginAttemptKey(request, secret) {
  const address = request.headers.get("CF-Connecting-IP");
  if (!address) return null;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(address))
  );
  return `tv-login:${base64UrlEncode(signature)}`;
}

async function getLoginAttemptState(kv, key) {
  if (!kv) return null;
  const state = await kv.get(key, { type: "json" });
  if (!state || !Number.isSafeInteger(state.attempts)
    || !Number.isSafeInteger(state.lockedUntil)) {
    return { attempts: 0, lockedUntil: 0 };
  }
  return state;
}

async function saveLoginAttemptState(kv, key, state) {
  await kv.put(key, JSON.stringify(state), {
    expirationTtl: LOGIN_LOCKOUT_SECONDS
  });
}

export default {
  async fetch(request, env) {
    const requestUrl = new URL(request.url);
    const isTvPath = requestUrl.pathname === "/tv" || requestUrl.pathname === "/tv/";
    const isLogoutPath = requestUrl.pathname === "/tv/logout";

    if (requestUrl.protocol !== "https:") {
      return textResponse("HTTPS is required.", 400);
    }

    if (!isTvPath && !isLogoutPath) {
      return textResponse("Not found.", 404);
    }

    if (request.method !== "GET" && request.method !== "HEAD" && request.method !== "POST") {
      return textResponse("Method not allowed.", 405, { Allow: "GET, HEAD, POST" });
    }

    if (isLogoutPath) {
      if (request.method !== "POST") {
        return textResponse("Method not allowed.", 405, { Allow: "POST" });
      }
      if (request.headers.get("Origin") !== requestUrl.origin) {
        return textResponse("Request rejected.", 403);
      }
      return new Response(null, {
        status: 303,
        headers: {
          ...pageHeaders(),
          Location: "/tv",
          "Set-Cookie": clearSessionCookie()
        }
      });
    }

    if (!env.TV_USERNAME || !env.TV_PASSWORD || !env.TV_SESSION_SECRET
      || new TextEncoder().encode(env.TV_SESSION_SECRET).length < 32
      || typeof env.TV_URL !== "string" || env.TV_URL.length > 2_048
      || !env.TV_LOGIN_ATTEMPTS) {
      return textResponse("TV authentication is not configured.", 503);
    }

    let tvUrl;
    try {
      tvUrl = new URL(env.TV_URL);
    } catch {
      return textResponse("TV authentication is not configured.", 503);
    }

    if (tvUrl.protocol !== "https:" || tvUrl.username || tvUrl.password
      || tvUrl.pathname !== "/22" || tvUrl.search || tvUrl.hash) {
      return textResponse("TV authentication is not configured.", 503);
    }

    if (request.method === "POST") {
      if (request.headers.get("Origin") !== requestUrl.origin) {
        return textResponse("Request rejected.", 403);
      }

      const contentType = request.headers.get("Content-Type") || "";
      if (!/^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(contentType)) {
        return textResponse("Unsupported form format.", 415);
      }

      let body;
      try {
        body = await readFormBody(request);
      } catch {
        return textResponse("Invalid form submission.", 400);
      }
      if (body === null) return textResponse("Form is too large.", 413);

      const form = new URLSearchParams(body);
      const username = form.get("username");
      const password = form.get("password");
      const attemptKey = await getLoginAttemptKey(request, env.TV_SESSION_SECRET);
      if (!attemptKey) {
        return textResponse("Unable to verify this request.", 503);
      }

      let attemptState;
      try {
        attemptState = await getLoginAttemptState(env.TV_LOGIN_ATTEMPTS, attemptKey);
      } catch {
        return textResponse("Login service unavailable.", 503);
      }

      const now = Math.floor(Date.now() / 1_000);
      if (attemptState.lockedUntil > now) {
        return htmlResponse(
          loginPage("Acesso bloqueado temporariamente. Tente novamente em 15 minutos."),
          429,
          "'none'",
          "'self'",
          { "Retry-After": String(attemptState.lockedUntil - now) }
        );
      }

      const usernameMatches = typeof username === "string"
        && constantTimeEqual(username, env.TV_USERNAME);
      const passwordMatches = typeof password === "string"
        && constantTimeEqual(password, env.TV_PASSWORD);
      if (typeof username !== "string" || typeof password !== "string"
        || username.length > 100 || password.length > 256
        || !usernameMatches || !passwordMatches) {
        const attempts = attemptState.attempts + 1;
        const lockedUntil = attempts >= MAX_LOGIN_ATTEMPTS
          ? now + LOGIN_LOCKOUT_SECONDS
          : 0;

        try {
          await saveLoginAttemptState(env.TV_LOGIN_ATTEMPTS, attemptKey, {
            attempts,
            lockedUntil
          });
        } catch {
          return textResponse("Login service unavailable.", 503);
        }

        const message = lockedUntil
          ? "Acesso bloqueado temporariamente. Tente novamente em 15 minutos."
          : `Usuário ou senha incorretos. Tentativas restantes: ${MAX_LOGIN_ATTEMPTS - attempts}.`;
        return htmlResponse(
          loginPage(message),
          lockedUntil ? 429 : 401,
          "'none'",
          "'self'",
          lockedUntil ? { "Retry-After": String(LOGIN_LOCKOUT_SECONDS) } : {}
        );
      }

      try {
        await env.TV_LOGIN_ATTEMPTS.delete(attemptKey);
      } catch {
        return textResponse("Login service unavailable.", 503);
      }

      const token = await createSession(env.TV_SESSION_SECRET);
      return new Response(null, {
        status: 303,
        headers: {
          ...pageHeaders(),
          Location: "/tv",
          "Set-Cookie": loginCookie(token)
        }
      });
    }

    const sessionToken = getSessionToken(request);
    let authenticated = false;
    if (sessionToken) {
      authenticated = await isValidSession(sessionToken, env.TV_SESSION_SECRET);
    }

    if (!authenticated) {
      const headers = sessionToken ? { "Set-Cookie": clearSessionCookie() } : {};
      return htmlResponse(
        request.method === "HEAD" ? null : loginPage(),
        200,
        "'none'",
        "'self'",
        headers
      );
    }

    const page = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>TV ao vivo | Notícia do Dia</title>
</head>
<body>
  <main>
    <h1>TV ao vivo</h1>
    <form method="post" action="/tv/logout">
      <button type="submit">Sair</button>
    </form>
    <iframe
      src="${escapeAttribute(tvUrl.href)}"
      title="Transmissão da TV ao vivo"
      width="100%"
      height="640"
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowfullscreen
      loading="lazy"
      sandbox="allow-scripts allow-popups allow-presentation"
      referrerpolicy="no-referrer">
    </iframe>
  </main>
</body>
</html>`;

    return htmlResponse(
      request.method === "HEAD" ? null : page,
      200,
      tvUrl.origin,
      "'self'"
    );
  }
};
