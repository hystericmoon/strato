/**
 * Supabase REST, Auth (with automatic JWT refresh), and Storage client for MV3.
 */

const TOKEN_REFRESH_BUFFER_SEC = 60;

export function normalizeBaseUrl(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

export function sanitizeFilename(filename) {
  const clean = String(filename || 'image.jpg')
    .split(/[?#]/)[0]
    .split('/')
    .pop()
    .replace(/[^a-zA-Z0-9._-]/g, '_');
  return clean || 'image.jpg';
}

export function buildMediaStoragePath(userId, filename, timestamp = Date.now()) {
  if (!userId) {
    throw new Error('Cannot build media path without authenticated user_id.');
  }
  return `${userId}/${timestamp}-${sanitizeFilename(filename)}`;
}

export async function signInWithPassword({ supabaseUrl, supabaseAnonKey, email, password, fetchImpl = fetch }) {
  const baseUrl = normalizeBaseUrl(supabaseUrl);
  if (!baseUrl || !supabaseAnonKey) {
    throw new Error('Supabase URL and Anon Key are required.');
  }

  const res = await fetchImpl(`${baseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: supabaseAnonKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error_description || data.msg || data.message || `Sign-in failed (${res.status})`);
  }

  const nowSec = Math.floor(Date.now() / 1000);
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: data.expires_at || nowSec + (data.expires_in || 3600),
    token_type: data.token_type || 'bearer',
    user: {
      id: data.user?.id,
      email: data.user?.email || email,
    },
  };
}

export async function refreshSessionToken({ supabaseUrl, supabaseAnonKey, refreshToken, fetchImpl = fetch }) {
  const baseUrl = normalizeBaseUrl(supabaseUrl);
  if (!baseUrl || !supabaseAnonKey || !refreshToken) {
    throw new Error('Missing Supabase credentials or refresh_token.');
  }

  const res = await fetchImpl(`${baseUrl}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: {
      apikey: supabaseAnonKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error_description || data.msg || data.message || `Token refresh failed (${res.status})`);
  }

  const nowSec = Math.floor(Date.now() / 1000);
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token || refreshToken,
    expires_at: data.expires_at || nowSec + (data.expires_in || 3600),
    token_type: data.token_type || 'bearer',
    user: {
      id: data.user?.id,
      email: data.user?.email,
    },
  };
}

export function createSupabaseClient(storage, fetchImpl = fetch) {
  async function getValidSession(forceRefresh = false) {
    const config = await storage.getConfig();
    const session = await storage.getSession();

    if (!config.supabaseUrl || !config.supabaseAnonKey) {
      throw new Error('Configure Supabase URL and Anon Key in Extension Options first.');
    }
    if (!session?.access_token || !session?.refresh_token) {
      throw new Error('Sign in with your Supabase account in Extension Options first.');
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const isExpiring = !session.expires_at || session.expires_at - nowSec <= TOKEN_REFRESH_BUFFER_SEC;

    if (forceRefresh || isExpiring) {
      const refreshed = await refreshSessionToken({
        supabaseUrl: config.supabaseUrl,
        supabaseAnonKey: config.supabaseAnonKey,
        refreshToken: session.refresh_token,
        fetchImpl,
      });
      const merged = {
        ...refreshed,
        user: {
          id: refreshed.user?.id || session.user?.id,
          email: refreshed.user?.email || session.user?.email,
        },
      };
      await storage.setSession(merged);
      return { config, session: merged };
    }

    return { config, session };
  }

  async function authedRequest(path, options = {}, retried = false) {
    const { config, session } = await getValidSession(false);
    const baseUrl = normalizeBaseUrl(config.supabaseUrl);
    const headers = {
      apikey: config.supabaseAnonKey,
      Authorization: `Bearer ${session.access_token}`,
      ...(options.headers || {}),
    };

    const res = await fetchImpl(`${baseUrl}${path}`, {
      ...options,
      headers,
    });

    if (res.status === 401 && !retried) {
      await getValidSession(true);
      return authedRequest(path, options, true);
    }

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Supabase API ${res.status}: ${errBody || res.statusText}`);
    }

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      return res.json();
    }
    return res.text();
  }

  async function fetchCollections(sinceIso = null) {
    const params = new URLSearchParams({
      select: '*',
      order: 'created_at.asc',
    });
    if (sinceIso) {
      params.append('updated_at', `gt.${sinceIso}`);
    }
    return authedRequest(`/rest/v1/collections?${params.toString()}`, { method: 'GET' });
  }

  async function fetchLinkItems(sinceIso = null) {
    const params = new URLSearchParams({
      select: '*',
      type: 'eq.link',
      order: 'updated_at.asc',
    });
    if (sinceIso) {
      params.append('updated_at', `gt.${sinceIso}`);
    }
    return authedRequest(`/rest/v1/items?${params.toString()}`, { method: 'GET' });
  }

  async function fetchAllItems() {
    const params = new URLSearchParams({
      select: '*',
      order: 'updated_at.desc',
    });
    return authedRequest(`/rest/v1/items?${params.toString()}`, { method: 'GET' });
  }

  /**
   * @param {{ name: string, parent_id?: string | null }} params
   */
  async function createCollection({ name, parent_id = null }) {
    const { session } = await getValidSession(false);
    const rows = await authedRequest('/rest/v1/collections', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        user_id: session.user.id,
        name,
        parent_id,
      }),
    });
    return Array.isArray(rows) ? rows[0] : rows;
  }

  async function updateCollection(id, patch) {
    const rows = await authedRequest(`/rest/v1/collections?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify(patch),
    });
    return Array.isArray(rows) ? rows[0] : rows;
  }

  async function createItem(payload) {
    const { session } = await getValidSession(false);
    const rows = await authedRequest('/rest/v1/items', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        user_id: session.user.id,
        ...payload,
      }),
    });
    return Array.isArray(rows) ? rows[0] : rows;
  }

  async function updateItem(id, patch) {
    const rows = await authedRequest(`/rest/v1/items?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify(patch),
    });
    return Array.isArray(rows) ? rows[0] : rows;
  }

  async function uploadMedia({ blob, filename, contentType = 'image/webp' }) {
    const { config, session } = await getValidSession(false);
    const storagePath = buildMediaStoragePath(session.user.id, filename);

    await authedRequest(`/storage/v1/object/media/${storagePath}`, {
      method: 'POST',
      headers: {
        'Content-Type': contentType,
        'x-upsert': 'false',
      },
      body: blob,
    });

    const baseUrl = normalizeBaseUrl(config.supabaseUrl);
    return {
      path: storagePath,
      publicUrl: `${baseUrl}/storage/v1/object/public/media/${storagePath}`,
    };
  }

  return {
    getValidSession,
    fetchCollections,
    fetchLinkItems,
    fetchAllItems,
    createCollection,
    updateCollection,
    createItem,
    updateItem,
    uploadMedia,
  };
}
