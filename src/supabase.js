import { createClient } from '@supabase/supabase-js';

// La publishable key es pública por diseño; RLS protege los datos en Supabase.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://fxaswvfoebgmijbnpxfk.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_cdOkM21VoQph4oLQnXE3sQ_l0x_8f43';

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
      .select('id, modelo, precio, cantidad, estado, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20);

    if (error) {
      return { success: false, data: [], error: error.message };
    }
    return { success: true, data: data || [] };
  } catch (err) {
    return { success: false, data: [], error: err.message };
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

export async function registrarPedido({
  userId,
  nombre,
  apellidos,
  email,
  modelo,
  precio = 0,
  cantidad = 1,
  tags = [],
  estado = 'interesado_7_dias'
}) {
  return registrarPedidos([{ userId, nombre, apellidos, email, modelo, precio, cantidad, tags, estado }]);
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
    estado = 'interesado_7_dias'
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
    estado: estado.trim()
  }));

  if (!payload.length) return { success: false, error: 'La cesta está vacía.' };

  try {
    const { data, error } = await supabase.from('orders').insert(payload).select();
    if (error) {
      // Fallback si la tabla antigua aún no tiene columnas precio/cantidad
      const legacyPayload = payload.map(({ precio: _p, cantidad: _c, ...rest }) => rest);
      const retry = await supabase.from('orders').insert(legacyPayload).select();
      if (retry.error) {
        console.error('[Supabase] Error al guardar pedidos:', retry.error.message);
        return { success: false, error: retry.error.message };
      }
      return { success: true, data: retry.data };
    }
    return { success: true, data };
  } catch (networkError) {
    console.error('[Supabase] Error de red al guardar pedidos:', networkError);
    return { success: false, error: networkError.message };
  }
}
