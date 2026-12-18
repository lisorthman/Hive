import { API_URL, apiFetch } from './session';

export const notificationService = {
    async getNotifications() {
        const response = await apiFetch(`${API_URL}/notifications`);
        const data = await response.json();
        if (!data.success) throw new Error(data.error);
        return data.data;
    },

    async markAsRead(id: string) {
        const response = await apiFetch(`${API_URL}/notifications/${id}/read`, {
            method: 'PUT'
        });
        const data = await response.json();
        if (!data.success) throw new Error(data.error);
        return data.data;
    },

    async markAllAsRead() {
        const response = await apiFetch(`${API_URL}/notifications/read-all`, {
            method: 'PUT'
        });
        const data = await response.json();
        if (!data.success) throw new Error(data.error);
        return data.data;
    }
};
