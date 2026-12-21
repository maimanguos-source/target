const CART_KEY_PREFIX = 'targetsticker_cart_';
const FAVORITES_KEY_PREFIX = 'targetsticker_favorites_';
const GUEST_ID = 'guest';

function resolveOwner(userId) {
  return userId || GUEST_ID;
}

function getCartKey(userId) {
  return `${CART_KEY_PREFIX}${encodeURIComponent(resolveOwner(userId))}`;
}

function getFavoritesKey(userId) {
  return `${FAVORITES_KEY_PREFIX}${encodeURIComponent(resolveOwner(userId))}`;
}

export function getCart(userId) {
  try {
    const stored = localStorage.getItem(getCartKey(userId));
    if (!stored) return [];
    const cart = JSON.parse(stored);
    if (!Array.isArray(cart)) return [];
    return cart.filter(
      (item) => typeof item?.productId === 'string' && Number.isInteger(item?.quantity) && item.quantity >= 1
    );
  } catch {
    return [];
  }
}

function saveCart(userId, cart) {
  const owner = resolveOwner(userId);
  localStorage.setItem(getCartKey(owner), JSON.stringify(cart));
  window.dispatchEvent(new CustomEvent('targetsticker:cart-updated', { detail: { userId: owner, cart } }));
  return cart;
}

export function addToCart(userId, productId, amount = 1) {
  const cart = getCart(userId);
  const existing = cart.find((item) => item.productId === productId);
  if (existing) existing.quantity += Math.max(1, Math.floor(amount));
  else cart.push({ productId, quantity: Math.max(1, Math.floor(amount)) });
  return saveCart(userId, cart);
}

export function updateCartQuantity(userId, productId, quantity) {
  const cart = getCart(userId).filter((item) => item.productId !== productId || quantity > 0);
  const item = cart.find((entry) => entry.productId === productId);
  if (item) item.quantity = Math.max(1, Math.floor(quantity));
  return saveCart(userId, cart);
}

export function removeFromCart(userId, productId) {
  return saveCart(userId, getCart(userId).filter((item) => item.productId !== productId));
}

export function clearCart(userId) {
  return saveCart(userId, []);
}

export function mergeGuestCartToUser(userId) {
  if (!userId || userId === GUEST_ID) return getCart(GUEST_ID);
  const guestCart = getCart(GUEST_ID);
  if (!guestCart.length) return getCart(userId);

  const userCart = getCart(userId);
  guestCart.forEach((guestItem) => {
    const existing = userCart.find((item) => item.productId === guestItem.productId);
    if (existing) existing.quantity += guestItem.quantity;
    else userCart.push({ ...guestItem });
  });

  saveCart(userId, userCart);
  clearCart(GUEST_ID);
  return userCart;
}

export function getFavorites(userId) {
  try {
    const stored = localStorage.getItem(getFavoritesKey(userId));
    if (!stored) return [];
    const list = JSON.parse(stored);
    return Array.isArray(list) ? [...new Set(list.filter((id) => typeof id === 'string'))] : [];
  } catch {
    return [];
  }
}

export function saveFavorites(userId, productIds) {
  const owner = resolveOwner(userId);
  const unique = [...new Set(productIds.filter((id) => typeof id === 'string'))];
  localStorage.setItem(getFavoritesKey(owner), JSON.stringify(unique));
  window.dispatchEvent(new CustomEvent('targetsticker:favorites-updated', { detail: { userId: owner, favorites: unique } }));
  return unique;
}

export function toggleFavoriteLocal(userId, productId) {
  const current = getFavorites(userId);
  const exists = current.includes(productId);
  const next = exists ? current.filter((id) => id !== productId) : [...current, productId];
  saveFavorites(userId, next);
  return { added: !exists, favorites: next };
}
