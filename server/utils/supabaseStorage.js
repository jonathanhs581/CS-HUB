const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const supabaseUrl = process.env.SUPABASE_PROJECT_URL;
const supabaseKey = process.env.SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
    console.warn('[Supabase Storage] Missing SUPABASE_PROJECT_URL or SUPABASE_ANON_KEY in .env!');
}

const supabase = createClient(supabaseUrl || 'https://placeholder.supabase.co', supabaseKey || 'placeholder');

/**
 * Uploads media to Supabase public bucket 'whatsapp-media'.
 * @param {Buffer} buffer - The media file buffer.
 * @param {string} fileName - The desired file name.
 * @param {string} mimeType - The MIME type of the file.
 * @returns {Promise<string>} The public URL of the uploaded media.
 */
async function uploadMedia(buffer, fileName, mimeType) {
    if (!supabaseUrl || !supabaseKey) {
        throw new Error('Supabase credentials not configured in .env');
    }

    const { data, error } = await supabase.storage
        .from('whatsapp-media')
        .upload(fileName, buffer, {
            contentType: mimeType,
            upsert: false // Don't overwrite by default (since we use random prefixes)
        });

    if (error) {
        throw new Error(`Supabase upload failed: ${error.message}`);
    }

    const { data: publicData } = supabase.storage
        .from('whatsapp-media')
        .getPublicUrl(fileName);

    console.log("UPLOAD SUCCESS:", publicData.publicUrl);
    return publicData.publicUrl;
}

module.exports = {
    supabase,
    uploadMedia
};
