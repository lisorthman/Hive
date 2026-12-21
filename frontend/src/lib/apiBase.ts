import { API_URL } from './auth';

/** Origin for static uploads (no /api suffix). */
export const API_ORIGIN = API_URL.replace(/\/api\/?$/, '');

export function resolveUploadUrl(url: string): string {
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
    if (trimmed.startsWith('/uploads/') || trimmed.startsWith('uploads/')) {
        return `${API_ORIGIN}${trimmed.startsWith('/') ? trimmed : `/${trimmed}`}`;
    }
    return '';
}
