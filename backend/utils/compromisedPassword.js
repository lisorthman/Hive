const crypto = require('node:crypto');

const isCompromisedPassword = async (
    password,
    fetchFn = globalThis.fetch
) => {
    const hash = crypto
        .createHash('sha1')
        .update(password, 'utf8')
        .digest('hex')
        .toUpperCase();

    const prefix = hash.slice(0, 5);
    const suffix = hash.slice(5);

    const response = await fetchFn(
        `https://api.pwnedpasswords.com/range/${prefix}`,
        {
            headers: {
                'Add-Padding': 'true'
            },
            signal: AbortSignal.timeout(5000)
        }
    );

    if (!response.ok) {
        throw new Error('Password screening unavailable');
    }

    const body = await response.text();
    const lines = body.trim().split(/\r?\n/);

    if (!lines.every(line => /^[A-F0-9]{35}:\d+$/i.test(line))) {
        throw new Error('Invalid password screening response');
    }

    return lines.some(line => {
        const [returnedSuffix, count] = line.split(':');

        return (
            returnedSuffix.toUpperCase() === suffix &&
            Number(count) > 0
        );
    });
};

module.exports = { isCompromisedPassword };