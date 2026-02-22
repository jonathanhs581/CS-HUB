/**
 * Diagnostic: Log ALL Baileys events to discover which ones fire.
 * This connects using an existing auth session to see what events arrive.
 * Usage: node test_events.js <session_dir_name>
 */
const { default: makeWASocket, useMultiFileAuthState, makeCacheableSignalKeyStore } = require('@whiskeysockets/baileys');
const path = require('path');
const fs = require('fs');

const AUTH_DIR = path.join(__dirname, 'auth_sessions');

async function main() {
    // Find first session dir
    const dirs = fs.readdirSync(AUTH_DIR).filter(d => {
        const p = path.join(AUTH_DIR, d);
        return fs.statSync(p).isDirectory() && !d.startsWith('_test');
    });

    if (dirs.length === 0) {
        console.log('No auth sessions found. Create a session first.');
        process.exit(1);
    }

    const sessionDir = path.join(AUTH_DIR, dirs[0]);
    console.log(`Using session: ${dirs[0]}`);
    console.log(`Auth dir: ${sessionDir}`);

    const { state, saveCreds } = await useMultiFileAuthState(sessionDir);

    const sock = makeWASocket({
        auth: {
            creds: state.creds,
            keys: makeCacheableSignalKeyStore(state.keys, undefined),
        },
        printQRInTerminal: false,
        connectTimeoutMs: 30000,
        logger: {
            level: 'warn',
            info: () => { }, debug: () => { }, trace: () => { },
            warn: (msg) => console.log('WARN:', typeof msg === 'string' ? msg : JSON.stringify(msg).slice(0, 150)),
            error: (msg) => console.log('ERROR:', typeof msg === 'string' ? msg : JSON.stringify(msg).slice(0, 150)),
            child: function () { return this; },
        },
    });

    // Listen to ALL events
    const eventsReceived = new Set();

    const allEvents = [
        'connection.update',
        'creds.update',
        'messaging-history.set',
        'chats.upsert',
        'chats.update',
        'chats.delete',
        'chats.set',
        'contacts.upsert',
        'contacts.update',
        'contacts.set',
        'messages.upsert',
        'messages.update',
        'messages.delete',
        'messages.set',
        'messages.reaction',
        'message-receipt.update',
        'groups.upsert',
        'groups.update',
        'group-participants.update',
        'presence.update',
        'blocklist.set',
        'blocklist.update',
        'labels.edit',
        'labels.association',
    ];

    for (const eventName of allEvents) {
        sock.ev.on(eventName, (data) => {
            if (!eventsReceived.has(eventName)) {
                eventsReceived.add(eventName);
            }

            if (eventName === 'connection.update') {
                console.log(`\n📡 [${eventName}]`, JSON.stringify(data));
                return;
            }
            if (eventName === 'creds.update') return; // noisy

            // Log the event with data summary
            let summary = '';
            if (Array.isArray(data)) {
                summary = `Array[${data.length}]`;
                if (data.length > 0 && data.length <= 3) {
                    summary += ': ' + data.map(d => JSON.stringify(d).slice(0, 100)).join(' | ');
                } else if (data.length > 3) {
                    summary += ` first: ${JSON.stringify(data[0]).slice(0, 150)}`;
                }
            } else if (typeof data === 'object' && data !== null) {
                const keys = Object.keys(data);
                summary = `{${keys.join(', ')}}`;
                for (const key of keys) {
                    const val = data[key];
                    if (Array.isArray(val)) {
                        summary += ` ${key}:Array[${val.length}]`;
                    }
                }
                // For messaging-history.set, show more detail
                if (eventName === 'messaging-history.set') {
                    if (data.chats) summary += `\n  Chats[${data.chats.length}]: ${JSON.stringify(data.chats.slice(0, 2)).slice(0, 300)}`;
                    if (data.contacts) summary += `\n  Contacts[${data.contacts.length}]: ${JSON.stringify(data.contacts.slice(0, 2)).slice(0, 300)}`;
                    if (data.messages) summary += `\n  Messages[${data.messages.length}]: ${JSON.stringify(data.messages.slice(0, 1)).slice(0, 300)}`;
                }
            } else {
                summary = String(data).slice(0, 200);
            }

            console.log(`\n🔔 [${eventName}] ${summary}`);
        });
    }

    // After 30 seconds, print summary
    setTimeout(() => {
        console.log('\n\n========== EVENTS SUMMARY ==========');
        console.log('Events received:', [...eventsReceived].join(', '));
        console.log('Events NOT received:', allEvents.filter(e => !eventsReceived.has(e)).join(', '));
        console.log('====================================\n');
        process.exit(0);
    }, 30000);

    sock.ev.on('creds.update', saveCreds);
}

main().catch(console.error);
