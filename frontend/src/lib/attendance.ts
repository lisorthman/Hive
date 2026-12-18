import { API_URL, apiFetch } from './session';

export const attendanceService = {
    async getEventAttendance(eventId: string) {
        try {
            const response = await apiFetch(`${API_URL}/attendance/event/${eventId}`);
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Failed to fetch attendance');
            return data.data;
        } catch (error) {
            console.error('Error fetching event attendance:', error);
            throw error;
        }
    },

    async updateAttendanceManual(eventId: string, records: Array<{ volunteerId: string; status: string; hoursWorked: number }>) {
        try {
            const response = await apiFetch(`${API_URL}/attendance/event/${eventId}/manual`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ records })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Failed to update attendance');
            return data.data;
        } catch (error) {
            console.error('Error updating attendance manually:', error);
            throw error;
        }
    },

    async generateCheckInCode(eventId: string) {
        try {
            const response = await apiFetch(`${API_URL}/attendance/event/${eventId}/code`, {
                method: 'PUT'
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Failed to generate check-in code');
            return data.code;
        } catch (error) {
            console.error('Error generating check-in code:', error);
            throw error;
        }
    },

    async getMyAttendanceStatus(eventId: string) {
        const response = await apiFetch(`${API_URL}/attendance/event/${eventId}/my-status`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to fetch attendance status');
        return data.data;
    },

    async checkInVolunteer(eventId: string, code: string) {
        try {
            const response = await apiFetch(`${API_URL}/attendance/event/${eventId}/check-in`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ code })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Failed to check-in');
            return data.data;
        } catch (error) {
            console.error('Error checking in volunteer:', error);
            throw error;
        }
    },

    async rapidCheckIn(eventId: string) {
        const response = await apiFetch(`${API_URL}/attendance/event/${eventId}/rapid-check-in`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            }
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Rapid check-in failed');
        return data.data;
    },

    async getVolunteerStats() {
        try {
            const response = await apiFetch(`${API_URL}/attendance/my-stats`);
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Failed to fetch stats');
            return data.data;
        } catch (error) {
            console.error('Error fetching volunteer stats:', error);
            throw error;
        }
    },

    async getLeaderboard() {
        try {
            const response = await apiFetch(`${API_URL}/attendance/leaderboard`);
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Failed to fetch leaderboard');
            return data.data;
        } catch (error) {
            console.error('Error fetching leaderboard:', error);
            throw error;
        }
    },

    async getVolunteerSummaryForOrg(volunteerId: string) {
        const response = await apiFetch(`${API_URL}/attendance/volunteer/${volunteerId}/summary`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to fetch volunteer summary');
        return data.data;
    }
};
