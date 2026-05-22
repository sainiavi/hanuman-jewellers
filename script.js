// Remove black background from logo PNGs via canvas pixel processing
function removeBlackBackground(img, threshold = 48) {
  const run = () => {
    const c = document.createElement("canvas");
    c.width  = img.naturalWidth  || 200;
    c.height = img.naturalHeight || 200;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, c.width, c.height);
    try {
      const frame = ctx.getImageData(0, 0, c.width, c.height);
      const d = frame.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i] < threshold && d[i + 1] < threshold && d[i + 2] < threshold) {
          d[i + 3] = 0; // fully transparent
        }
      }
      ctx.putImageData(frame, 0, 0);
      img.src = c.toDataURL("image/png");
    } catch (_) { /* CORS/local fallback — show original */ }
  };
  img.complete && img.naturalWidth ? run() : img.addEventListener("load", run, { once: true });
}

document.querySelectorAll(".brand-logo, .footer-logo").forEach((img) =>
  removeBlackBackground(img)
);

const TROY_OUNCE_GRAMS = 31.1034768;
const CACHE_KEY = "hanuman-jewellers-rates-v2";
const refreshButton = document.querySelector("#refresh-rates");
const statusEl = document.querySelector("#rate-status");
const header = document.querySelector(".site-header");

const elements = {
  gold24: document.querySelector("#gold-24"),
  gold22: document.querySelector("#gold-22"),
  silverKg: document.querySelector("#silver-kg"),
};

document.querySelector("#year").textContent = new Date().getFullYear();

// Header shadow on scroll
window.addEventListener("scroll", () => {
  header.classList.toggle("scrolled", window.scrollY > 20);
}, { passive: true });

// Mobile nav toggle
const navToggle = document.querySelector(".nav-toggle");
const navEl = document.querySelector("nav");

navToggle?.addEventListener("click", () => {
  const isOpen = header.classList.toggle("nav-open");
  navToggle.setAttribute("aria-expanded", String(isOpen));
});

// Close nav when a link is tapped
navEl?.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => {
    header.classList.remove("nav-open");
    navToggle?.setAttribute("aria-expanded", "false");
  });
});

// Scroll-reveal
const revealObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("visible");
        revealObserver.unobserve(entry.target);
      }
    });
  },
  { threshold: 0.1, rootMargin: "0px 0px -40px 0px" }
);
document.querySelectorAll(".reveal").forEach((el) => revealObserver.observe(el));

const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

function readCachedRates() {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (!cached || !cached.timestamp) return null;
    return cached;
  } catch {
    return null;
  }
}

function writeCachedRates(rates) {
  localStorage.setItem(CACHE_KEY, JSON.stringify(rates));
}

function renderRates(rates) {
  elements.gold24.textContent = money.format(rates.gold24PerGram);
  elements.gold22.textContent = money.format(rates.gold22PerGram);
  elements.silverKg.textContent = money.format(rates.silverPerKg);

  const updated = new Date(rates.timestamp);
  statusEl.textContent = `Updated ${updated.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  })} from ${rates.source}.`;
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error("market data request failed");
  }

  return response.json();
}

async function fetchMetalPrice(symbol) {
  // Primary: gold-api.com
  try {
    const data = await fetchJson(`https://api.gold-api.com/price/${symbol}`);
    const price = Number(data.price);
    if (Number.isFinite(price) && price > 0) return price;
  } catch (_) {}

  // Fallback: metals.live
  const name = symbol === "XAU" ? "gold" : "silver";
  const data = await fetchJson(`https://api.metals.live/v1/spot/${name}`);
  const price = Number(data[0]?.[name]);
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error(`No usable price for ${symbol}`);
  }
  return price;
}

async function fetchUsdInr() {
  // fawazahmed0 currency API (jsDelivr CDN) — supports INR, no key needed
  const data = await fetchJson(
    "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json"
  );
  const rate = Number(data.usd?.inr);

  if (!Number.isFinite(rate) || rate < 50) {
    throw new Error("No usable USD/INR rate");
  }
  return rate;
}

async function loadRates() {
  refreshButton.disabled = true;
  statusEl.textContent = "Refreshing live market rates...";

  try {
    const [goldUsdOz, silverUsdOz, usdInr] = await Promise.all([
      fetchMetalPrice("XAU"),
      fetchMetalPrice("XAG"),
      fetchUsdInr(),
    ]);

    const gold24PerGram = (goldUsdOz * usdInr) / TROY_OUNCE_GRAMS;
    const silverPerGram = (silverUsdOz * usdInr) / TROY_OUNCE_GRAMS;
    const rates = {
      gold24PerGram,
      gold22PerGram: gold24PerGram * (22 / 24),
      silverPerKg: silverPerGram * 1000,
      source: "Gold API + live USD/INR rate",
      timestamp: Date.now(),
    };

    writeCachedRates(rates);
    renderRates(rates);
  } catch (error) {
    const cached = readCachedRates();
    if (cached) {
      renderRates(cached);
      statusEl.textContent = `Showing last saved rates. Live refresh failed: ${error.message}.`;
    } else {
      statusEl.textContent =
        "Live prices could not be loaded. Please refresh or connect a dedicated metals price API.";
    }
  } finally {
    refreshButton.disabled = false;
  }
}

refreshButton.addEventListener("click", loadRates);
loadRates();
