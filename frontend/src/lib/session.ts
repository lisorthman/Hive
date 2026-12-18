export const API_URL = '/api';

export async function apiFetch(url: string, options: RequestInit = {}) {
    const headers = new Headers(options.headers);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(options.method || 'GET')) {
        const csrf = document.cookie.split('; ').find(part => part.startsWith('__Host-hive_csrf='));
        if (csrf) headers.set('X-CSRF-Token', csrf.slice('__Host-hive_csrf='.length));
    }
    const response = await fetch(url, { ...options, headers, credentials: 'same-origin' });
    if (response.status === 401 && url !== API_URL + '/auth/login' && localStorage.getItem('user')) {
        localStorage.removeItem('user');
        if (window.location.pathname !== '/login') window.location.replace('/login');
    }
    return response;
}
