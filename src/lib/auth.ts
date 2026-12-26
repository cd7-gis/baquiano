const TOKEN_KEY = 'baquiano_auth_token'

export function readToken(): string | null {
  if (typeof localStorage === 'undefined') return null
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function writeToken(token: string): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(TOKEN_KEY, token)
  } catch {
    // localStorage bloqueado: la sesión no persiste entre recargas.
  }
}

export function clearToken(): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.removeItem(TOKEN_KEY)
  } catch {
    // No bloqueante.
  }
}

export interface LoginCredentials {
  username: string
  password: string
}

export interface LoginResult {
  ok: boolean
  token?: string
  error?: string
}

export async function login(
  credentials: LoginCredentials,
  base: string,
): Promise<LoginResult> {
  try {
    const response = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
    })
    const body = await response.json().catch(() => null)

    if (response.status === 429) {
      return {
        ok: false,
        error: 'Demasiados intentos. Intenta de nuevo más tarde.',
      }
    }

    if (!response.ok || !body?.access_token) {
      return {
        ok: false,
        error:
          typeof body?.detail === 'string'
            ? body.detail
            : 'Usuario o contraseña incorrectos.',
      }
    }

    const token = body.access_token as string
    writeToken(token)
    return { ok: true, token }
  } catch {
    return { ok: false, error: 'No se pudo conectar con el servidor de autenticación.' }
  }
}
