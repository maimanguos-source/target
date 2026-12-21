import { createClient } from '@supabase/supabase-js';

// La publishable key es pública por diseño; RLS protege los datos en Supabase.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://fxaswvfoebgmijbnpxfk.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_cdOkM21VoQph4oLQnXE3sQ_l0x_8f43';

export const ADMIN_EMAIL = 'mai.manguos@gmail.com';

export function isAdminUser(user) {
  return Boolean(user?.email && user.email.trim().toLowerCase() === ADMIN_EMAIL);
}

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
  supabaseAnonKey &&
  !supabaseUrl.includes('TU_SUPABASE_URL') &&
  !supabaseAnonKey.includes('TU_SUPABASE_KEY')
);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  : null;

/**
 * Traduce los errores más comunes de Supabase Auth a español claro.
 */
export function translateAuthError(error) {
  const raw = String(error?.message || error || '').toLowerCase();
  if (raw.includes('invalid login credentials')) {
    return 'Correo o contraseña incorrectos. Revísalos e inténtalo de nuevo.';
  }
  if (raw.includes('email not confirmed')) {
    return 'Tu correo aún no está confirmado. Revisa tu bandeja de entrada o spam.';
  }
  if (raw.includes('user already registered') || raw.includes('already been registered')) {
    return 'Ya existe una cuenta registrada con este correo. Prueba a iniciar sesión.';
  }
  if (raw.includes('password should be at least')) {
    return 'La contraseña debe tener al menos 6 caracteres.';
  }
  if (raw.includes('rate limit') || raw.includes('too many requests')) {
    return 'Demasiados intentos seguidos. Espera un minuto y vuelve a intentarlo.';
  }
  return error?.message || 'Ha ocurrido un error de autenticación. Inténtalo de nuevo.';
}

export async function signInWithEmail(email, password) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado.') };
  return supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password
  });
}

export async function signUpWithEmail({ email, password, nombre, apellidos }) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado.') };
  const cleanEmail = email.trim().toLowerCase();
  const cleanNombre = (nombre || '').trim();
  const cleanApellidos = (apellidos || '').trim();

  const response = await supabase.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      data: {
        nombre: cleanNombre,
        apellidos: cleanApellidos
      }
    }
  });

  if (!response.error && response.data?.user && response.data?.session) {
    await upsertUserProfile({
      userId: response.data.user.id,
      nombre: cleanNombre,
      apellidos: cleanApellidos,
      email: cleanEmail
    });
  }

  return response;
}

export async function signOutUser() {
  if (!supabase) return { error: null };
  return supabase.auth.signOut();
}

export async function upsertUserProfile({ userId, nombre, apellidos, email }) {
  if (!supabase || !userId) return { success: false };
  try {
    const { error } = await supabase.from('profiles').upsert({
      id: userId,
      nombre: (nombre || '').trim(),
      apellidos: (apellidos || '').trim(),
      email: (email || '').trim().toLowerCase(),
      updated_at: new Date().toISOString()
    });
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function fetchUserOrders(userId) {
  if (!supabase || !userId) return { success: false, data: [] };
  try {
    const { data, error } = await supabase
      .from('orders')
      .select('id, modelo, precio, total, cantidad, estado, payment_status, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(25);

    if (error) {
      return { success: false, data: [], error: error.message };
    }
    return { success: true, data: data || [] };
  } catch (err) {
    return { success: false, data: [], error: err.message };
  }
}

export async function fetchAdminDashboardData() {
  if (!supabase) return { success: false, error: 'Supabase no está configurado.', orders: [], profiles: [] };
  try {
    const [ordersRes, profilesRes] = await Promise.all([
      supabase
        .from('orders')
        .select('id, user_id, nombre, apellidos, email, modelo, precio, total, cantidad, estado, payment_status, stripe_session_id, created_at')
        .order('created_at', { ascending: false })
        .limit(250),
      supabase
        .from('profiles')
        .select('id, nombre, apellidos, email, updated_at')
        .order('updated_at', { ascending: false })
        .limit(250)
    ]);

    if (ordersRes.error) {
      return { success: false, error: ordersRes.error.message, orders: [], profiles: [] };
    }
    return {
      success: true,
      orders: ordersRes.data || [],
      profiles: profilesRes.data || []
    };
  } catch (err) {
    return { success: false, error: err.message, orders: [], profiles: [] };
  }
}

export async function updateOrderStatus(orderId, { estado, payment_status }) {
  if (!supabase || !orderId) return { success: false, error: 'Datos inválidos.' };
  try {
    const patch = {};
    if (estado) patch.estado = estado;
    if (payment_status) patch.payment_status = payment_status;
    const { error } = await supabase.from('orders').update(patch).eq('id', orderId);
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function markOrdersPaid(orderIds, stripeSessionId) {
  if (!supabase || !Array.isArray(orderIds) || !orderIds.length) return { success: false };
  try {
    const { error } = await supabase
      .from('orders')
      .update({
        estado: 'pagado',
        payment_status: 'pagado',
        stripe_session_id: stripeSessionId || null
      })
      .in('id', orderIds);
    return { success: !error, error: error?.message };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function fetchUserFavorites(userId) {
  if (!supabase || !userId) return { success: false, data: [] };
  try {
    const { data, error } = await supabase
      .from('favorites')
      .select('product_id')
      .eq('user_id', userId);
    if (error) return { success: false, data: [], error: error.message };
    return { success: true, data: (data || []).map((row) => row.product_id) };
  } catch (err) {
    return { success: false, data: [], error: err.message };
  }
}

export async function addUserFavorite(userId, productId) {
  if (!supabase || !userId) return { success: false };
  try {
    const { error } = await supabase
      .from('favorites')
      .upsert({ user_id: userId, product_id: productId }, { onConflict: 'user_id,product_id' });
    return { success: !error, error: error?.message };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function removeUserFavorite(userId, productId) {
  if (!supabase || !userId) return { success: false };
  try {
    const { error } = await supabase
      .from('favorites')
      .delete()
      .eq('user_id', userId)
      .eq('product_id', productId);
    return { success: !error, error: error?.message };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function registrarPedido(pedido) {
  return registrarPedidos([pedido]);
}

export async function registrarPedidos(pedidos) {
  if (!supabase) return { success: false, error: 'Supabase no está configurado.' };

  const payload = pedidos.map(({
    userId,
    nombre,
    apellidos,
    email,
    modelo,
    precio = 0,
    cantidad = 1,
    tags = [],
    estado = 'interesado_7_dias',
    paymentStatus = 'pendiente'
  }) => ({
    user_id: userId,
    nombre: nombre.trim(),
    apellidos: apellidos.trim(),
    email: email.trim().toLowerCase(),
    modelo: modelo.trim(),
    total: precio,
    precio,
    cantidad,
    tags,
    estado: estado.trim(),
    payment_status: paymentStatus
  }));

  if (!payload.length) return { success: false, error: 'La cesta está vacía.' };

  try {
    const { data, error } = await supabase.from('orders').insert(payload).select();
    if (error) {
      console.error('[Supabase] Error al guardar pedidos:', error.message);
      return { success: false, error: error.message };
    }
    return { success: true, data: data || [] };
  } catch (networkError) {
    console.error('[Supabase] Error de red al guardar pedidos:', networkError);
    return { success: false, error: networkError.message };
  }
}
