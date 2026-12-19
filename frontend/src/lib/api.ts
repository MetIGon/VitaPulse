export const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export function apiUrl(path: string): string {
  if (/^https?:\/\//.test(path)) return path;
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

function currentTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Moscow';
  } catch {
    return 'Europe/Moscow';
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  headers?: Record<string, string>;
};

async function parseError(response: Response): Promise<ApiError> {
  let message = `Ошибка запроса (${response.status})`;
  try {
    const text = await response.text();
    if (text) {
      try {
        const data = JSON.parse(text);
        if (data?.error) message = data.error;
        else if (data?.message) message = data.message;
      } catch {
        if (text.length < 300 && !text.startsWith('<')) message = text;
      }
    }
  } catch {
    /* ignore */
  }
  if (response.status === 413) message = 'Файл больше 10 МБ. Загрузите PDF до 10 МБ.';
  if (response.status === 502 || response.status === 503) {
    if (!message || message.startsWith('Ошибка запроса')) message = 'Сервер временно недоступен. Попробуйте ещё раз.';
  }
  return new ApiError(message, response.status);
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal, headers: extraHeaders } = options;
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Timezone': currentTimezone(),
    ...(extraHeaders || {}),
  };
  let payload: BodyInit | undefined;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let response: Response;
  try {
    response = await fetch(apiUrl(`/api${path}`), {
      method,
      credentials: 'include',
      headers,
      body: payload,
      signal,
    });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    throw new ApiError('Нет подключения к серверу. Проверьте интернет и попробуйте ещё раз.', 0);
  }

  if (!response.ok) {
    const error = await parseError(response);
    if (response.status === 401 && !path.startsWith('/auth')) {
      window.dispatchEvent(new CustomEvent('vp:unauthorized'));
    }
    throw error;
  }

  if (response.status === 204) return undefined as T;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return (await response.json()) as T;
  }
  return (await response.text()) as unknown as T;
}

async function blobRequest(path: string): Promise<{ blob: Blob; headers: Headers }> {
  let response: Response;
  try {
    response = await fetch(apiUrl(`/api${path}`), {
      method: 'GET',
      credentials: 'include',
      headers: { 'X-Timezone': currentTimezone() },
    });
  } catch {
    throw new ApiError('Нет подключения к серверу. Проверьте интернет и попробуйте ещё раз.', 0);
  }
  if (!response.ok) {
    const error = await parseError(response);
    if (response.status === 401) window.dispatchEvent(new CustomEvent('vp:unauthorized'));
    throw error;
  }
  return { blob: await response.blob(), headers: response.headers };
}

function filenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utf8?.[1]) {
    try {
      return decodeURIComponent(utf8[1]);
    } catch {
      /* ignore */
    }
  }
  const simple = /filename="?([^";]+)"?/i.exec(header);
  return simple?.[1] || fallback;
}

export const api = {
  get<T>(path: string, signal?: AbortSignal): Promise<T> {
    return request<T>(path, { method: 'GET', signal });
  },
  post<T>(path: string, body?: unknown): Promise<T> {
    return request<T>(path, { method: 'POST', body: body ?? {} });
  },
  patch<T>(path: string, body?: unknown): Promise<T> {
    return request<T>(path, { method: 'PATCH', body: body ?? {} });
  },
  delete<T>(path: string, body?: unknown): Promise<T> {
    return request<T>(path, { method: 'DELETE', body });
  },
  upload<T>(path: string, formData: FormData): Promise<T> {
    return request<T>(path, { method: 'POST', body: formData });
  },
  async blob(path: string): Promise<Blob> {
    const { blob } = await blobRequest(path);
    return blob;
  },
  async download(path: string, fallbackName: string): Promise<void> {
    const { blob, headers } = await blobRequest(path);
    const filename = filenameFromDisposition(headers.get('content-disposition'), fallbackName);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  },
  errorMessage(err: unknown): string {
    if (err instanceof ApiError) return err.message;
    if (err instanceof Error) return err.message;
    return 'Что-то пошло не так. Попробуйте ещё раз.';
  },
};
