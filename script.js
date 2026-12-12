const newsGrid = document.querySelector("#news-grid");
const newsStatus = document.querySelector("#news-status");
const newsTitle = document.querySelector("#news-title");
const searchForm = document.querySelector("#search-form");
const searchInput = document.querySelector("#search-input");
const refreshButton = document.querySelector("#refresh-news");
const marketGrid = document.querySelector("#market-grid");
const marketStatus = document.querySelector("#market-status");

const fallbackImage = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='800' height='450' viewBox='0 0 800 450'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' x2='1'%3E%3Cstop stop-color='%23071a2f'/%3E%3Cstop offset='1' stop-color='%231685ff'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='800' height='450' fill='url(%23g)'/%3E%3Ccircle cx='400' cy='205' r='58' fill='%2317c7d5' opacity='.8'/%3E%3Cpath d='M350 205h100M400 155v100' stroke='white' stroke-width='16' stroke-linecap='round'/%3E%3Ctext x='400' y='315' text-anchor='middle' fill='white' font-family='Arial' font-size='28' font-weight='700'%3ENOTÍCIA DO DIA%3C/text%3E%3C/svg%3E";

function escapeHtml(value) {
  const element = document.createElement("div");
  element.textContent = value ?? "";
  return element.innerHTML;
}

function showNewsSkeleton() {
  newsGrid.innerHTML = Array.from({ length: 6 }, () => '<div class="skeleton"></div>').join("");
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

async function fetchNews(query = "") {
  showNewsSkeleton();
  newsStatus.classList.remove("visible");
  refreshButton.classList.add("loading");
  refreshButton.disabled = true;

  const searchTerm = query.trim() || "Brasil economia política tecnologia";
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(searchTerm)}&hl=pt-BR&gl=BR&ceid=BR:pt-419`;
  const apiUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}&count=12`;

  try {
    const response = await fetch(apiUrl);
    if (!response.ok) throw new Error("Não foi possível consultar as notícias.");

    const data = await response.json();
    if (data.status !== "ok" || !Array.isArray(data.items)) {
      throw new Error(data.message || "Nenhuma notícia foi encontrada.");
    }

    const items = data.items.filter((item) => item.title && item.link);
    newsTitle.textContent = query ? `Resultados para "${query}"` : "Notícias em destaque";

    if (!items.length) {
      newsGrid.innerHTML = '<div class="empty-state">Nenhuma notícia encontrada. Tente outro termo.</div>';
      return;
    }

    newsGrid.innerHTML = items.slice(0, 9).map((item) => {
      const source = item.author || item.feed?.title || "Google Notícias";
      const description = item.description
        ? item.description.replace(/<[^>]*>/g, "").trim()
        : "Leia a notícia completa na fonte.";

      return `
        <article class="news-card">
          <img class="news-image" src="${escapeHtml(item.thumbnail || fallbackImage)}"
               alt="" loading="lazy" referrerpolicy="no-referrer"
               onerror="this.onerror=null;this.src='${fallbackImage}'">
          <div class="news-body">
            <div class="news-meta">
              <span class="news-source">${escapeHtml(source)}</span>
              <time datetime="${escapeHtml(item.pubDate)}">${formatNewsDate(item.pubDate)}</time>
            </div>
            <h3><a href="${escapeHtml(item.link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)}</a></h3>
            <p>${escapeHtml(description)}</p>
          </div>
        </article>
      `;
    }).join("");
  } catch (error) {
    newsGrid.innerHTML = "";
    newsStatus.textContent = `${error.message} Verifique sua conexão e tente novamente.`;
    newsStatus.classList.add("visible");
  } finally {
    refreshButton.classList.remove("loading");
    refreshButton.disabled = false;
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

function renderMarket(items) {
  marketGrid.innerHTML = items.map((item) => {
    const isDown = item.change < 0;
    const sign = item.change > 0 ? "+" : "";
    return `
      <div class="market-item">
        <span class="market-name">${escapeHtml(item.name)}</span>
        <strong class="market-value">${escapeHtml(item.value)}</strong>
        <span class="market-change ${isDown ? "down" : ""}">
          ${sign}${item.change.toFixed(2)}% hoje
        </span>
      </div>
    `;
  }).join("");

  marketStatus.textContent = `Atualizado às ${new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).format(new Date())}`;
}

async function fetchMarket() {
  try {
    const [currencyResponse, bitcoinResponse] = await Promise.all([
      fetch("https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL,BTC-BRL"),
      fetch("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=brl&include_24hr_change=true")
    ]);

    if (!currencyResponse.ok || !bitcoinResponse.ok) {
      throw new Error("Falha ao consultar o mercado.");
    }

    const currencies = await currencyResponse.json();
    const bitcoin = await bitcoinResponse.json();

    renderMarket([
      {
        name: "Dólar comercial",
        value: formatCurrency(Number(currencies.USDBRL.bid)),
        change: Number(currencies.USDBRL.pctChange)
      },
      {
        name: "Euro",
        value: formatCurrency(Number(currencies.EURBRL.bid)),
        change: Number(currencies.EURBRL.pctChange)
      },
      {
        name: "Bitcoin",
        value: formatCurrency(Number(bitcoin.bitcoin.brl), 0),
        change: Number(bitcoin.bitcoin.brl_24h_change)
      },
      {
        name: "Bitcoin / BRL",
        value: formatCurrency(Number(currencies.BTCBRL.bid), 0),
        change: Number(currencies.BTCBRL.pctChange)
      }
    ]);
  } catch (error) {
    marketStatus.textContent = "Indisponível";
    marketGrid.innerHTML = '<div class="market-loading">Não foi possível carregar as cotações agora.</div>';
  }
}

searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  fetchNews(searchInput.value);
});

refreshButton.addEventListener("click", () => fetchNews(searchInput.value));

document.querySelector("#year").textContent = new Date().getFullYear();
fetchNews();
fetchMarket();

setInterval(fetchMarket, 60_000);
setInterval(() => fetchNews(searchInput.value), 300_000);
