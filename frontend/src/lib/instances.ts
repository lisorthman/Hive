import { API_URL, apiFetch } from './session';

export const instanceService = {
    async getInstance(id: string) {
        const response = await apiFetch(`${API_URL}/instances/${id}`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to fetch mission date');
        return data.data;
    },

    async getParticipation(id: string) {
        const response = await apiFetch(`${API_URL}/instances/${id}/participation`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to fetch participation');
        return data.data;
    },

    async joinInstance(id: string, shiftSlotId?: string) {
        const response = await apiFetch(`${API_URL}/instances/${id}/join`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(shiftSlotId ? { shiftSlotId } : {})
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to RSVP');
        return data;
    },

    async leaveInstance(id: string, shiftSlotId?: string) {
        const response = await apiFetch(`${API_URL}/instances/${id}/leave`, {
            method: 'DELETE',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(shiftSlotId ? { shiftSlotId } : {})
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to cancel RSVP');
        return data;
    }
};
