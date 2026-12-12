function pageHeaders(frameSource = "'none'") {
  return {
    "Cache-Control": "private, no-store",
    "Content-Security-Policy": `default-src 'none'; frame-src ${frameSource}; script-src 'none'; style-src 'none'; img-src 'none'; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; frame-ancestors 'none'; upgrade-insecure-requests`,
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

function parseBasicCredentials(header) {
  if (typeof header !== "string" || !/^Basic\s+/i.test(header)) return null;

  try {
    const encoded = header.replace(/^Basic\s+/i, "").trim();
    const binary = atob(encoded);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    const decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const separator = decoded.indexOf(":");
    if (separator < 0) return null;

    return {
      username: decoded.slice(0, separator),
      password: decoded.slice(separator + 1)
    };
  } catch {
    return null;
  }
}

function escapeAttribute(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export default {
  async fetch(request, env) {
    const requestUrl = new URL(request.url);
    if (requestUrl.protocol !== "https:") {
      return textResponse("HTTPS is required.", 400);
    }

    if (requestUrl.pathname !== "/tv" && requestUrl.pathname !== "/tv/") {
      return textResponse("Not found.", 404);
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return textResponse("Method not allowed.", 405, { Allow: "GET, HEAD" });
    }

    if (!env.TV_USERNAME || !env.TV_PASSWORD || !env.TV_URL
      || env.TV_URL.length > 2_048) {
      return textResponse("TV authentication is not configured.", 503);
    }

    let tvUrl;
    try {
      tvUrl = new URL(env.TV_URL);
    } catch {
      return textResponse("TV authentication is not configured.", 503);
    }

    if (tvUrl.protocol !== "https:" || tvUrl.username || tvUrl.password || tvUrl.pathname !== "/22"
      || tvUrl.search || tvUrl.hash) {
      return textResponse("TV authentication is not configured.", 503);
    }

    const credentials = parseBasicCredentials(request.headers.get("Authorization"));
    const usernameMatches = credentials
      ? constantTimeEqual(credentials.username, env.TV_USERNAME)
      : false;
    const passwordMatches = credentials
      ? constantTimeEqual(credentials.password, env.TV_PASSWORD)
      : false;

    if (!usernameMatches || !passwordMatches) {
      return textResponse("Authentication required.", 401, {
        "WWW-Authenticate": 'Basic realm="TV protegida", charset="UTF-8"'
      });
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
    <p>Área protegida.</p>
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

    return new Response(request.method === "HEAD" ? null : page, {
      status: 200,
      headers: {
        ...pageHeaders(tvUrl.origin),
        "Content-Type": "text/html; charset=utf-8"
      }
    });
  }
};
