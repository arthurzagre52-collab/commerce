const STORAGE_KEY = 'commerce-ai-state';
const DB_NAME = 'commerce-ai-db';
const DB_VERSION = 1;
const STORE_NAME = 'state';

function makeId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

function pad(value) {
  return String(value).padStart(2, '0');
}

function getDayKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function formatDayLabel(dayKey) {
  const date = new Date(`${dayKey}T12:00:00`);
  return date.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

const state = {
  products: [],
  sales: [],
  selectedDate: getDayKey(),
  showHistory: false,
};

const els = {
  revenue: document.getElementById('revenue'),
  profit: document.getElementById('profit'),
  productsCount: document.getElementById('products-count'),
  lowStock: document.getElementById('low-stock'),
  products: document.getElementById('products'),
  sales: document.getElementById('sales'),
  dailyHistory: document.getElementById('dailyHistory'),
  toggleDailyHistory: document.getElementById('toggleDailyHistory'),
  selectedDayLabel: document.getElementById('selectedDayLabel'),
  messages: document.getElementById('messages'),
  name: document.getElementById('name'),
  buyPrice: document.getElementById('buyPrice'),
  sellPrice: document.getElementById('sellPrice'),
  quantity: document.getElementById('quantity'),
  addProduct: document.getElementById('addProduct'),
  saleProduct: document.getElementById('saleProduct'),
  saleQuantity: document.getElementById('saleQuantity'),
  sellBtn: document.getElementById('sellBtn'),
  question: document.getElementById('question'),
  sendBtn: document.getElementById('sendBtn'),
  openAddProduct: document.getElementById('openAddProduct'),
  exportBtn: document.getElementById('exportBtn'),
  importBtn: document.getElementById('importBtn'),
  importFile: document.getElementById('importFile'),
};

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB not supported'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readFromIndexedDB() {
  return openDatabase().then((db) => new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readonly');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.get('app-state');

    request.onsuccess = () => resolve(request.result?.value || {});
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => db.close();
  }));
}

function writeToIndexedDB(data) {
  return openDatabase().then((db) => new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.put({ id: 'app-state', value: data });

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => db.close();
  }));
}

async function loadState() {
  try {
    const saved = await readFromIndexedDB();
    state.products = Array.isArray(saved.products) ? saved.products : [];
    state.sales = Array.isArray(saved.sales) ? saved.sales : [];
    state.selectedDate = saved.selectedDate || getDayKey();
    state.showHistory = Boolean(saved.showHistory);
  } catch (error) {
    try {
      const fallback = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      state.products = Array.isArray(fallback.products) ? fallback.products : [];
      state.sales = Array.isArray(fallback.sales) ? fallback.sales : [];
      state.selectedDate = fallback.selectedDate || getDayKey();
      state.showHistory = Boolean(fallback.showHistory);
    } catch (fallbackError) {
      state.products = [];
      state.sales = [];
      state.selectedDate = getDayKey();
      state.showHistory = false;
    }
  }
}

async function saveState() {
  const data = {
    products: state.products,
    sales: state.sales,
    selectedDate: state.selectedDate,
    showHistory: state.showHistory,
  };

  try {
    await writeToIndexedDB(data);
  } catch (error) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }
}

function formatCurrency(value) {
  return `${new Intl.NumberFormat('fr-FR').format(value || 0)} FCFA`;
}

function getSalesForDay(dayKey = state.selectedDate) {
  return state.sales.filter((sale) => sale.dayKey === dayKey);
}

function calculateStats(dayKey = state.selectedDate) {
  const sales = getSalesForDay(dayKey);
  const revenue = sales.reduce((sum, sale) => sum + (sale.total || 0), 0);
  const profit = sales.reduce((sum, sale) => {
    const product = state.products.find((p) => p.id === sale.productId);
    return sum + (product ? (sale.price - product.buyPrice) * sale.quantity : 0);
  }, 0);
  const lowStock = state.products.filter((product) => product.quantity <= 3).length;

  return { revenue, profit, lowStock };
}

function getDailySummaries() {
  const summaries = new Map();

  state.sales.forEach((sale) => {
    const dayKey = sale.dayKey || getDayKey(new Date(sale.date));
    if (!summaries.has(dayKey)) {
      summaries.set(dayKey, {
        dayKey,
        revenue: 0,
        profit: 0,
        salesCount: 0,
      });
    }

    const summary = summaries.get(dayKey);
    summary.revenue += sale.total || 0;
    summary.profit += (sale.price - (state.products.find((p) => p.id === sale.productId)?.buyPrice || 0)) * sale.quantity;
    summary.salesCount += sale.quantity || 0;
  });

  return Array.from(summaries.values()).sort((a, b) => b.dayKey.localeCompare(a.dayKey));
}

function renderProducts() {
  els.products.innerHTML = '';

  if (state.products.length === 0) {
    els.products.innerHTML = '<div class="empty-state">Aucun produit enregistré.</div>';
    return;
  }

  state.products.forEach((product) => {
    const div = document.createElement('div');
    div.className = 'product-item';
    div.innerHTML = `
      <div>
        <strong>${product.name}</strong><br>
        <span>Prix d'achat: ${formatCurrency(product.buyPrice)} · Prix de vente: ${formatCurrency(product.sellPrice)} · Stock: ${product.quantity}</span>
      </div>
      <div class="product-actions">
        <button data-action="decrease" data-id="${product.id}">−</button>
        <button data-action="increase" data-id="${product.id}">+</button>
        <button data-action="delete" data-id="${product.id}">🗑</button>
      </div>
    `;
    els.products.appendChild(div);
  });
}

function renderSales() {
  els.sales.innerHTML = '';
  const daySales = getSalesForDay();

  if (daySales.length === 0) {
    els.sales.innerHTML = '<div class="empty-state">Aucune vente enregistrée pour cette journée.</div>';
    return;
  }

  daySales.slice().reverse().forEach((sale) => {
    const product = state.products.find((p) => p.id === sale.productId);
    const productName = product ? product.name : 'Produit supprimé';
    const div = document.createElement('div');
    div.className = 'sale-item';
    div.innerHTML = `
      <strong>${productName}</strong>
      <div>${sale.quantity} unité(s) · ${formatCurrency(sale.total)} · ${new Date(sale.date).toLocaleString('fr-FR')}</div>
    `;
    els.sales.appendChild(div);
  });
}

function renderSelect() {
  els.saleProduct.innerHTML = '';

  if (state.products.length === 0) {
    els.saleProduct.innerHTML = '<option>Aucun produit disponible</option>';
    return;
  }

  state.products.forEach((product) => {
    const option = document.createElement('option');
    option.value = product.id;
    option.textContent = `${product.name} (${product.quantity} en stock)`;
    els.saleProduct.appendChild(option);
  });
}

function renderDailyHistory() {
  if (!els.dailyHistory) return;

  els.dailyHistory.innerHTML = '';
  els.dailyHistory.style.display = state.showHistory ? 'flex' : 'none';

  if (!state.showHistory) {
    return;
  }

  const summaries = getDailySummaries();

  if (summaries.length === 0) {
    els.dailyHistory.innerHTML = '<div class="empty-state">Aucune journée enregistrée.</div>';
    return;
  }

  summaries.forEach((summary) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'day-summary-item';
    if (summary.dayKey === state.selectedDate) {
      button.classList.add('active');
    }
    button.dataset.day = summary.dayKey;
    button.innerHTML = `
      <span>${formatDayLabel(summary.dayKey)}</span>
      <strong>${formatCurrency(summary.revenue)} · ${formatCurrency(summary.profit)}</strong>
    `;
    els.dailyHistory.appendChild(button);
  });
}

function updateSelectedDayLabel() {
  if (!els.selectedDayLabel) return;
  if (state.selectedDate === getDayKey()) {
    els.selectedDayLabel.textContent = 'Aujourd\'hui';
  } else {
    els.selectedDayLabel.textContent = formatDayLabel(state.selectedDate);
  }
}

function updateDashboard() {
  const stats = calculateStats();
  els.revenue.textContent = formatCurrency(stats.revenue);
  els.profit.textContent = formatCurrency(stats.profit);
  els.productsCount.textContent = String(state.products.length);
  els.lowStock.textContent = String(stats.lowStock);

  updateSelectedDayLabel();
  renderProducts();
  renderSales();
  renderSelect();
  renderDailyHistory();
}

function addProduct() {
  const name = els.name.value.trim();
  const buyPrice = Number(els.buyPrice.value);
  const sellPrice = Number(els.sellPrice.value);
  const quantity = Number(els.quantity.value);

  if (!name || !Number.isFinite(buyPrice) || !Number.isFinite(sellPrice) || !Number.isFinite(quantity)) {
    alert('Veuillez remplir tous les champs correctement.');
    return;
  }

  if (buyPrice < 0 || sellPrice < 0 || quantity < 0) {
    alert('Les prix et le stock ne peuvent pas être négatifs.');
    return;
  }

  if (sellPrice < buyPrice) {
    alert('Le prix de vente ne peut pas être inférieur au prix d\'achat.');
    return;
  }

  state.products.push({
    id: makeId(),
    name,
    buyPrice,
    sellPrice,
    quantity,
  });

  saveState();
  updateDashboard();
  els.name.value = '';
  els.buyPrice.value = '';
  els.sellPrice.value = '';
  els.quantity.value = '';
}

function sellProduct() {
  const productId = els.saleProduct.value;
  const quantity = Number(els.saleQuantity.value);
  const product = state.products.find((p) => p.id === productId);

  if (!product) {
    alert('Veuillez choisir un produit valide.');
    return;
  }

  if (!Number.isFinite(quantity) || quantity <= 0) {
    alert('La quantité doit être supérieure à 0.');
    return;
  }

  if (quantity > product.quantity) {
    alert('La quantité demandée dépasse le stock disponible.');
    return;
  }

  product.quantity -= quantity;
  state.sales.push({
    id: makeId(),
    productId,
    quantity,
    price: product.sellPrice,
    total: product.sellPrice * quantity,
    date: new Date().toISOString(),
    dayKey: getDayKey(),
  });

  saveState();
  updateDashboard();
  els.saleQuantity.value = '';
}

function generateAnswer(question) {
  const normalized = question.toLowerCase();
  const stats = calculateStats();

  if (normalized.includes('revenu') || normalized.includes('chiffre')) {
    return `Votre chiffre d'affaires est de ${formatCurrency(stats.revenue)}.`;
  }

  if (normalized.includes('bénéfice') || normalized.includes('profit')) {
    return `Votre bénéfice actuel est de ${formatCurrency(stats.profit)}.`;
  }

  if (normalized.includes('rupture') || normalized.includes('stock faible') || normalized.includes('stock')) {
    const low = state.products.filter((p) => p.quantity <= 3);
    if (low.length === 0) {
      return 'Aucun produit n\'est actuellement en stock faible.';
    }
    return `Produits en stock faible : ${low.map((p) => p.name).join(', ')}.`;
  }

  if (normalized.includes('vendu') || normalized.includes('vente')) {
    const totalUnits = getSalesForDay().reduce((sum, sale) => sum + sale.quantity, 0);
    return `Vous avez vendu ${totalUnits} unité(s) aujourd'hui.`;
  }

  return 'Je peux vous aider à voir vos ventes, votre bénéfice, ou les produits en rupture de stock.';
}

function sendQuestion() {
  const text = els.question.value.trim();
  if (!text) return;

  const userMessage = document.createElement('div');
  userMessage.className = 'user-message';
  userMessage.textContent = text;
  els.messages.appendChild(userMessage);

  const answer = generateAnswer(text);
  const aiMessage = document.createElement('div');
  aiMessage.className = 'ai-message';
  aiMessage.textContent = answer;
  els.messages.appendChild(aiMessage);

  els.question.value = '';
  els.messages.scrollTop = els.messages.scrollHeight;
}

function handleProductActions(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;

  const { action, id } = button.dataset;
  const product = state.products.find((p) => p.id === id);
  if (!product) return;

  if (action === 'increase') {
    product.quantity += 1;
  } else if (action === 'decrease') {
    if (product.quantity > 0) product.quantity -= 1;
  } else if (action === 'delete') {
    state.products = state.products.filter((p) => p.id !== id);
    state.sales = state.sales.filter((sale) => sale.productId !== id);
  }

  saveState();
  updateDashboard();
}

function toggleHistoryView() {
  state.showHistory = !state.showHistory;
  if (!state.showHistory) {
    state.selectedDate = getDayKey();
  }
  saveState();
  updateDashboard();
}

function selectDay(dayKey) {
  state.selectedDate = dayKey;
  state.showHistory = false;
  saveState();
  updateDashboard();
}

function registerOfflineSupport() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./service-worker.js').catch(() => {
        // Ignore registration failures; the app still works locally.
      });
    });
  }
}

async function requestStoragePersistence() {
  if (navigator.storage && navigator.storage.persist) {
    await navigator.storage.persist();
  }
}

function downloadJson(data, fileName) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

function exportData() {
  downloadJson({
    products: state.products,
    sales: state.sales,
    selectedDate: state.selectedDate,
    showHistory: state.showHistory,
    exportedAt: new Date().toISOString(),
  }, `commerceai-backup-${getDayKey()}.json`);
}

function importDataFromFile(file) {
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Format invalide');
      }
      state.products = Array.isArray(parsed.products) ? parsed.products : [];
      state.sales = Array.isArray(parsed.sales) ? parsed.sales : [];
      state.selectedDate = parsed.selectedDate || getDayKey();
      state.showHistory = Boolean(parsed.showHistory);
      await saveState();
      updateDashboard();
      alert('Données importées avec succès.');
    } catch (error) {
      alert('Le fichier ne contient pas un format valide.');
    }
  };
  reader.readAsText(file);
}

async function init() {
  await loadState();
  await requestStoragePersistence();
  updateDashboard();
  registerOfflineSupport();

  if (els.addProduct) {
    els.addProduct.addEventListener('click', addProduct);
  }
  if (els.sellBtn) {
    els.sellBtn.addEventListener('click', sellProduct);
  }
  if (els.sendBtn) {
    els.sendBtn.addEventListener('click', sendQuestion);
  }
  if (els.question) {
    els.question.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') sendQuestion();
    });
  }
  if (els.openAddProduct) {
    els.openAddProduct.addEventListener('click', () => {
      if (els.name) {
        els.name.focus();
      }
    });
  }
  if (els.exportBtn) {
    els.exportBtn.addEventListener('click', exportData);
  }
  if (els.importBtn && els.importFile) {
    els.importBtn.addEventListener('click', () => els.importFile.click());
    els.importFile.addEventListener('change', (event) => {
      const file = event.target.files?.[0];
      if (file) {
        importDataFromFile(file);
        event.target.value = '';
      }
    });
  }
  if (els.products) {
    els.products.addEventListener('click', handleProductActions);
  }
  if (els.toggleDailyHistory) {
    els.toggleDailyHistory.addEventListener('click', toggleHistoryView);
  }
  if (els.dailyHistory) {
    els.dailyHistory.addEventListener('click', (event) => {
      const button = event.target.closest('[data-day]');
      if (button) {
        selectDay(button.dataset.day);
      }
    });
  }
  setInterval(() => {
    const currentDay = getDayKey();
    if (currentDay !== state.selectedDate) {
      state.selectedDate = currentDay;
      state.showHistory = false;
      saveState();
      updateDashboard();
    }
  }, 10000);
}

init();
