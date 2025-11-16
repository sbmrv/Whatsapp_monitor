require('dotenv').config();
const { Client: WhatsAppClient, LocalAuth } = require('whatsapp-web.js');
const { TelegramClient } = require('telegram');
const { StringSession } = require('telegram/sessions');
const { NewMessage } = require('telegram/events');
const qrcode = require('qrcode-terminal');
const axios = require('axios');
const input = require('input');
// At the top of your wboth-monitor.js file
const express = require('express');
const app = express();

// Use the PORT environment variable provided by Render, with a fallback
const PORT = process.env.PORT || 10000;
const HOST = '0.0.0.0'; // Essential for Render

// Optional: Add a simple health check route for Render
app.get('/', (req, res) => {
  res.status(200).send('Bot is running!');
});

// Start the Express server
app.listen(PORT, HOST, () => {
    console.log(`✅ Web Server running on http://${HOST}:${PORT}`);
    // *** Place your main WhatsApp bot initialization code here ***
    // Example: client.initialize(); 
});
// ========== CONFIGURATION ==========
const CONFIG = {
    CONVERT_LINKS_IN_SCRIPT : true, // Set to true to convert in script, false to convert in n8n

    MONITORED_GROUPS : [
        // Add your group IDs here
        '917083297956-1574927931@g.us',
        // '120363404108115304@g.us',
        '120363401378494985@g.us',
    ],
    
    // Telegram Channels/Groups to Monitor
    TELEGRAM_CHANNELS: [
        '@TrickXpert',
        '@lootalertsofficial',
        '@ShoppersQuest',
        '@dailydeaI'
        // -1001234567890,
    ],
};

// ========== GLOBAL CLIENTS ==========
let whatsappClient;
let telegramClient;

// ========== UTILITY FUNCTIONS ==========
function hasLinks(text) {
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    return urlRegex.test(text);
}

async function convertToAffiliateLink(messageText) {
    if (!CONFIG.CONVERT_LINKS_IN_SCRIPT || !hasLinks(messageText)) {
        return messageText;
    }
    
    try {
        console.log(`🔗 Converting affiliate links...`);
        const response = await axios.post(
            'https://ekaro-api.affiliaters.in/api/converter/public',
            {
                deal: messageText,
                convert_option: 'convert_only'
            },
            {
                headers: {
                    'Authorization': `Bearer ${process.env.EKARO_API_TOKEN}`,
                    'Content-Type': 'application/json'
                },
                timeout: 15000
            }
        );
        console.log( `✅ Links converted` );
        return response.data?.data || messageText;
    } catch (error) {
        console.error('⚠️ Failed to convert affiliate link:', error.message);
        return messageText;
    }
}

async function sendToN8N(data) {
    try {
        console.log(`🚀 Sending to n8n...`);
        const response = await axios.post(process.env.N8N_WEBHOOK_URL, data, {
            timeout: 30000,
            headers: { 'Content-Type': 'application/json' }
        });
        console.log(`✅ Successfully sent to n8n! Status: ${response.status}`);
        console.log(`   Preview: ${data.messageBody.substring(0, 80)}...\n`);
        return true;
    } catch (error) {
        console.error('❌ Failed to send to n8n:');
        if (error.response) {
            console.error(`   Status: ${error.response.status}`);
            console.error(`   Message: ${error.response.data?.message || error.message}`);
            console.error(`   Hint: ${error.response.data?.hint || 'Check if workflow is active'}`);
        } else if (error.request) {
            console.error('   No response from n8n');
            console.error('   Check if n8n is running and URL is correct');
        } else {
            console.error(`   ${error.message}`);
        }
        console.error('');
        return false;
    }
}

// ========== WHATSAPP SETUP ==========
async function initializeWhatsApp() {
    console.log('📱 Initializing WhatsApp...');
    
    whatsappClient = new WhatsAppClient({
        authStrategy: new LocalAuth(),
        puppeteer: {
            headless: true,
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        }
    });

    whatsappClient.on('qr', (qr) => {
        console.log('📱 Scan this QR code with WhatsApp:');
        qrcode.generate(qr, { small: true });
    });

    whatsappClient.on('ready', async () => {
        console.log('✅ WhatsApp Client is ready!');
        
        const chats = await whatsappClient.getChats();
        const groups = chats.filter(chat => chat.isGroup);
        
        console.log('\n📋 WhatsApp Groups Available:');
        groups.forEach((group, index) => {
            console.log(`${index + 1}. ${group.name}`);
            console.log(`   ID: ${group.id._serialized}`);
        });
        
        if (CONFIG.MONITORED_GROUPS.length === 0) {
            console.log('⚠️ No WhatsApp groups are being monitored!');
            console.log('📝 Add group IDs to MONITORED_GROUPS array\n');
        } else {
            console.log(`👀 Monitoring ${CONFIG.MONITORED_GROUPS.length} WhatsApp groups\n`);
        }
    });

    whatsappClient.on('authenticated', () => {
        console.log('🔐 WhatsApp authenticated successfully');
    });

    whatsappClient.on('message', async (message) => {
        try {
            const chat = await message.getChat();
            
            if (chat.isGroup && CONFIG.MONITORED_GROUPS.includes(chat.id._serialized)) {
                const contact = await message.getContact();
                
                console.log(`📨 [WhatsApp] New message from: ${chat.name}`);
                console.log(`   Sender: ${contact.pushname || contact.number}`);
                
                let messageBody = message.body;
                
                // Convert links if enabled in script
                if (CONFIG.CONVERT_LINKS_IN_SCRIPT) {
                    messageBody = await convertToAffiliateLink(messageBody);
                }
                
                const messageData = {
                    source: 'whatsapp',
                    groupName: chat.name,
                    groupId: chat.id._serialized,
                    senderName: contact.pushname || contact.number,
                    senderNumber: contact.number,
                    messageBody: messageBody,
                    messageType: message.type,
                    timestamp: message.timestamp,
                    hasMedia: message.hasMedia
                };

                // Download media if present
                if (message.hasMedia) {
                    console.log(`📎 Downloading media...`);
                    try {
                        const media = await message.downloadMedia();
                        messageData.media = {
                            mimetype: media.mimetype,
                            data: media.data,
                            filename: media.filename
                        };
                        console.log(`✅ Media downloaded: ${media.mimetype}`);
                    } catch (mediaError) {
                        console.error(`⚠️ Failed to download media: ${mediaError.message}`);
                    }
                }

                // Send to n8n webhook
                await sendToN8N(messageData);
            }
        } catch (error) {
            console.error('❌ [WhatsApp] Error processing message:', error.message);
        }
    });

    whatsappClient.on('disconnected', (reason) => {
        console.log('⚠️ WhatsApp disconnected:', reason);
        console.log('🔄 Reconnecting in 5 seconds...');
        setTimeout(() => initializeWhatsApp(), 5000);
    });

    await whatsappClient.initialize();
}

// ========== TELEGRAM SETUP ==========
async function initializeTelegram() {
    console.log('📱 Initializing Telegram...');
    
    const stringSession = new StringSession(process.env.TELEGRAM_SESSION_STRING1);
    
    telegramClient = new TelegramClient(
        stringSession,
        parseInt(process.env.TELEGRAM_API_ID1), // FIX: Convert to Number
        process.env.TELEGRAM_API_HASH1,
        { connectionRetries: 5 }
    );

    await telegramClient.start({
        phoneNumber: async () => await input.text('📱 Enter your phone number: '),
        password: async () => await input.text('🔐 Enter 2FA password (if any): '),
        phoneCode: async () => await input.text('📲 Enter the code: '),
        onError: (err) => console.error('❌ Error:', err),
    });

    console.log('✅ Telegram Client is ready!');
    
    if (!process.env.TELEGRAM_SESSION_STRING1) {
        console.log('\n📝 IMPORTANT: Save this session string in your config:');
        console.log(telegramClient.session.save());
        console.log('');
    }

    // List available channels
    try {
        const dialogs = await telegramClient.getDialogs({ limit: 100 });
        const channels = dialogs.filter(d => d.isChannel);
        
        console.log('\n📋 Telegram Channels Available:');
        channels.forEach((channel, index) => {
            console.log(`${index + 1}. ${channel.title}`);
            console.log(`   Username: ${channel.entity.username ? '@' + channel.entity.username : 'N/A'}`);
            console.log(`   ID: ${channel.id}`);
        });
        
        if (CONFIG.TELEGRAM_CHANNELS.length === 0) {
            console.log('⚠️ No Telegram channels are being monitored!');
            console.log('📝 Add channel usernames/IDs to TELEGRAM_CHANNELS array\n');
        } else {
            console.log(`👀 Monitoring ${CONFIG.TELEGRAM_CHANNELS.length} Telegram channels\n`);
        }
    } catch (error) {
        console.error('⚠️ Could not list channels:', error.message);
    }

    // Handle new messages from monitored channels
    telegramClient.addEventHandler(async (event) => {
        try {
            const message = event.message;
            const chat = await message.getChat();
            
            const chatUsername = chat.username ? `@${chat.username}` : null;
            const chatId = chat.id?.value || chat.id;
            
            const isMonitored = CONFIG.TELEGRAM_CHANNELS.some(channel => {
                if (typeof channel === 'string') {
                    return channel === chatUsername;
                }
                return channel === chatId || channel === -chatId;
            });

            if (isMonitored) {
                const sender = await message.getSender();
                
                console.log(`📨 [Telegram] New message from: ${chat.title || chatUsername}`);
                console.log(`   Sender: ${sender?.firstName || 'Channel'}`);
                
                let messageText = message.text || '';
                
                // Convert links if enabled in script
                if (CONFIG.CONVERT_LINKS_IN_SCRIPT && hasLinks(messageText)) {
                    messageText = await convertToAffiliateLink(messageText);
                }
                
// ========== TELEGRAM SETUP (Modified Section) ==========

// ... inside telegramClient.addEventHandler(async (event) => {
// ...

// Helper function to safely convert BigInt to string
const safeString = (value) => {
    if (value === null || value === undefined) return null;
    if (typeof value === 'bigint') {
        return value.toString(); // Convert BigInt to String
    }
    // Handle standard Numbers which might also be present
    if (typeof value === 'object' && value.value && typeof value.value === 'bigint') {
        return value.value.toString(); // For objects like Long or BigInt wrapped in a value property
    }
    return value;
};

// ... inside the 'if (isMonitored)' block
const chatId = chat.id; // chat.id is usually a Long/BigInt object

// ...
const messageData = {
    source: 'telegram',
    channelName: chat.title,
    channelUsername: chatUsername,
    // **********************************************
    // FIX: Convert BigInt IDs to String
    channelId: safeString(chatId), 
    senderName: sender?.firstName || 'Channel',
    senderId: safeString(sender?.id),
    // **********************************************
    messageBody: messageText,
    messageId: message.id, // message.id is typically a regular number
    timestamp: message.date,
    hasMedia: !!message.media,
    mediaType: message.media?.className || null
};

// ...

                // Handle media
                if (message.media) {
                    console.log(`📎 Downloading media: ${message.media.className}`);
                    try {
                        const buffer = await telegramClient.downloadMedia(message.media);
                        if (buffer) {
                            messageData.media = {
                                data: buffer.toString('base64'),
                                type: message.media.className,
                                caption: message.message || ''
                            };
                            console.log(`✅ Media downloaded`);
                        }
                    } catch (mediaError) {
                        console.error(`⚠️ Failed to download media: ${mediaError.message}`);
                    }
                }

                // Send to n8n webhook
                await sendToN8N(messageData);
            }
        } catch (error) {
            console.error('❌ [Telegram] Error processing message:', error.message);
        }
    }, new NewMessage({}));
}

// ========== MAIN ==========
(async () => {
    console.log('🚀 Starting Unified WhatsApp & Telegram Tracker\n');
    console.log('='.repeat(50));
    console.log(`📡 Webhook URL: ${process.env.N8N_WEBHOOK_URL}`);
    console.log(`🔗 Link Conversion: ${CONFIG.CONVERT_LINKS_IN_SCRIPT ? 'Script' : 'n8n'}`);
    console.log('='.repeat(50) + '\n');
    
    try {
        // Start both clients
            await initializeTelegram(),
            await initializeWhatsApp()
        
        console.log('='.repeat(50));
        console.log('✅ All systems running!');
        console.log('📨 Tracking WhatsApp & Telegram messages');
        console.log('📤 Sending to n8n for Telegram posting');
        console.log('\nPress Ctrl+C to stop.\n');
        
    } catch (error) {
        console.error('❌ Startup failed:', error);
        process.exit(1);
    }
})();

// Graceful shutdown
process.on('SIGINT', async () => {
    console.log('\n⏹️ Shutting down gracefully...');
    
    if (whatsappClient) {
        await whatsappClient.destroy();
    }
    if (telegramClient) {
        await telegramClient.disconnect();
    }
    
    console.log('👋 Goodbye!');
    process.exit(0);
});