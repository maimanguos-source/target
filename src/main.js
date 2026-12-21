import './style.css';
import {
  createIcons,
  ShieldCheck,
  Sparkles,
  Droplets,
  CreditCard,
  RefreshCw,
  CheckCircle2,
  ArrowRight,
  Zap,
  ShoppingBag,
  Lock,
  Truck,
  Star,
  HelpCircle,
  LayoutGrid,
  List,
  Images,
  Plus,
  UserRound,
  X,
  Search,
  Heart,
  LogOut,
  Package,
  Flame,
  Eye
} from 'lucide';
import { getAllProducts, getFeaturedProducts, getProductById } from './products.js';
import { initCheckoutModal } from './modal.js';

function initIcons() {
  createIcons({
    icons: {
      ShieldCheck,
      Sparkles,
      Droplets,
      CreditCard,
      RefreshCw,
      CheckCircle2,
      ArrowRight,
      Zap,
      ShoppingBag,
      Lock,
      Truck,
      Star,
      HelpCircle,
      LayoutGrid,
      List,
      Images,
      Plus,
      UserRound,
      X,
      Search,
      Heart,
      LogOut,
      Package,
      Flame,
      Eye
    }
  });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

const PRODUCTS_PER_BATCH = 16;
let filteredProducts = [];
let renderedProductCount = 0;
let catalogView = 'grid';
let favoriteIds = new Set();
let onlyFavorites = false;
let quickFilter = 'all';
let catalogObserver;
let productDetailDialog;

function updateFavoritesBadge() {
  const badge = document.getElementById('favorites-count');
  const btn = document.getElementById('favorites-filter-btn');
  if (badge) {
    badge.textContent = String(favoriteIds.size);
    badge.classList.toggle('is-empty', favoriteIds.size === 0);
  }
  if (btn) {
    btn.classList.toggle('is-active', onlyFavorites);
    btn.setAttribute('aria-pressed', String(onlyFavorites));
  }
}

function renderFeaturedShelf() {
  const shelf = document.getElementById('featured-shelf');
  if (!shelf) return;
  const featured = getFeaturedProducts().slice(0, 6);

  shelf.innerHTML = featured
    .map((product) => {
      const isFav = favoriteIds.has(product.id);
      return `
        <article class="featured-mini-card group">
          <button type="button" data-product-open="${escapeHtml(product.id)}" class="featured-mini-thumb" aria-label="Ver ${escapeHtml(product.name)}">
            <img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}" loading="lazy" />
            <span class="featured-rating-pill"><i data-lucide="star" class="h-3 w-3 fill-amber-400 text-amber-400"></i> ${product.rating.toFixed(1)}</span>
          </button>
          <div class="p-3 flex flex-col flex-1">
            <span class="text-[10px] font-bold uppercase tracking-wide text-brand-600 truncate">${escapeHtml(product.category.replace(/^Pegatinas\s+/i, '').replace(/\s+para Tarjetas(?: de Crédito)?$/i, ''))}</span>
            <button type="button" data-product-open="${escapeHtml(product.id)}" class="mt-0.5 text-left text-xs font-extrabold text-slate-900 line-clamp-1 hover:text-brand-600">${escapeHtml(product.name)}</button>
            <div class="mt-2 flex items-center justify-between gap-2">
              <strong class="text-sm font-black text-slate-950">${product.priceFormatted}</strong>
              <div class="flex items-center gap-1">
                <button type="button" data-toggle-fav="${escapeHtml(product.id)}" class="fav-mini-btn ${isFav ? 'is-favorited' : ''}" aria-label="Guardar en favoritos">
                  <i data-lucide="heart" class="h-3.5 w-3.5"></i>
                </button>
                <button type="button" data-add-to-cart="${escapeHtml(product.id)}" class="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-2.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-brand-700">
                  <i data-lucide="plus" class="h-3.5 w-3.5"></i> Añadir
                </button>
              </div>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  bindProductCardActions(shelf);
  initIcons();
}

function openProductDetail(productId) {
  const product = getProductById(productId);
  if (!productDetailDialog || !product) return;

  productDetailDialog.querySelector('#product-detail-image').src = product.image;
  productDetailDialog.querySelector('#product-detail-image').alt = product.name;
  productDetailDialog.querySelector('#product-detail-category').textContent = product.category;
  productDetailDialog.querySelector('#product-detail-name').textContent = product.name;
  productDetailDialog.querySelector('#product-detail-price').textContent = product.priceFormatted;
  productDetailDialog.querySelector('#product-detail-description').textContent = product.description;
  productDetailDialog.querySelector('#product-detail-rating').textContent =
    `${product.rating.toFixed(1)} · ${product.reviewCount} valoraciones`;
  productDetailDialog.querySelector('#product-detail-tags').innerHTML = product.tags
    .map((tag) => `<span>#${escapeHtml(tag)}</span>`)
    .join('');
  productDetailDialog.querySelector('#product-detail-add').dataset.addToCart = product.id;

  const favBtn = productDetailDialog.querySelector('#product-detail-fav');
  if (favBtn) {
    favBtn.dataset.toggleFav = product.id;
    favBtn.classList.toggle('is-favorited', favoriteIds.has(product.id));
  }

  if (!productDetailDialog.open) productDetailDialog.showModal();
  initIcons();
}

function bindProductCardActions(root) {
  root.querySelectorAll('[data-add-to-cart]').forEach((button) => {
    button.addEventListener('click', () => {
      if (window.addToCart) window.addToCart(button.dataset.addToCart);
    });
  });

  root.querySelectorAll('[data-product-open]').forEach((button) => {
    button.addEventListener('click', () => openProductDetail(button.dataset.productOpen));
  });

  root.querySelectorAll('[data-toggle-fav]').forEach((button) => {
    button.addEventListener('click', async () => {
      if (window.toggleFavorite) {
        await window.toggleFavorite(button.dataset.toggleFav);
      }
    });
  });
}

function renderProductGrid() {
  const grid = document.getElementById('products-grid');
  const loadMore = document.getElementById('catalog-load-more');
  const scrollStatus = document.getElementById('catalog-scroll-status');
  if (!grid || !loadMore) return;

  grid.className = `catalog-grid catalog-${catalogView === 'grid' ? 'grid-view' : catalogView}`;
  const visibleProducts = filteredProducts.slice(0, renderedProductCount);

  grid.innerHTML = visibleProducts.length
    ? visibleProducts
        .map((product) => {
          const isFav = favoriteIds.has(product.id);
          const isTop = product.rating >= 4.8;
          return `
      <article data-product-card class="product-card group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-brand-300 hover:shadow-card-hover">
        <div class="product-card-image relative aspect-square overflow-hidden bg-gradient-to-br from-slate-50 to-blue-50/70">
          <button type="button" data-product-open="${escapeHtml(product.id)}" class="product-image-trigger" aria-label="Ver ${escapeHtml(product.name)}">
            <img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}" loading="lazy" />
          </button>
          <div class="absolute left-2.5 top-2.5 flex flex-wrap items-center gap-1.5 max-w-[calc(100%-3.5rem)]">
            <span class="product-category truncate rounded-full border border-white/80 bg-white/95 px-2.5 py-1 text-[10px] font-bold text-slate-700 shadow-sm">
              ${escapeHtml(product.category.replace(/^Pegatinas\s+/i, '').replace(/\s+para Tarjetas(?: de Crédito)?$/i, ''))}
            </span>
            ${isTop ? '<span class="rounded-full bg-amber-100 border border-amber-200 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">Top ★</span>' : ''}
          </div>
          <button type="button" data-toggle-fav="${escapeHtml(product.id)}" class="product-fav-btn ${isFav ? 'is-favorited' : ''}" aria-label="Guardar ${escapeHtml(product.name)} en favoritos" aria-pressed="${isFav}">
            <i data-lucide="heart" class="h-4 w-4"></i>
          </button>
          <button type="button" data-add-to-cart="${escapeHtml(product.id)}" class="product-photo-add" aria-label="Añadir ${escapeHtml(product.name)} a la cesta">
            <i data-lucide="plus" class="h-4 w-4"></i>
          </button>
        </div>
        <div class="product-card-details flex flex-1 flex-col p-3.5 sm:p-4">
          <div class="mb-1.5 flex items-start justify-between gap-2">
            <h3 class="min-w-0 text-sm font-extrabold leading-snug text-slate-900">
              <button type="button" data-product-open="${escapeHtml(product.id)}" class="product-name-button text-left line-clamp-2">${escapeHtml(product.name)}</button>
            </h3>
            <span class="product-price shrink-0 text-base font-black text-slate-950">${product.priceFormatted}</span>
          </div>
          <div class="product-rating mt-1 flex items-center gap-1.5 text-xs text-slate-600">
            <i data-lucide="star" class="h-3.5 w-3.5 fill-amber-400 text-amber-400"></i>
            <span class="font-bold text-slate-800">${product.rating.toFixed(1)}</span>
            <span class="text-slate-400">(${product.reviewCount})</span>
            <span class="ml-auto rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">Envío gratis</span>
          </div>
          <p class="product-description mt-2 line-clamp-2 text-xs leading-relaxed text-slate-500">${escapeHtml(product.description)}</p>
          <div class="product-tags mt-2.5 flex flex-wrap gap-1">
            ${product.tags.slice(0, 3).map((tag) => `<span class="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">#${escapeHtml(tag)}</span>`).join('')}
          </div>
          <div class="product-buy-row mt-auto flex items-center gap-2 border-t border-slate-100 pt-3">
            <button type="button" data-product-open="${escapeHtml(product.id)}" class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-brand-300 hover:text-brand-700" aria-label="Vista rápida">
              <i data-lucide="eye" class="h-4 w-4"></i>
            </button>
            <button type="button" data-add-to-cart="${escapeHtml(product.id)}" class="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-600 px-3 py-2 text-xs font-extrabold text-white transition-colors hover:bg-brand-700">
              <i data-lucide="shopping-bag" class="h-3.5 w-3.5"></i><span>Añadir a la cesta</span>
            </button>
          </div>
        </div>
      </article>
    `;
        })
        .join('')
    : `<div class="catalog-empty rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
         <p class="text-sm font-bold text-slate-800">${onlyFavorites ? 'Todavía no tienes diseños en favoritos.' : 'No encontramos diseños con esos filtros.'}</p>
         <p class="mt-1 text-xs text-slate-500">${onlyFavorites ? 'Pulsa el corazón en cualquier pegatina para guardarla aquí.' : 'Prueba a limpiar la búsqueda o cambiar de colección.'}</p>
       </div>`;

  bindProductCardActions(grid);

  loadMore.hidden = renderedProductCount >= filteredProducts.length;
  loadMore.textContent = `Cargar más diseños (${Math.min(PRODUCTS_PER_BATCH, filteredProducts.length - renderedProductCount)})`;

  if (scrollStatus) {
    scrollStatus.textContent = filteredProducts.length
      ? `Mostrando ${visibleProducts.length} de ${filteredProducts.length} diseños`
      : '';
  }

  const resultCount = document.getElementById('catalog-result-count');
  if (resultCount) {
    resultCount.textContent = `${filteredProducts.length} ${filteredProducts.length === 1 ? 'resultado' : 'resultados'}`;
  }

  loadMore.onclick = () => {
    catalogObserver?.disconnect();
    renderedProductCount = Math.min(renderedProductCount + PRODUCTS_PER_BATCH, filteredProducts.length);
    renderProductGrid();
  };

  catalogObserver?.disconnect();
  if (!loadMore.hidden && 'IntersectionObserver' in window) {
    catalogObserver = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        catalogObserver.disconnect();
        renderedProductCount = Math.min(renderedProductCount + PRODUCTS_PER_BATCH, filteredProducts.length);
        renderProductGrid();
      },
      { rootMargin: '320px 0px' }
    );
    catalogObserver.observe(loadMore);
  }

  initIcons();
}

function initProductCatalog() {
  const headerSearch = document.getElementById('header-search');
  const headerSearchForm = document.getElementById('header-search-form');
  const searchInput = document.getElementById('product-search');
  const searchStatus = document.getElementById('product-search-status');
  const categorySelect = document.getElementById('catalog-category');
  const sortSelect = document.getElementById('catalog-sort');
  const resetButton = document.getElementById('catalog-reset');
  const categoryTabs = document.getElementById('catalog-categories');
  const viewButtons = [...document.querySelectorAll('[data-catalog-view]')];
  const quickFilterButtons = [...document.querySelectorAll('[data-quick-filter]')];
  const favoritesFilterBtn = document.getElementById('favorites-filter-btn');
  const products = getAllProducts();

  if (!searchInput || !categorySelect || !sortSelect) return () => {};

  const normalize = (value) =>
    value
      .toLocaleLowerCase('es')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const categoryCounts = new Map();
  products.forEach(({ category }) => categoryCounts.set(category, (categoryCounts.get(category) || 0) + 1));

  [...categoryCounts.keys()].forEach((category) => {
    const option = document.createElement('option');
    option.value = category;
    option.textContent = category.replace(/^Pegatinas\s+/i, '');
    categorySelect.append(option);
  });

  if (categoryTabs) {
    categoryTabs.innerHTML = `
      <button type="button" class="category-tab is-selected" data-category-filter="" aria-pressed="true">
        <span>Todos</span><span class="category-tab-count">${products.length}</span>
      </button>
      ${[...categoryCounts]
        .map(
          ([category, count]) => `
        <button type="button" class="category-tab" data-category-filter="${escapeHtml(category)}" aria-pressed="false" title="${escapeHtml(category)}">
          <span>${escapeHtml(category.replace(/^Pegatinas\s+/i, '').replace(/\s+para Tarjetas(?: de Crédito)?$/i, ''))}</span>
          <span class="category-tab-count">${count}</span>
        </button>
      `
        )
        .join('')}
    `;
  }

  const totalBadge = document.getElementById('product-total-badge');
  if (totalBadge) totalBadge.textContent = `${products.length} diseños · ${categoryCounts.size} colecciones`;

  function filterProducts() {
    const query = normalize(searchInput.value.trim());
    const terms = query.split(/\s+/).filter(Boolean);

    filteredProducts = products.filter((product) => {
      if (onlyFavorites && !favoriteIds.has(product.id)) return false;
      if (quickFilter === 'under-9' && product.price > 8.99) return false;
      if (quickFilter === 'top-rated' && product.rating < 4.8) return false;
      if (categorySelect.value && product.category !== categorySelect.value) return false;

      if (terms.length) {
        const searchableText = normalize([product.name, product.category, product.description, ...product.tags].join(' '));
        if (!terms.every((term) => searchableText.includes(term))) return false;
      }

      return true;
    });

    switch (sortSelect.value) {
      case 'price-asc':
        filteredProducts.sort((a, b) => a.price - b.price || a.name.localeCompare(b.name, 'es'));
        break;
      case 'price-desc':
        filteredProducts.sort((a, b) => b.price - a.price || a.name.localeCompare(b.name, 'es'));
        break;
      case 'rating':
        filteredProducts.sort((a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount);
        break;
      case 'name':
        filteredProducts.sort((a, b) => a.name.localeCompare(b.name, 'es'));
        break;
    }

    renderedProductCount = Math.min(PRODUCTS_PER_BATCH, filteredProducts.length);
    renderProductGrid();

    categoryTabs?.querySelectorAll('[data-category-filter]').forEach((button) => {
      const selected = button.dataset.categoryFilter === categorySelect.value;
      button.classList.toggle('is-selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    });

    quickFilterButtons.forEach((btn) => {
      const active = btn.dataset.quickFilter === quickFilter;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    if (searchStatus) {
      searchStatus.textContent = `${filteredProducts.length} ${filteredProducts.length === 1 ? 'diseño disponible' : 'diseños disponibles'} de ${products.length}`;
    }
  }

  // Sync header search & catalog search
  if (headerSearch) {
    headerSearch.addEventListener('input', () => {
      searchInput.value = headerSearch.value;
      filterProducts();
    });
    headerSearchForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      searchInput.value = headerSearch.value;
      filterProducts();
      document.getElementById('productos')?.scrollIntoView({ behavior: 'smooth' });
    });
  }

  searchInput.addEventListener('input', () => {
    if (headerSearch) headerSearch.value = searchInput.value;
    filterProducts();
  });

  [categorySelect, sortSelect].forEach((control) => {
    control.addEventListener('change', filterProducts);
  });

  categoryTabs?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-category-filter]');
    if (!button) return;
    categorySelect.value = button.dataset.categoryFilter;
    filterProducts();
  });

  quickFilterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      quickFilter = btn.dataset.quickFilter;
      filterProducts();
    });
  });

  favoritesFilterBtn?.addEventListener('click', () => {
    onlyFavorites = !onlyFavorites;
    updateFavoritesBadge();
    filterProducts();
    if (onlyFavorites) {
      document.getElementById('productos')?.scrollIntoView({ behavior: 'smooth' });
    }
  });

  viewButtons.forEach((button) => {
    button.addEventListener('click', () => {
      catalogView = button.dataset.catalogView;
      viewButtons.forEach((item) => {
        const selected = item === button;
        item.classList.toggle('is-selected', selected);
        item.setAttribute('aria-pressed', String(selected));
      });
      renderProductGrid();
    });
  });

  resetButton?.addEventListener('click', () => {
    searchInput.value = '';
    if (headerSearch) headerSearch.value = '';
    categorySelect.value = '';
    sortSelect.value = 'catalog';
    quickFilter = 'all';
    onlyFavorites = false;
    updateFavoritesBadge();
    filterProducts();
  });

  filterProducts();
  return filterProducts;
}

function initProductDetailDialog() {
  productDetailDialog = document.getElementById('product-dialog');
  if (!productDetailDialog) return;

  productDetailDialog.querySelectorAll('[data-close-product]').forEach((button) => {
    button.addEventListener('click', () => productDetailDialog.close());
  });
  productDetailDialog.addEventListener('click', (event) => {
    if (event.target === productDetailDialog) productDetailDialog.close();
  });
  productDetailDialog.querySelector('#product-detail-add')?.addEventListener('click', (event) => {
    const productId = event.currentTarget.dataset.addToCart;
    if (!productId) return;
    productDetailDialog.close();
    if (window.addToCartAndOpen) window.addToCartAndOpen(productId);
  });
  productDetailDialog.querySelector('#product-detail-fav')?.addEventListener('click', async (event) => {
    const productId = event.currentTarget.dataset.toggleFav;
    if (!productId || !window.toggleFavorite) return;
    const added = await window.toggleFavorite(productId);
    event.currentTarget.classList.toggle('is-favorited', added);
  });
}

function initNavigation() {
  const mobileMenuBtn = document.getElementById('mobile-menu-btn');
  const mobileNav = document.getElementById('mobile-nav');

  if (mobileMenuBtn && mobileNav) {
    mobileMenuBtn.addEventListener('click', () => {
      mobileNav.classList.toggle('hidden');
    });

    mobileNav.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        mobileNav.classList.add('hidden');
      });
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  initIcons();
  initNavigation();
  initProductDetailDialog();

  let refreshCatalog = () => {};

  const modalApi = initCheckoutModal({
    onFavoritesChange: (nextFavs) => {
      favoriteIds = new Set(nextFavs);
      updateFavoritesBadge();
      renderFeaturedShelf();
      refreshCatalog();
    }
  });

  if (modalApi) {
    favoriteIds = new Set(modalApi.getActiveFavorites());
    updateFavoritesBadge();
  }

  renderFeaturedShelf();
  refreshCatalog = initProductCatalog();
});
