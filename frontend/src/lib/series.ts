import { API_URL, apiFetch } from './session';

export const seriesService = {
    async createSeries(payload: Record<string, unknown>) {
        const response = await apiFetch(`${API_URL}/series`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload)
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to create recurring series');
        return data.data;
    },

    async getMySeries() {
        const response = await apiFetch(`${API_URL}/series/my-series`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to fetch series');
        return data.data;
    },

    async getSeries(id: string) {
        const response = await apiFetch(`${API_URL}/series/${id}`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to fetch series');
        return data.data;
    },

    async getSeriesInstances(seriesId: string) {
        const response = await apiFetch(`${API_URL}/series/${seriesId}/instances`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to fetch instances');
        return data.data;
    }
};
