import { API_URL, apiFetch } from './session';

export const ngoService = {
    async getNGOProfile(ngoId: string) {
        const response = await apiFetch(`${API_URL}/ngos/${ngoId}`);
        const data = await response.json();
        if (!data.success) throw new Error(data.error);
        return data.data;
    },

    async getNGOEvents(ngoId: string) {
        const response = await apiFetch(`${API_URL}/ngos/${ngoId}/events`);
        const data = await response.json();
        if (!data.success) throw new Error(data.error);
        return data.data;
    }
};
