import { getProductById } from './products.js';
import {
  addToCart,
  clearCart,
  getCart,
  getFavorites,
  mergeGuestCartToUser,
  removeFromCart,
  saveFavorites,
  toggleFavoriteLocal,
  updateCartQuantity
} from './cart-store.js';
import {
  addUserFavorite,
  fetchAdminDashboardData,
  fetchUserFavorites,
  fetchUserOrders,
  isAdminUser,
  markOrdersPaid,
  registrarPedidos,
  removeUserFavorite,
  signInWithEmail,
  signOutUser,
  signUpWithEmail,
  supabase,
  translateAuthError,
  updateOrderStatus,
  upsertUserProfile
} from './supabase.js';

const CART_PROFILE_PREFIX = 'targetsticker_profile_';
const euroFormatter = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function getInitials(user) {
  const first = (user?.user_metadata?.nombre || '').trim();
  const last = (user?.user_metadata?.apellidos || '').trim();
  if (first || last) return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase() || first.slice(0, 2).toUpperCase();
  const email = (user?.email || 'U').trim();
  return email.slice(0, 2).toUpperCase();
}

function getDisplayName(user) {
  const first = (user?.user_metadata?.nombre || '').trim();
  if (first) return first;
  const email = (user?.email || '').trim();
  return email ? email.split('@')[0] : 'Mi cuenta';
}

function showToast(message, actionLabel, onAction) {
  const container = document.getElementById('marketplace-toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = 'marketplace-toast';
  toast.innerHTML = `
    <span>${escapeHtml(message)}</span>
    ${actionLabel ? `<button type="button" class="marketplace-toast-action">${escapeHtml(actionLabel)}</button>` : ''}
  `;

  if (actionLabel && typeof onAction === 'function') {
    toast.querySelector('.marketplace-toast-action')?.addEventListener('click', () => {
      onAction();
      toast.remove();
    });
  }

  container.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('is-leaving');
    setTimeout(() => toast.remove(), 220);
  }, 3800);
}

export function initCheckoutModal({ onFavoritesChange, onAuthChange } = {}) {
  const accountDialog = document.getElementById('checkout-modal');
  const cartDialog = document.getElementById('cart-dialog');
  const adminDialog = document.getElementById('admin-dialog');
  if (!accountDialog || !cartDialog) return;

  const accountButton = document.getElementById('account-button');
  const mobileAccountButton = document.getElementById('mobile-account-button');
  const adminButton = document.getElementById('admin-button');
  const mobileAdminButton = document.getElementById('mobile-admin-button');
  const accountOpenAdmin = document.getElementById('account-open-admin');

  const accountModalHeading = document.getElementById('modal-heading');
  const accountModalSubtitle = document.getElementById('modal-subtitle');
  const accountAccess = document.getElementById('account-access');
  const signedInView = document.getElementById('account-signed-in');
  const loginTab = document.getElementById('account-login-tab');
  const signupTab = document.getElementById('account-signup-tab');
  const loginForm = document.getElementById('login-form');
  const signupForm = document.getElementById('reservation-form');
  const loginEmailInput = document.getElementById('login-email');
  const loginPasswordInput = document.getElementById('login-password');
  const loginSubmit = document.getElementById('login-submit-btn');
  const signupEmailInput = document.getElementById('checkout-email');
  const signupFirstNameInput = document.getElementById('checkout-first-name');
  const signupLastNameInput = document.getElementById('checkout-last-name');
  const signupPasswordInput = document.getElementById('checkout-password');
  const signupSubmit = document.getElementById('reservation-submit-btn');
  const infoMessage = document.getElementById('modal-info-message');
  const errorMessage = document.getElementById('modal-error-message');

  const signedInAvatar = document.getElementById('account-avatar');
  const signedInName = document.getElementById('account-signed-in-name');
  const signedInEmail = document.getElementById('account-signed-in-email');
  const accountOrdersList = document.getElementById('account-orders-list');
  const accountOrdersCount = document.getElementById('account-orders-count');
  const signOutButton = document.getElementById('account-sign-out');

  const cartItems = document.getElementById('cart-items');
  const cartEmpty = document.getElementById('cart-empty');
  const cartSuccess = document.getElementById('cart-success');
  const cartCount = document.getElementById('cart-count');
  const cartTotal = document.getElementById('cart-total');
  const cartSubtotal = document.getElementById('cart-subtotal');
  const cartClear = document.getElementById('cart-clear');
  const cartSubtitle = document.getElementById('cart-subtitle');
  const cartItemsView = document.getElementById('cart-items-view');
  const cartReviewView = document.getElementById('cart-review-view');
  const cartFooter = document.getElementById('cart-footer');
  const cartReviewFooter = document.getElementById('cart-review-footer');
  const cartReviewItems = document.getElementById('cart-review-items');
  const cartReviewTotal = document.getElementById('cart-review-total');
  const cartError = document.getElementById('cart-error');
  const cartFirstName = document.getElementById('cart-first-name');
  const cartLastName = document.getElementById('cart-last-name');
  const cartCheckout = document.getElementById('cart-checkout');
  const cartPayStripe = document.getElementById('cart-pay-stripe');
  const cartConfirmBtn = document.getElementById('cart-confirm');
  const cartGuestNotice = document.getElementById('cart-guest-notice');

  // Admin dashboard elements
  const adminPaidRevenueEl = document.getElementById('admin-paid-revenue');
  const adminTotalRevenueEl = document.getElementById('admin-total-revenue');
  const adminOrdersCountEl = document.getElementById('admin-orders-count');
  const adminUsersCountEl = document.getElementById('admin-users-count');
  const adminAvgTicketEl = document.getElementById('admin-avg-ticket');
  const adminOrdersBody = document.getElementById('admin-orders-body');
  const adminTopProducts = document.getElementById('admin-top-products');
  const adminStatusFilter = document.getElementById('admin-status-filter');
  const adminRefreshBtn = document.getElementById('admin-refresh-btn');
  const adminErrorEl = document.getElementById('admin-error');

  let currentUser = null;
  let accountMode = 'login';
  let isSubmittingAuth = false;
  let isSubmittingOrder = false;
  let resumeCheckoutAfterAuth = false;
  let cachedAdminOrders = [];

  function activeOwnerId() {
    return currentUser?.id || 'guest';
  }

  function setAccountMessage(message, type) {
    infoMessage.classList.toggle('hidden', type !== 'info');
    errorMessage.classList.toggle('hidden', type !== 'error');
    if (type === 'info') infoMessage.textContent = message;
    if (type === 'error') errorMessage.textContent = message;
  }

  function clearAccountMessages() {
    infoMessage.classList.add('hidden');
    errorMessage.classList.add('hidden');
  }

  function setAccountMode(mode) {
    accountMode = mode;
    clearAccountMessages();
    const isLogin = mode === 'login';

    loginForm.hidden = !isLogin;
    loginForm.classList.toggle('hidden', !isLogin);
    signupForm.hidden = isLogin;
    signupForm.classList.toggle('hidden', isLogin);

    loginTab.setAttribute('aria-selected', String(isLogin));
    signupTab.setAttribute('aria-selected', String(!isLogin));

    loginTab.className = isLogin
      ? 'rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-extrabold text-white shadow-sm transition'
      : 'rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-600 transition hover:bg-slate-50';
    signupTab.className = !isLogin
      ? 'rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-extrabold text-white shadow-sm transition'
      : 'rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-600 transition hover:bg-slate-50';
  }

  function updateHeaderAccountUI() {
    const admin = isAdminUser(currentUser);
    adminButton?.classList.toggle('hidden', !admin);
    adminButton?.classList.toggle('inline-flex', admin);
    mobileAdminButton?.classList.toggle('hidden', !admin);
    accountOpenAdmin?.classList.toggle('hidden', !admin);

    if (!accountButton) return;
    if (currentUser) {
      const initials = getInitials(currentUser);
      const name = getDisplayName(currentUser);
      accountButton.innerHTML = `
        <span class="relative inline-flex h-7 w-7 items-center justify-center rounded-full ${admin ? 'bg-amber-500' : 'bg-brand-600'} text-[11px] font-extrabold text-white">
          ${escapeHtml(initials)}
          <span class="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500"></span>
        </span>
        <span class="max-w-[7rem] truncate text-xs font-bold text-slate-800">${escapeHtml(admin ? 'Admin' : name)}</span>
      `;
      if (mobileAccountButton) {
        mobileAccountButton.textContent = `Mi cuenta (${currentUser.email})`;
      }
    } else {
      accountButton.innerHTML = `
        <span class="inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-600">
          <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
        </span>
        <span class="text-xs font-bold text-slate-700">Iniciar sesión</span>
      `;
      if (mobileAccountButton) {
        mobileAccountButton.textContent = 'Iniciar sesión / Crear cuenta';
      }
    }
  }

  /* -----------------------------------------------------------------------
     ADMIN DASHBOARD (Solo para mai.manguos@gmail.com)
     ----------------------------------------------------------------------- */
  function renderAdminOrdersTable() {
    if (!adminOrdersBody) return;
    const filter = adminStatusFilter?.value || 'all';
    const filtered = filter === 'all'
      ? cachedAdminOrders
      : cachedAdminOrders.filter((o) => (o.estado || 'pendiente') === filter);

    if (!filtered.length) {
      adminOrdersBody.innerHTML = `
        <tr>
          <td colspan="6" class="py-8 text-center text-xs text-slate-500">No hay pedidos con este filtro.</td>
        </tr>
      `;
      return;
    }

    const statuses = ['pagado', 'pendiente_pago', 'interesado_7_dias', 'enviado', 'entregado', 'cancelado'];

    adminOrdersBody.innerHTML = filtered
      .map((order) => {
        const amount = Number(order.total || order.precio || 0);
        const dateStr = order.created_at
          ? new Date(order.created_at).toLocaleString('es-ES', {
              day: '2-digit',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit'
            })
          : '—';
        const paidBadge = order.payment_status === 'pagado' || order.estado === 'pagado'
          ? '<span class="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">Stripe Pagado</span>'
          : '<span class="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">Pendiente</span>';

        const optionsHtml = statuses
          .map(
            (st) =>
              `<option value="${st}" ${(order.estado || 'pendiente_pago') === st ? 'selected' : ''}>${st}</option>`
          )
          .join('');

        return `
          <tr class="border-b border-slate-100 hover:bg-slate-50/70">
            <td class="py-2.5 px-3 text-[11px] text-slate-500 whitespace-nowrap">${escapeHtml(dateStr)}</td>
            <td class="py-2.5 px-3">
              <div class="text-xs font-bold text-slate-900">${escapeHtml(`${order.nombre || ''} ${order.apellidos || ''}`.trim() || 'Cliente')}</div>
              <div class="text-[11px] text-slate-500">${escapeHtml(order.email || '')}</div>
            </td>
            <td class="py-2.5 px-3 text-xs font-semibold text-slate-800 max-w-[14rem] truncate" title="${escapeHtml(order.modelo)}">${escapeHtml(order.modelo)}</td>
            <td class="py-2.5 px-3 text-xs font-black text-slate-950 whitespace-nowrap">${euroFormatter.format(amount)}</td>
            <td class="py-2.5 px-3 whitespace-nowrap">${paidBadge}</td>
            <td class="py-2.5 px-3 whitespace-nowrap">
              <select data-admin-order-status="${escapeHtml(order.id)}" class="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 focus:border-brand-500 focus:outline-none">
                ${optionsHtml}
              </select>
            </td>
          </tr>
        `;
      })
      .join('');

    adminOrdersBody.querySelectorAll('[data-admin-order-status]').forEach((select) => {
      select.addEventListener('change', async () => {
        const orderId = select.dataset.adminOrderStatus;
        const newEstado = select.value;
        const payment_status = newEstado === 'pagado' || newEstado === 'enviado' || newEstado === 'entregado'
          ? 'pagado'
          : undefined;
        select.disabled = true;
        const res = await updateOrderStatus(orderId, { estado: newEstado, payment_status });
        select.disabled = false;
        if (res.success) {
          showToast(`Pedido actualizado a "${newEstado}"`);
          await loadAdminDashboard();
        } else {
          showToast(`Error: ${res.error || 'No se pudo actualizar'}`);
        }
      });
    });
  }

  async function loadAdminDashboard() {
    if (!isAdminUser(currentUser) || !adminDialog) return;
    adminErrorEl?.classList.add('hidden');
    if (adminOrdersBody) {
      adminOrdersBody.innerHTML = '<tr><td colspan="6" class="py-8 text-center text-xs text-slate-500">Cargando métricas y pedidos desde Supabase...</td></tr>';
    }

    const res = await fetchAdminDashboardData();
    if (!res.success) {
      if (adminErrorEl) {
        adminErrorEl.textContent = res.error || 'No se pudieron cargar los datos de administración.';
        adminErrorEl.classList.remove('hidden');
      }
      return;
    }

    cachedAdminOrders = res.orders || [];
    const profiles = res.profiles || [];

    const totalRevenue = cachedAdminOrders.reduce((acc, o) => acc + Number(o.total || o.precio || 0), 0);
    const paidOrders = cachedAdminOrders.filter((o) => o.payment_status === 'pagado' || o.estado === 'pagado' || o.estado === 'enviado' || o.estado === 'entregado');
    const paidRevenue = paidOrders.reduce((acc, o) => acc + Number(o.total || o.precio || 0), 0);
    const avgTicket = cachedAdminOrders.length ? totalRevenue / cachedAdminOrders.length : 0;

    if (adminPaidRevenueEl) adminPaidRevenueEl.textContent = euroFormatter.format(paidRevenue);
    if (adminTotalRevenueEl) adminTotalRevenueEl.textContent = euroFormatter.format(totalRevenue);
    if (adminOrdersCountEl) adminOrdersCountEl.textContent = `${cachedAdminOrders.length} (${paidOrders.length} pagados)`;
    if (adminUsersCountEl) adminUsersCountEl.textContent = String(profiles.length);
    if (adminAvgTicketEl) adminAvgTicketEl.textContent = euroFormatter.format(avgTicket);

    // Top products ranking
    if (adminTopProducts) {
      const counts = new Map();
      cachedAdminOrders.forEach((o) => {
        const key = (o.modelo || 'Modelo').replace(/\s×\s\d+$/, '');
        const qty = Number(o.cantidad || 1);
        counts.set(key, (counts.get(key) || 0) + qty);
      });
      const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
      adminTopProducts.innerHTML = top.length
        ? top
            .map(
              ([name, qty]) => `
            <div class="flex items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs">
              <span class="truncate font-semibold text-slate-800">${escapeHtml(name)}</span>
              <span class="shrink-0 rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-extrabold text-brand-800">${qty} uds</span>
            </div>`
            )
            .join('')
        : '<p class="text-xs text-slate-500">Sin ventas registradas todavía.</p>';
    }

    renderAdminOrdersTable();
  }

  function showAdminDialog() {
    if (!isAdminUser(currentUser) || !adminDialog) return;
    if (accountDialog.open) accountDialog.close();
    if (!adminDialog.open) adminDialog.showModal();
    void loadAdminDashboard();
  }

  /* -----------------------------------------------------------------------
     ACCOUNT & ORDERS HISTORY
     ----------------------------------------------------------------------- */
  async function loadAccountOrders() {
    if (!accountOrdersList || !currentUser) return;
    accountOrdersList.innerHTML = '<p class="text-xs text-slate-500 py-3">Cargando tus pedidos desde Supabase...</p>';

    const result = await fetchUserOrders(currentUser.id);
    if (!result.success) {
      accountOrdersList.innerHTML = `
        <div class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          No se pudieron leer los pedidos ahora mismo (${escapeHtml(result.error || '')}).
        </div>
      `;
      if (accountOrdersCount) accountOrdersCount.textContent = '0';
      return;
    }

    const orders = result.data || [];
    if (accountOrdersCount) accountOrdersCount.textContent = String(orders.length);

    if (!orders.length) {
      accountOrdersList.innerHTML = `
        <div class="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500">
          Todavía no tienes pedidos guardados. Añade diseños a tu cesta y realiza tu primer pedido.
        </div>
      `;
      return;
    }

    accountOrdersList.innerHTML = orders
      .map((order) => {
        const amount = Number(order.total || order.precio || 0);
        const dateStr = order.created_at
          ? new Date(order.created_at).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' })
          : '';
        const isPaid = order.payment_status === 'pagado' || order.estado === 'pagado';
        return `
          <div class="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
            <div class="min-w-0">
              <p class="truncate text-xs font-bold text-slate-900">${escapeHtml(order.modelo)}</p>
              <p class="mt-0.5 text-[11px] text-slate-500">${escapeHtml(dateStr)} · <span class="font-bold ${isPaid ? 'text-emerald-700' : 'text-amber-700'}">${escapeHtml(order.estado || 'pendiente')}</span></p>
            </div>
            ${amount ? `<span class="shrink-0 text-xs font-extrabold text-slate-900">${euroFormatter.format(amount)}</span>` : ''}
          </div>
        `;
      })
      .join('');
  }

  function showAccountDialog(preferredMode) {
    if (preferredMode) accountMode = preferredMode;

    if (currentUser) {
      const admin = isAdminUser(currentUser);
      if (accountModalHeading) accountModalHeading.textContent = admin ? 'Cuenta Administrador' : 'Mi cuenta en TargetSticker';
      if (accountModalSubtitle) accountModalSubtitle.textContent = admin ? 'Acceso completo a pedidos e ingresos' : 'Sesión activa conectada con Supabase';
      signedInView.hidden = false;
      signedInView.classList.remove('hidden');
      accountAccess.hidden = true;
      accountAccess.classList.add('hidden');
      if (signedInAvatar) signedInAvatar.textContent = getInitials(currentUser);
      const fullName = [currentUser.user_metadata?.nombre, currentUser.user_metadata?.apellidos].filter(Boolean).join(' ');
      if (signedInName) signedInName.textContent = fullName || getDisplayName(currentUser);
      if (signedInEmail) signedInEmail.textContent = currentUser.email || '';
      void loadAccountOrders();
    } else {
      if (accountModalHeading) accountModalHeading.textContent = 'Accede a tu cuenta';
      if (accountModalSubtitle) accountModalSubtitle.textContent = 'Guarda favoritos, sincroniza tu cesta y paga con Stripe';
      signedInView.hidden = true;
      signedInView.classList.add('hidden');
      accountAccess.hidden = false;
      accountAccess.classList.remove('hidden');
      setAccountMode(accountMode);
    }

    if (!accountDialog.open) accountDialog.showModal();
  }

  /* -----------------------------------------------------------------------
     CART & STRIPE CHECKOUT
     ----------------------------------------------------------------------- */
  function getCartSummary() {
    return getCart(activeOwnerId())
      .map((item) => ({ ...item, product: getProductById(item.productId) }))
      .filter((item) => item.product && item.product.id === item.productId);
  }

  function getSummaryTotal(items) {
    return items.reduce((total, item) => total + item.product.price * item.quantity, 0);
  }

  function updateCartBadge() {
    const count = getCart(activeOwnerId()).reduce((total, item) => total + item.quantity, 0);
    if (cartCount) {
      cartCount.textContent = String(count);
      cartCount.classList.toggle('is-empty', count === 0);
    }
    if (cartCheckout) cartCheckout.disabled = count === 0;
  }

  function renderCart() {
    const items = getCartSummary();
    const total = getSummaryTotal(items);
    const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);

    cartItems.classList.toggle('hidden', items.length === 0);
    cartEmpty.classList.toggle('hidden', items.length !== 0);
    cartSuccess.classList.add('hidden');
    cartTotal.textContent = euroFormatter.format(total);
    cartSubtotal.textContent = euroFormatter.format(total);
    cartClear.classList.toggle('hidden', items.length === 0);
    cartSubtitle.textContent = totalUnits
      ? `${totalUnits} ${totalUnits === 1 ? 'diseño' : 'diseños'} · envío gratis`
      : 'Añade tus diseños favoritos';

    if (cartGuestNotice) {
      cartGuestNotice.classList.toggle('hidden', Boolean(currentUser) || items.length === 0);
    }

    cartItems.innerHTML = items
      .map(
        ({ product, quantity }) => `
      <article class="cart-line">
        <img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}" class="cart-line-image" />
        <div class="min-w-0 flex-1">
          <h3 class="line-clamp-2 text-xs font-extrabold text-slate-900">${escapeHtml(product.name)}</h3>
          <p class="mt-1 text-[11px] font-semibold text-slate-500">${product.priceFormatted} / ud · <span class="text-emerald-700">envío gratis</span></p>
          <div class="mt-2 flex items-center gap-2">
            <button type="button" class="cart-quantity-button" data-quantity="${escapeHtml(product.id)}" data-change="-1" aria-label="Quitar una unidad">−</button>
            <span class="min-w-5 text-center text-xs font-bold">${quantity}</span>
            <button type="button" class="cart-quantity-button" data-quantity="${escapeHtml(product.id)}" data-change="1" aria-label="Añadir una unidad">+</button>
            <button type="button" class="ml-auto text-xs font-semibold text-slate-400 hover:text-rose-600" data-remove="${escapeHtml(product.id)}">Quitar</button>
          </div>
        </div>
        <strong class="shrink-0 text-sm font-black text-slate-900">${euroFormatter.format(product.price * quantity)}</strong>
      </article>
    `
      )
      .join('');

    cartItems.querySelectorAll('[data-quantity]').forEach((button) => {
      button.addEventListener('click', () => {
        const owner = activeOwnerId();
        const item = getCart(owner).find((entry) => entry.productId === button.dataset.quantity);
        if (item) updateCartQuantity(owner, item.productId, item.quantity + Number(button.dataset.change));
        renderCart();
      });
    });

    cartItems.querySelectorAll('[data-remove]').forEach((button) => {
      button.addEventListener('click', () => {
        removeFromCart(activeOwnerId(), button.dataset.remove);
        renderCart();
      });
    });

    updateCartBadge();
  }

  function renderOrderReview() {
    if (!currentUser) return;
    const items = getCartSummary();
    cartReviewItems.innerHTML = items
      .map(
        ({ product, quantity }) => `
      <div class="flex items-start justify-between gap-3 text-xs">
        <span class="text-slate-600">${quantity} × ${escapeHtml(product.name)}</span>
        <strong class="shrink-0 text-slate-900">${euroFormatter.format(product.price * quantity)}</strong>
      </div>
    `
      )
      .join('');
    cartReviewTotal.textContent = euroFormatter.format(getSummaryTotal(items));
    const profile = JSON.parse(localStorage.getItem(`${CART_PROFILE_PREFIX}${encodeURIComponent(currentUser.id)}`) || 'null');
    cartFirstName.value = profile?.firstName || currentUser.user_metadata?.nombre || '';
    cartLastName.value = profile?.lastName || currentUser.user_metadata?.apellidos || '';
    cartError.classList.add('hidden');
    cartItemsView.hidden = true;
    cartItemsView.classList.add('hidden');
    cartFooter.hidden = true;
    cartFooter.classList.add('hidden');
    cartReviewView.hidden = false;
    cartReviewView.classList.remove('hidden');
    cartReviewFooter.hidden = false;
    cartReviewFooter.classList.remove('hidden');
    cartSubtitle.textContent = 'Finaliza tu pedido';
  }

  function showCartDialog() {
    cartSuccess.classList.add('hidden');
    cartItemsView.hidden = false;
    cartItemsView.classList.remove('hidden');
    cartFooter.hidden = false;
    cartFooter.classList.remove('hidden');
    cartReviewView.hidden = true;
    cartReviewView.classList.add('hidden');
    cartReviewFooter.hidden = true;
    cartReviewFooter.classList.add('hidden');
    renderCart();
    if (!cartDialog.open) cartDialog.showModal();
  }

  async function saveOrderAndMaybePay({ useStripe }) {
    if (!currentUser || isSubmittingOrder) return;
    const nombre = cartFirstName.value.trim();
    const apellidos = cartLastName.value.trim();
    const items = getCartSummary();

    if (!nombre || !apellidos || !items.length) {
      cartError.textContent = 'Completa tu nombre y apellidos y verifica que tu cesta tenga al menos un diseño.';
      cartError.classList.remove('hidden');
      return;
    }

    isSubmittingOrder = true;
    cartError.classList.add('hidden');
    if (cartPayStripe) cartPayStripe.disabled = true;
    if (cartConfirmBtn) cartConfirmBtn.disabled = true;
    if (useStripe && cartPayStripe) cartPayStripe.textContent = 'Conectando con Stripe...';
    if (!useStripe && cartConfirmBtn) cartConfirmBtn.textContent = 'Guardando...';

    try {
      localStorage.setItem(
        `${CART_PROFILE_PREFIX}${encodeURIComponent(currentUser.id)}`,
        JSON.stringify({ firstName: nombre, lastName: apellidos })
      );
      await upsertUserProfile({
        userId: currentUser.id,
        nombre,
        apellidos,
        email: currentUser.email
      });

      const result = await registrarPedidos(
        items.map(({ product, quantity }) => ({
          userId: currentUser.id,
          nombre,
          apellidos,
          email: currentUser.email,
          modelo: quantity > 1 ? `${product.name} × ${quantity}` : product.name,
          precio: Number((product.price * quantity).toFixed(2)),
          cantidad: quantity,
          tags: product.tags,
          estado: useStripe ? 'pendiente_pago' : 'interesado_7_dias',
          paymentStatus: 'pendiente'
        }))
      );

      if (!result.success) throw new Error(result.error || 'No se pudo registrar el pedido en Supabase.');

      if (useStripe) {
        const orderIds = (result.data || []).map((row) => row.id).filter(Boolean);
        const response = await fetch('/api/create-checkout-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: items.map(({ product, quantity }) => ({ productId: product.id, quantity })),
            email: currentUser.email,
            userId: currentUser.id,
            orderIds
          })
        });

        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.url) {
          throw new Error(
            data.error ||
              'Stripe aún no está activo. Añade STRIPE_SECRET_KEY en las variables de entorno de Vercel.'
          );
        }

        window.location.href = data.url;
        return;
      }

      // Reservation-only success
      clearCart(currentUser.id);
      cartReviewView.hidden = true;
      cartReviewView.classList.add('hidden');
      cartReviewFooter.hidden = true;
      cartReviewFooter.classList.add('hidden');
      cartItemsView.hidden = false;
      cartItemsView.classList.remove('hidden');
      cartFooter.hidden = true;
      cartFooter.classList.add('hidden');
      cartSuccess.classList.remove('hidden');
      cartClear.classList.add('hidden');
      cartItems.replaceChildren();
      cartEmpty.classList.add('hidden');
      cartSubtitle.textContent = 'Solicitud guardada en tu cuenta';
      updateCartBadge();

      if (typeof window.confetti === 'function') {
        window.confetti({ particleCount: 70, spread: 60, origin: { y: 0.7 } });
      }
    } catch (error) {
      cartError.textContent = error.message || 'No se pudo completar el pedido. Inténtalo de nuevo.';
      cartError.classList.remove('hidden');
    } finally {
      isSubmittingOrder = false;
      if (cartPayStripe) {
        cartPayStripe.disabled = false;
        cartPayStripe.textContent = 'Pagar ahora con Stripe';
      }
      if (cartConfirmBtn) {
        cartConfirmBtn.disabled = false;
        cartConfirmBtn.textContent = 'Reservar sin pagar';
      }
    }
  }

  async function handleStripeReturn() {
    const params = new URLSearchParams(window.location.search);
    const status = params.get('checkout');
    const sessionId = params.get('session_id');
    if (!status) return;

    const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
    window.history.replaceState({}, document.title, cleanUrl);

    if (status === 'cancelled') {
      showToast('Pago cancelado. Tus diseños siguen guardados en la cesta.');
      return;
    }

    if (status === 'success' && sessionId) {
      try {
        const res = await fetch(`/api/verify-checkout?session_id=${encodeURIComponent(sessionId)}`);
        const data = await res.json();
        if (res.ok && data.paid) {
          if (Array.isArray(data.orderIds) && data.orderIds.length) {
            await markOrdersPaid(data.orderIds, sessionId);
          }
          clearCart(activeOwnerId());
          clearCart('guest');
          updateCartBadge();
          if (typeof window.confetti === 'function') {
            window.confetti({ particleCount: 110, spread: 75, origin: { y: 0.6 } });
          }
          showToast('¡Pago confirmado con Stripe! Tu pedido ya aparece como pagado.', 'Ver pedidos', () => showAccountDialog());
        } else {
          showToast('Pago recibido. Revisa el estado en Mi cuenta → Mis pedidos.');
        }
      } catch {
        showToast('¡Gracias por tu compra! Comprueba tu pedido en Mi cuenta.');
      }
    }
  }

  async function syncFavoritesOnLogin(userId) {
    const guestFavs = getFavorites('guest');
    const localUserFavs = getFavorites(userId);
    const remoteRes = await fetchUserFavorites(userId);
    const merged = [...new Set([...(remoteRes.data || []), ...localUserFavs, ...guestFavs])];
    saveFavorites(userId, merged);
    if (guestFavs.length) {
      saveFavorites('guest', []);
      await Promise.all(guestFavs.map((pid) => addUserFavorite(userId, pid)));
    }
    if (typeof onFavoritesChange === 'function') onFavoritesChange(merged);
  }

  async function handleToggleFavorite(productId) {
    const owner = activeOwnerId();
    const { added, favorites } = toggleFavoriteLocal(owner, productId);
    if (currentUser) {
      if (added) void addUserFavorite(currentUser.id, productId);
      else void removeUserFavorite(currentUser.id, productId);
    }
    if (typeof onFavoritesChange === 'function') onFavoritesChange(favorites);
    const product = getProductById(productId);
    showToast(added ? `Guardado en favoritos: ${product.name.slice(0, 32)}…` : 'Eliminado de favoritos');
    return added;
  }

  function handleAddToCart(productId, openDrawer = false) {
    const owner = activeOwnerId();
    addToCart(owner, productId, 1);
    updateCartBadge();
    const product = getProductById(productId);
    if (openDrawer) {
      showCartDialog();
    } else {
      showToast(`Añadido a la cesta: ${product.name.slice(0, 30)}…`, 'Ver cesta', showCartDialog);
    }
  }

  async function applySession(session) {
    const previousId = currentUser?.id || null;
    currentUser = session?.user || null;

    if (currentUser && currentUser.id !== previousId) {
      mergeGuestCartToUser(currentUser.id);
      await syncFavoritesOnLogin(currentUser.id);
    }

    updateHeaderAccountUI();
    updateCartBadge();
    if (typeof onAuthChange === 'function') onAuthChange(currentUser);

    if (currentUser && resumeCheckoutAfterAuth) {
      resumeCheckoutAfterAuth = false;
      if (accountDialog.open) accountDialog.close();
      showCartDialog();
      if (getCartSummary().length) renderOrderReview();
    } else if (currentUser && accountDialog.open) {
      showAccountDialog();
    }
  }

  // Event bindings
  document.getElementById('cart-button')?.addEventListener('click', showCartDialog);
  accountButton?.addEventListener('click', () => showAccountDialog());
  mobileAccountButton?.addEventListener('click', () => {
    document.getElementById('mobile-nav')?.classList.add('hidden');
    showAccountDialog();
  });
  adminButton?.addEventListener('click', showAdminDialog);
  mobileAdminButton?.addEventListener('click', () => {
    document.getElementById('mobile-nav')?.classList.add('hidden');
    showAdminDialog();
  });
  accountOpenAdmin?.addEventListener('click', showAdminDialog);
  adminDialog?.querySelectorAll('[data-close-admin]').forEach((btn) =>
    btn.addEventListener('click', () => adminDialog.close())
  );
  adminDialog?.addEventListener('click', (event) => {
    if (event.target === adminDialog) adminDialog.close();
  });
  adminStatusFilter?.addEventListener('change', renderAdminOrdersTable);
  adminRefreshBtn?.addEventListener('click', () => void loadAdminDashboard());

  cartClear?.addEventListener('click', () => {
    clearCart(activeOwnerId());
    renderCart();
  });

  cartDialog.querySelectorAll('[data-close-cart]').forEach((btn) =>
    btn.addEventListener('click', () => cartDialog.close())
  );
  document.getElementById('cart-back')?.addEventListener('click', showCartDialog);

  cartCheckout?.addEventListener('click', () => {
    const items = getCartSummary();
    if (!items.length) return;

    if (!currentUser) {
      resumeCheckoutAfterAuth = true;
      cartDialog.close();
      showAccountDialog('login');
      setAccountMessage('Inicia sesión o crea tu cuenta en segundos para pagar con Stripe y guardar tu pedido.', 'info');
      return;
    }

    renderOrderReview();
  });

  cartPayStripe?.addEventListener('click', () => void saveOrderAndMaybePay({ useStripe: true }));
  cartConfirmBtn?.addEventListener('click', () => void saveOrderAndMaybePay({ useStripe: false }));

  loginTab?.addEventListener('click', () => setAccountMode('login'));
  signupTab?.addEventListener('click', () => setAccountMode('signup'));

  loginForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (isSubmittingAuth) return;

    const email = loginEmailInput.value.trim().toLowerCase();
    const password = loginPasswordInput.value;
    if (!email || !password) {
      setAccountMessage('Introduce tu correo y contraseña para iniciar sesión.', 'error');
      return;
    }

    isSubmittingAuth = true;
    loginSubmit.disabled = true;
    loginSubmit.textContent = 'Iniciando sesión...';
    clearAccountMessages();

    try {
      const { data, error } = await signInWithEmail(email, password);
      if (error) throw error;
      showToast(isAdminUser(data.session?.user) ? 'Sesión de Administrador activada' : 'Sesión iniciada correctamente');
      await applySession(data.session);
    } catch (error) {
      setAccountMessage(translateAuthError(error), 'error');
    } finally {
      isSubmittingAuth = false;
      loginSubmit.disabled = false;
      loginSubmit.textContent = 'Iniciar sesión';
    }
  });

  signupForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (isSubmittingAuth) return;

    const nombre = signupFirstNameInput.value.trim();
    const apellidos = signupLastNameInput.value.trim();
    const email = signupEmailInput.value.trim().toLowerCase();
    const password = signupPasswordInput.value;

    if (!nombre || !apellidos || !email) {
      setAccountMessage('Completa tu nombre, apellidos y correo electrónico.', 'error');
      return;
    }
    if (password.length < 6) {
      setAccountMessage('La contraseña debe tener al menos 6 caracteres.', 'error');
      signupPasswordInput.focus();
      return;
    }

    isSubmittingAuth = true;
    signupSubmit.disabled = true;
    signupSubmit.textContent = 'Creando cuenta...';
    clearAccountMessages();

    try {
      const { data, error } = await signUpWithEmail({ email, password, nombre, apellidos });
      if (error) throw error;

      if (data?.session) {
        showToast(`¡Bienvenido, ${nombre}! Tu cuenta ya está activa.`);
        await applySession(data.session);
      } else {
        loginEmailInput.value = email;
        setAccountMode('login');
        setAccountMessage(
          'Cuenta creada. Revisa tu correo para confirmar el registro y luego inicia sesión (o desactiva "Confirm email" en Supabase Auth).',
          'info'
        );
      }
    } catch (error) {
      setAccountMessage(translateAuthError(error), 'error');
    } finally {
      isSubmittingAuth = false;
      signupSubmit.disabled = false;
      signupSubmit.textContent = 'Crear cuenta gratis';
    }
  });

  signOutButton?.addEventListener('click', async () => {
    const { error } = await signOutUser();
    if (error) {
      setAccountMessage(translateAuthError(error), 'error');
      return;
    }
    currentUser = null;
    accountDialog.close();
    if (adminDialog?.open) adminDialog.close();
    updateHeaderAccountUI();
    updateCartBadge();
    if (typeof onFavoritesChange === 'function') onFavoritesChange(getFavorites('guest'));
    if (typeof onAuthChange === 'function') onAuthChange(null);
    showToast('Has cerrado sesión');
  });

  accountDialog.querySelector('#modal-close-btn')?.addEventListener('click', () => {
    resumeCheckoutAfterAuth = false;
    accountDialog.close();
  });
  accountDialog.addEventListener('click', (event) => {
    if (event.target === accountDialog) {
      resumeCheckoutAfterAuth = false;
      accountDialog.close();
    }
  });
  cartDialog.addEventListener('click', (event) => {
    if (event.target === cartDialog) cartDialog.close();
  });

  window.addToCart = (productId) => handleAddToCart(productId, false);
  window.addToCartAndOpen = (productId) => handleAddToCart(productId, true);
  window.toggleFavorite = handleToggleFavorite;
  window.openAccountModal = showAccountDialog;
  window.openAdminModal = showAdminDialog;
  window.openCart = showCartDialog;

  updateHeaderAccountUI();
  updateCartBadge();

  if (supabase) {
    supabase.auth.onAuthStateChange((_event, session) => {
      void applySession(session);
    });
    supabase.auth.getSession().then(({ data }) => {
      void applySession(data?.session || null);
      void handleStripeReturn();
    });
  }

  return {
    getActiveFavorites: () => getFavorites(activeOwnerId()),
    getCurrentUser: () => currentUser
  };
}
