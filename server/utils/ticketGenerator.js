/**
 * Ticket Number Generator
 *
 * Format: [CHANNEL_PREFIX]-[YYMMDD]-[XXXXX]
 * Example: WA1-260419-A8F2K
 *
 * Uses crypto.randomBytes for collision-resistant 5-char suffix.
 * Charset excludes confusing characters: 0, O, 1, I
 * 28 chars ^ 5 positions = 17,210,368 combinations per day per prefix.
 */
const crypto = require('crypto');

// Safe charset: uppercase + digits minus 0, O, 1, I
const CHARSET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 31 chars
const SUFFIX_LENGTH = 5;

/**
 * Generate a collision-resistant ticket number.
 *
 * @param {string} channelPrefix - e.g. "WA1", "TG", "IG"
 * @returns {string} e.g. "WA1-260419-A8F2K"
 */
function generateTicketNumber(channelPrefix = 'WA') {
    const now = new Date();
    const yy = String(now.getFullYear()).slice(-2);
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const datePart = `${yy}${mm}${dd}`;

    // Generate 5 random characters from CHARSET using crypto
    const bytes = crypto.randomBytes(SUFFIX_LENGTH);
    let suffix = '';
    for (let i = 0; i < SUFFIX_LENGTH; i++) {
        suffix += CHARSET[bytes[i] % CHARSET.length];
    }

    return `${channelPrefix}-${datePart}-${suffix}`;
}

/**
 * Derive a channel prefix from a Session name.
 * Cleans the name to a short alphanumeric uppercase prefix.
 *
 * Examples:
 *   "WhatsApp Business 1" → "WA1"
 *   "CS Team" → "CST"
 *   "wa_abc123def456" → "WA"
 *   "My Channel" → "MC"
 *
 * @param {string} sessionName
 * @returns {string}
 */
function deriveChannelPrefix(sessionName) {
    if (!sessionName) return 'WA';

    const name = sessionName.trim();

    // If it looks like a generated session ID (wa_hex), just use "WA"
    if (/^wa_[a-f0-9]+$/i.test(name)) return 'WA';

    // Try to build an acronym from words
    const words = name.replace(/[^a-zA-Z0-9\s]/g, '').split(/\s+/).filter(Boolean);

    if (words.length >= 2) {
        // Take first letter of each word, max 4 chars
        const acronym = words
            .map(w => w[0].toUpperCase())
            .join('')
            .slice(0, 4);
        return acronym;
    }

    // Single word — take first 3 uppercase chars
    const single = words[0] || 'WA';
    return single.slice(0, 3).toUpperCase();
}

module.exports = { generateTicketNumber, deriveChannelPrefix };
