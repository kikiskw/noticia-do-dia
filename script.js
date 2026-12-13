const newsGrid = document.querySelector("#news-grid");
const newsStatus = document.querySelector("#news-status");
const newsTitle = document.querySelector("#news-title");
const searchForm = document.querySelector("#search-form");
const searchInput = document.querySelector("#search-input");
const refreshButton = document.querySelector("#refresh-news");
const marketGrid = document.querySelector("#market-grid");
const marketStatus = document.querySelector("#market-status");
const chartStatus = document.querySelector("#chart-status");
const economyIndicators = document.querySelector("#economy-indicators");
const indicatorsStatus = document.querySelector("#indicators-status");
const economyNewsGrid = document.querySelector("#economy-news-grid");
const economyNewsStatus = document.querySelector("#economy-news-status");
const publicTvPlayer = document.querySelector("#public-tv-player");
const publicTvOpen = document.querySelector("#public-tv-open");
const publicTvFallback = document.querySelector("#public-tv-fallback");

const fallbackImage = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='800' height='450' viewBox='0 0 800 450'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' x2='1'%3E%3Cstop stop-color='%23071a2f'/%3E%3Cstop offset='1' stop-color='%231685ff'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='800' height='450' fill='url(%23g)'/%3E%3Ccircle cx='400' cy='205' r='58' fill='%2317c7d5' opacity='.8'/%3E%3Cpath d='M350 205h100M400 155v100' stroke='white' stroke-width='16' stroke-linecap='round'/%3E%3Ctext x='400' y='315' text-anchor='middle' fill='white' font-family='Arial' font-size='28' font-weight='700'%3ENOTÍCIA DO DIA%3C/text%3E%3C/svg%3E";

const MAX_SEARCH_LENGTH = 100;
const NEWS_COOLDOWN_MS = 5_000;
const NEWS_TIMEOUT_MS = 15_000;
const MARKET_TIMEOUT_MS = 10_000;
const MARKET_REFRESH_MS = 60_000;
const MARKET_HISTORY_DAYS = 15;

let newsRequestController;
let marketRequestController;
let economyNewsRequestController;
let lastNewsRequestAt = 0;
let lastEconomyNewsRequestAt = 0;

function createElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function showNewsSkeleton() {
  newsGrid.replaceChildren(
    ...Array.from({ length: 6 }, () => createElement("div", "skeleton"))
  );
}

function safeHttpsUrl(value) {
  if (typeof value !== "string" || value.length > 2_048) return null;

  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function safeImageUrl(value) {
  if (value === fallbackImage) return fallbackImage;
  return safeHttpsUrl(value);
}

function normalizeSearch(value) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, MAX_SEARCH_LENGTH);
}

function formatNewsDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Agora";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

function showNewsError() {
  newsGrid.replaceChildren();
  newsStatus.textContent = "Não foi possível consultar as notícias. Verifique sua conexão e tente novamente.";
  newsStatus.classList.add("visible");
}

function renderNews(items) {
  const fragment = document.createDocumentFragment();

  items.slice(0, 9).forEach((item) => {
    const source = item.author || item.feed?.title || "Google Notícias";
    const description = typeof item.description === "string"
      ? item.description.replace(/<[^>]*>/g, "").trim()
      : "Leia a notícia completa na fonte.";
    const link = safeHttpsUrl(item.link);
    const imageUrl = safeImageUrl(item.thumbnail);

    const article = createElement("article", "news-card");
    const image = createElement("img", "news-image");
    image.src = imageUrl || fallbackImage;
    image.alt = "";
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";
    image.addEventListener("error", () => {
      image.src = fallbackImage;
    }, { once: true });

    const body = createElement("div", "news-body");
    const meta = createElement("div", "news-meta");
    const time = createElement("time", "", formatNewsDate(item.pubDate));
    time.dateTime = typeof item.pubDate === "string" ? item.pubDate.slice(0, 64) : "";
    meta.append(
      createElement("span", "news-source", String(source).slice(0, 120)),
      time
    );

    const heading = createElement("h3");
    if (link) {
      const anchor = createElement("a", "", String(item.title).slice(0, 240));
      anchor.href = link;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      heading.append(anchor);
    } else {
      heading.textContent = String(item.title).slice(0, 240);
    }

    body.append(meta, heading, createElement("p", "", description.slice(0, 600)));
    article.append(image, body);
    fragment.append(article);
  });

  newsGrid.replaceChildren(fragment);
}

async function fetchNews(query = "") {
  const normalizedQuery = normalizeSearch(query);
  const now = Date.now();

  if (now - lastNewsRequestAt < NEWS_COOLDOWN_MS) return;
  lastNewsRequestAt = now;

  if (newsRequestController) newsRequestController.abort();
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, NEWS_TIMEOUT_MS);
  newsRequestController = controller;

  showNewsSkeleton();
  newsStatus.classList.remove("visible");
  refreshButton.classList.add("loading");
  refreshButton.disabled = true;

  const searchTerm = normalizedQuery || "Brasil economia política tecnologia";
  const rssUrl = new URL("https://news.google.com/rss/search");
  rssUrl.searchParams.set("q", searchTerm);
  rssUrl.searchParams.set("hl", "pt-BR");
  rssUrl.searchParams.set("gl", "BR");
  rssUrl.searchParams.set("ceid", "BR:pt-419");

  const apiUrl = new URL("https://api.rss2json.com/v1/api.json");
  apiUrl.searchParams.set("rss_url", rssUrl.href);
  apiUrl.searchParams.set("count", "12");

  try {
    const response = await fetch(apiUrl, {
      signal: controller.signal,
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer"
    });
    if (!response.ok) throw new Error("News request failed");

    const data = await response.json();
    if (data.status !== "ok" || !Array.isArray(data.items)) {
      throw new Error("Invalid news response");
    }

    const items = data.items.filter((item) =>
      item && typeof item.title === "string" && safeHttpsUrl(item.link)
    );
    if (newsRequestController !== controller) return;
    newsTitle.textContent = normalizedQuery
      ? `Resultados para "${normalizedQuery}"`
      : "Notícias em destaque";

    if (!items.length) {
      newsGrid.replaceChildren(
        createElement("div", "empty-state", "Nenhuma notícia encontrada. Tente outro termo.")
      );
      return;
    }

    renderNews(items);
  } catch (error) {
    if (newsRequestController === controller
      && (timedOut || error.name !== "AbortError")) {
      showNewsError();
    }
  } finally {
    clearTimeout(timeoutId);
    if (newsRequestController === controller) {
      refreshButton.classList.remove("loading");
      refreshButton.disabled = false;
    }
  }
}

function formatCurrency(value, digits = 2) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  }).format(value);
}

function toFiniteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function renderMarket(items) {
  const fragment = document.createDocumentFragment();

  items.forEach((item) => {
    const isDown = item.change < 0;
    const sign = item.change > 0 ? "+" : "";
    const marketItem = createElement("div", "market-item");
    marketItem.append(
      createElement("span", "market-name", item.name),
      createElement("strong", "market-value", item.value),
      createElement(
        "span",
        `market-change${isDown ? " down" : ""}`,
        `${sign}${item.change.toFixed(2)}% hoje`
      )
    );
    fragment.append(marketItem);
  });

  marketGrid.replaceChildren(fragment);
  marketStatus.textContent = `Atualizado às ${new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).format(new Date())}`;
}

function renderChart(svg, values, valueElement, changeElement, formatter) {
  const width = 600;
  const height = 220;
  const padding = 22;
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const range = maximum - minimum || 1;
  const points = values.map((value, index) => {
    const x = padding + (index / (values.length - 1)) * (width - padding * 2);
    const y = height - padding - ((value - minimum) / range) * (height - padding * 2);
    return [x, y];
  });
  const linePoints = points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
  const areaPoints = `${points[0][0]},${height - padding} ${linePoints} ${points.at(-1)[0]},${height - padding}`;
  const latest = values.at(-1);
  const previous = values.at(-2);
  const change = ((latest - previous) / previous) * 100;

  svg.replaceChildren();
  const namespace = "http://www.w3.org/2000/svg";
  const area = document.createElementNS(namespace, "polygon");
  area.setAttribute("points", areaPoints);
  area.setAttribute("class", "chart-area");
  const line = document.createElementNS(namespace, "polyline");
  line.setAttribute("points", linePoints);
  line.setAttribute("class", "chart-line");
  const latestPoint = document.createElementNS(namespace, "circle");
  latestPoint.setAttribute("cx", points.at(-1)[0]);
  latestPoint.setAttribute("cy", points.at(-1)[1]);
  latestPoint.setAttribute("r", "6");
  latestPoint.setAttribute("class", "chart-point");
  svg.append(area, line, latestPoint);

  valueElement.textContent = formatter(latest);
  changeElement.textContent = `${change >= 0 ? "+" : ""}${change.toFixed(2)}% ontem`;
  changeElement.classList.toggle("down", change < 0);
}

function renderChartError() {
  chartStatus.textContent = "Gráficos indisponíveis";
  document.querySelectorAll(".market-chart").forEach((chart) => {
    chart.replaceChildren();
    chart.classList.add("chart-error");
  });
}

async function fetchMarketHistory() {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), MARKET_TIMEOUT_MS);

  try {
    const [usdResponse, eurResponse] = await Promise.all([
      fetch(`https://economia.awesomeapi.com.br/json/daily/USD-BRL/${MARKET_HISTORY_DAYS}`, {
        signal: controller.signal,
        credentials: "omit",
        referrerPolicy: "no-referrer"
      }),
      fetch(`https://economia.awesomeapi.com.br/json/daily/EUR-BRL/${MARKET_HISTORY_DAYS}`, {
        signal: controller.signal,
        credentials: "omit",
        referrerPolicy: "no-referrer"
      })
    ]);

    if (!usdResponse.ok || !eurResponse.ok) {
      throw new Error("Market history request failed");
    }

    const [usdData, eurData] = await Promise.all([
      usdResponse.json(),
      eurResponse.json()
    ]);
    const usdValues = usdData
      .map((item) => toFiniteNumber(item.bid))
      .filter((value) => value !== null)
      .reverse();
    const eurValues = eurData
      .map((item) => toFiniteNumber(item.bid))
      .filter((value) => value !== null)
      .reverse();

    if (usdValues.length < 2 || eurValues.length < 2) {
      throw new Error("Invalid market history");
    }

    renderChart(
      document.querySelector("#usd-chart"),
      usdValues,
      document.querySelector("#usd-chart-value"),
      document.querySelector("#usd-chart-change"),
      (value) => formatCurrency(value)
    );
    renderChart(
      document.querySelector("#eur-chart"),
      eurValues,
      document.querySelector("#eur-chart-value"),
      document.querySelector("#eur-chart-change"),
      (value) => formatCurrency(value)
    );
    chartStatus.textContent = "Atualizado agora";
  } catch (error) {
    if (error.name !== "AbortError") renderChartError();
  } finally {
    clearTimeout(timeoutId);
  }
}

function renderEconomyNews(items) {
  const fragment = document.createDocumentFragment();

  items.slice(0, 6).forEach((item) => {
    const link = safeHttpsUrl(item.link);
    const article = createElement("article", "economy-news-item");
    const source = createElement(
      "span",
      "economy-news-source",
      String(item.author || item.feed?.title || "Google Notícias").slice(0, 120)
    );
    const heading = createElement("h4");
    if (link) {
      const anchor = createElement("a", "", String(item.title).slice(0, 240));
      anchor.href = link;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      heading.append(anchor);
    } else {
      heading.textContent = String(item.title).slice(0, 240);
    }
    article.append(source, heading);
    fragment.append(article);
  });

  economyNewsGrid.replaceChildren(fragment);
}

async function fetchEconomyIndicators() {
  const series = [
    { id: 11, name: "Taxa Selic", suffix: "%" },
    { id: 432, name: "CDI", suffix: "% a.d." },
    { id: 433, name: "IPCA", suffix: "%" }
  ];

  indicatorsStatus.textContent = "Atualizando indicadores...";

  try {
    const responses = await Promise.all(series.map(async (indicator) => {
      const response = await fetch(
        `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${indicator.id}/dados/ultimos/1?formato=json`,
        { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" }
      );
      if (!response.ok) throw new Error(`BCB series ${indicator.id} request failed`);

      const data = await response.json();
      const latest = Array.isArray(data) ? data.at(-1) : null;
      const value = latest ? toFiniteNumber(String(latest.valor).replace(",", ".")) : null;
      return { ...indicator, value, date: latest?.data || "" };
    }));

    const fragment = document.createDocumentFragment();
    responses.forEach((indicator) => {
      const card = createElement("article", "economy-indicator");
      card.append(
        createElement("span", "", indicator.name),
        createElement(
          "strong",
          "",
          indicator.value === null ? "Indisponível" : `${indicator.value.toFixed(2)}${indicator.suffix}`
        )
      );
      if (indicator.date) card.title = `Último registro em ${indicator.date}`;
      fragment.append(card);
    });

    economyIndicators.replaceChildren(fragment);
    indicatorsStatus.textContent = "Dados oficiais atualizados";
  } catch {
    economyIndicators.replaceChildren(
      createElement("div", "economy-indicator indicator-loading", "Não foi possível carregar os indicadores oficiais.")
    );
    indicatorsStatus.textContent = "Indisponíveis";
  }
}

async function fetchEconomyNews() {
  const now = Date.now();
  if (now - lastEconomyNewsRequestAt < NEWS_COOLDOWN_MS) return;
  lastEconomyNewsRequestAt = now;

  if (economyNewsRequestController) economyNewsRequestController.abort();
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, NEWS_TIMEOUT_MS);
  economyNewsRequestController = controller;

  economyNewsStatus.classList.remove("visible");
  economyNewsGrid.replaceChildren(createElement("div", "economy-news-loading", "Atualizando notícias econômicas..."));

  const rssUrl = new URL("https://news.google.com/rss/search");
  rssUrl.searchParams.set("q", "economia Brasil mercado finanças");
  rssUrl.searchParams.set("hl", "pt-BR");
  rssUrl.searchParams.set("gl", "BR");
  rssUrl.searchParams.set("ceid", "BR:pt-419");

  const apiUrl = new URL("https://api.rss2json.com/v1/api.json");
  apiUrl.searchParams.set("rss_url", rssUrl.href);
  apiUrl.searchParams.set("count", "8");

  try {
    const response = await fetch(apiUrl, {
      signal: controller.signal,
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer"
    });
    if (!response.ok) throw new Error("Economy news request failed");

    const data = await response.json();
    if (data.status !== "ok" || !Array.isArray(data.items)) {
      throw new Error("Invalid economy news response");
    }

    const items = data.items.filter((item) =>
      item && typeof item.title === "string" && safeHttpsUrl(item.link)
    );
    if (economyNewsRequestController !== controller) return;
    if (!items.length) {
      economyNewsGrid.replaceChildren(
        createElement("div", "economy-news-loading", "Nenhuma notícia econômica encontrada.")
      );
      return;
    }
    renderEconomyNews(items);
  } catch (error) {
    if (economyNewsRequestController === controller
      && (timedOut || error.name !== "AbortError")) {
      economyNewsGrid.replaceChildren();
      economyNewsStatus.textContent = "Não foi possível atualizar as notícias econômicas.";
      economyNewsStatus.classList.add("visible");
    }
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchMarket() {
  if (marketRequestController) marketRequestController.abort();
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, MARKET_TIMEOUT_MS);
  marketRequestController = controller;

  try {
    const currencyResponse = await fetch(
      "https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL,BTC-BRL",
      {
        signal: controller.signal,
        credentials: "omit",
        referrerPolicy: "no-referrer"
      }
    );

    if (!currencyResponse.ok) {
      throw new Error("Market request failed");
    }

    const currencies = await currencyResponse.json();

    const usdBid = toFiniteNumber(currencies.USDBRL?.bid);
    const usdChange = toFiniteNumber(currencies.USDBRL?.pctChange);
    const eurBid = toFiniteNumber(currencies.EURBRL?.bid);
    const eurChange = toFiniteNumber(currencies.EURBRL?.pctChange);
    const btcBid = toFiniteNumber(currencies.BTCBRL?.bid);
    const btcChange = toFiniteNumber(currencies.BTCBRL?.pctChange);

    if ([usdBid, usdChange, eurBid, eurChange, btcBid, btcChange]
      .some((value) => value === null)) {
      throw new Error("Invalid market response");
    }

    if (marketRequestController !== controller) return;
    renderMarket([
      {
        name: "Dólar comercial",
        value: formatCurrency(usdBid),
        change: usdChange
      },
      {
        name: "Euro",
        value: formatCurrency(eurBid),
        change: eurChange
      },
      {
        name: "Bitcoin",
        value: formatCurrency(btcBid, 0),
        change: btcChange
      }
    ]);
  } catch (error) {
    if (marketRequestController === controller
      && (timedOut || error.name !== "AbortError")) {
      marketStatus.textContent = "Indisponível";
      marketGrid.replaceChildren(
        createElement("div", "market-loading", "Não foi possível carregar as cotações agora.")
      );
    }
  } finally {
    clearTimeout(timeoutId);
  }
}

searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const query = normalizeSearch(searchInput.value);
  searchInput.value = query;
  searchInput.setCustomValidity("");
  if (!searchForm.reportValidity()) return;
  fetchNews(query);
});

searchInput.addEventListener("input", () => {
  searchInput.setCustomValidity("");
});

refreshButton.addEventListener("click", () => fetchNews(searchInput.value));

document.querySelectorAll(".tv-channel").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".tv-channel").forEach((channel) => {
      const selected = channel === button;
      channel.classList.toggle("active", selected);
      channel.setAttribute("aria-selected", String(selected));
    });

    const name = button.dataset.tvName;
    const url = button.dataset.tvUrl;
    publicTvPlayer.src = url;
    publicTvPlayer.title = `${name} ao vivo`;
    publicTvOpen.href = url;
    publicTvFallback.href = url;
    publicTvFallback.textContent = `abrir ${name} diretamente`;
  });
});

document.querySelector("#year").textContent = new Date().getFullYear();
fetchNews();
fetchMarket();
fetchMarketHistory();
fetchEconomyIndicators();
fetchEconomyNews();

setInterval(fetchMarket, MARKET_REFRESH_MS);
setInterval(() => fetchNews(searchInput.value), 300_000);
setInterval(fetchEconomyIndicators, 300_000);
setInterval(fetchEconomyNews, 300_000);
