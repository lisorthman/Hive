export const PASSWORD_MIN_LENGTH = 15;
export const PASSWORD_MAX_BYTES = 72;

export function validatePassword(
    password: string
): string | null {

    if (!password.trim()) {
        return 'Please enter a password';
    }

    if (Array.from(password).length < PASSWORD_MIN_LENGTH) {
        return `Password must be at least ${PASSWORD_MIN_LENGTH} characters`;
    }

    if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
        return `Password must not exceed ${PASSWORD_MAX_BYTES} bytes`;
    }

    return null;
}