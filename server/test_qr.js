/**
 * Minimal test: does Baileys even connect + emit a QR?
 * Run: node test_qr.js
 */
const { default: makeWASocket, useMultiFileAuthState, makeCacheableSignalKeyStore } = require('@whiskeysockets/baileys');
const path = require('path');
const fs = require('fs');
const qrcode = require('qrcode');

const TEST_DIR = path.join(__dirname, 'auth_sessions', '_test_qr');

async function main() {
    // Clean start
    if (fs.existsSync(TEST_DIR)) {
        fs.rmSync(TEST_DIR, { recursive: true, force: true });
    }
    fs.mkdirSync(TEST_DIR, { recursive: true });

    console.log('1. Loading auth state...');
    const { state, saveCreds } = await useMultiFileAuthState(TEST_DIR);

    console.log('2. Creating Baileys socket...');
    const sock = makeWASocket({
        auth: {
            creds: state.creds,
            keys: makeCacheableSignalKeyStore(state.keys, undefined),
        },
        printQRInTerminal: true, // show QR in terminal for verification
        defaultQueryTimeoutMs: 60000,
        connectTimeoutMs: 30000,
    });

    console.log('3. Waiting for connection events...');

    sock.ev.on('connection.update', async (update) => {
        console.log('4. connection.update received:', JSON.stringify({
            connection: update.connection,
            qr: update.qr ? `[QR string, ${update.qr.length} chars]` : undefined,
            lastDisconnect: update.lastDisconnect ? {
                statusCode: update.lastDisconnect?.error?.output?.statusCode,
                message: update.lastDisconnect?.error?.message,
            } : undefined,
        }));

        if (update.qr) {
            console.log('5. ✅ QR RECEIVED! Converting to data URL...');
            const dataUrl = await qrcode.toDataURL(update.qr, { width: 300 });
            console.log(`6. ✅ QR data URL created (${dataUrl.length} chars). First 100 chars:`, dataUrl.slice(0, 100));
        }

        if (update.connection === 'close') {
            console.log('7. ❌ Connection CLOSED. Error:', update.lastDisconnect?.error?.message);
            console.log('   Full error:', JSON.stringify(update.lastDisconnect?.error, null, 2)?.slice(0, 500));
            // Clean up test dir
            setTimeout(() => {
                if (fs.existsSync(TEST_DIR)) fs.rmSync(TEST_DIR, { recursive: true, force: true });
                console.log('8. Cleaned up test dir. Exiting.');
                process.exit(0);
            }, 2000);
        }

        if (update.connection === 'open') {
            console.log('7. ✅ Connection OPEN! WhatsApp connected.');
        }
    });

    sock.ev.on('creds.update', saveCreds);

    // Timeout after 30s
    setTimeout(() => {
        console.log('TIMEOUT: No QR received after 30s. Exiting.');
        if (fs.existsSync(TEST_DIR)) fs.rmSync(TEST_DIR, { recursive: true, force: true });
        process.exit(1);
    }, 30000);
}

main().catch((err) => {
    console.error('FATAL:', err);
    if (fs.existsSync(TEST_DIR)) fs.rmSync(TEST_DIR, { recursive: true, force: true });
    process.exit(1);
});
