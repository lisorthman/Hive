import { API_URL, apiFetch } from './session';

export const adminService = {
    /**
     * Open an NGO verification document (admin only).
     * The PDF is fetched with the admin's session cookie and shown from a temporary blob URL,
     * so there is no public link to the file.
     */
    async openNgoDocument(ngoId: string) {
        // Open the tab during the click so pop-up blockers allow it.
        const tab = window.open('', '_blank');
        try {
            const response = await apiFetch(`${API_URL}/admin/ngos/${encodeURIComponent(ngoId)}/document`);
            if (!response.ok) {
                let message = 'Could not open document';
                try {
                    const data = await response.json();
                    if (data?.error) message = data.error;
                } catch { /* response was not JSON */ }
                throw new Error(message);
            }
            const blob = await response.blob();
            const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
            if (tab) tab.location.href = url;
            else window.open(url, '_blank', 'noopener');
            setTimeout(() => URL.revokeObjectURL(url), 60_000);
        } catch (err) {
            tab?.close();
            throw err;
        }
    },

    async getStats() {
        const response = await apiFetch(`${API_URL}/admin/stats`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        return data.data;
    },

    async getUsers(role?: string) {
        const query = role ? `?role=${role}` : '';
        const response = await apiFetch(`${API_URL}/admin/users${query}`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        return data.data;
    },

    async getNGOs(status?: string) {
        const query = status ? `?status=${status}` : '';
        const response = await apiFetch(`${API_URL}/admin/ngos${query}`);

        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        return data.data;
    },

    async updateNGOStatus(id: string, status: 'verified' | 'rejected' | 'pending') {
        const response = await apiFetch(`${API_URL}/admin/ngo-status/${id}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ status })
        });

        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        return data.data;
    },

    async updateUserAccountStatus(id: string, status: 'active' | 'suspended') {
        const response = await apiFetch(`${API_URL}/admin/users/${id}/account-status`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ status })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        return data.data;
    },

    async removeUser(id: string) {
        const response = await apiFetch(`${API_URL}/admin/users/${id}`, {
            method: 'DELETE'
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        return data.data;
    },

    async getAuditLogs(limit = 50) {
        const response = await apiFetch(`${API_URL}/admin/audit-logs?limit=${limit}`);

        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        return data.data;
    },

    async getOpenImpactReports() {
        const response = await apiFetch(`${API_URL}/impact-posts/reports/open`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        return data.data;
    },

    async resolveImpactReport(id: string, status: 'resolved' | 'dismissed') {
        const response = await apiFetch(`${API_URL}/impact-posts/reports/${id}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ status })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        return data.data;
    }
};
