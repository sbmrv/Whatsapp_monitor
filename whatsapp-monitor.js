// const { Client, LocalAuth } = require('whatsapp-web.js');
// const qrcode = require('qrcode-terminal');
// const axios = require('axios');

// // Initialize WhatsApp client
// const client = new Client({
//     authStrategy: new LocalAuth(),
//     puppeteer: {
//         headless: true,
//         args: ['--no-sandbox', '--disable-setuid-sandbox']
//     }
// });

// // n8n webhook URL
// // const N8N_WEBHOOK_URL = 'https://your-n8n-instance.com/webhook/whatsapp-to-telegram';
// const N8N_WEBHOOK_URL = 'http://localhost:5678/webhook-test/whatsapp-to-telegram'; //testing webhook url
// // const N8N_WEBHOOK_URL = 'http://localhost:5678/webhook/whatsapp-to-telegram'; //production url *


// // WhatsApp groups to monitor (get group IDs after login)
// const MONITORED_GROUPS = [
//     '120363401378494985@g.us',  // Replace with actual group IDs
//     // '0987654321-0987654321@g.us'
// ];

// // QR Code for first-time authentication
// client.on('qr', (qr) => {
//     console.log('Scan this QR code with WhatsApp:');
//     qrcode.generate(qr, { small: true });
// });

// client.on('ready', () => {
//     console.log('WhatsApp Client is ready!');
//     console.log('Monitoring groups for messages...');
// });

// client.on('authenticated', () => {
//     console.log('Authenticated successfully');
// });

// // Listen for messages
// client.on('message', async (message) => {
//     try {
//         const chat = await message.getChat();
        
//         // Check if message is from monitored group
//         if (chat.isGroup && MONITORED_GROUPS.includes(chat.id._serialized)) {
//             const contact = await message.getContact();
            
//             // Prepare message data
//             const messageData = {
//                 groupName: chat.name,
//                 groupId: chat.id._serialized,
//                 senderName: contact.pushname || contact.number,
//                 senderNumber: contact.number,
//                 messageBody: message.body,
//                 messageType: message.type,
//                 timestamp: message.timestamp,
//                 hasMedia: message.hasMedia
//             };
//             // Download media if present
//             if (message.hasMedia) {
//                 const media = await message.downloadMedia();
//                 messageData.media = {
//                     mimetype: media.mimetype,
//                     data: media.data,
//                     filename: media.filename
//                 };
//             }
//             console.log(messageData, "with media msg")

//             // // Send to n8n webhook
//             await axios.post(N8N_WEBHOOK_URL, messageData);
//             console.log(`Message forwarded from ${chat.name}: ${message.body.substring(0, 50)}...`);
//         }
//     } catch (error) {
//         console.error('Error processing message:', error);
//     }
// });

// client.on('disconnected', (reason) => {
//     console.log('Client was disconnected:', reason);
// });

// // Initialize client
// client.initialize();

// // Get all chats and their IDs (run once to find group IDs)
// client.on('ready', async () => {
//     const chats = await client.getChats();
//     console.log('\n=== Available Groups ===');
//     chats.filter(chat => chat.isGroup).forEach(chat => {
//         console.log(`Group: ${chat.name}`);
//         console.log(`ID: ${chat.id._serialized}\n`);
//     });
// });



const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const axios = require('axios');

// Configuration
// const N8N_WEBHOOK_URL = 'http://localhost:5678/webhook-test/whatsapp-to-telegram'; //testing webhook url
const N8N_WEBHOOK_URL = 'http://localhost:5678/webhook/whatsapp-to-telegram'; //production url *
const EKARO_API_TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJfaWQiOiI2OGQxOTNiNWRjN2VmM2M2NzMzOTgyZDIiLCJlYXJua2FybyI6IjQ2MTMwMjYiLCJpYXQiOjE3NjExMzU5ODN9.Y6LlfGvwHBmwpCxYT7APICyw92r-WuaQdXB-ZmaVhok'; // Optional: for testing
const CONVERT_LINKS_IN_SCRIPT = true; // Set to true to convert in script, false to convert in n8n

const MONITORED_GROUPS = [
    // Add your group IDs here
    '917083297956-1574927931@g.us',
    // '120363404108115304@g.us',
    // '120363401378494985@g.us',
];

let client;

// Function to detect if message contains links
function hasLinks(text) {
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    return urlRegex.test(text);
}

// Function to convert links to affiliate links
async function convertToAffiliateLink(messageText) {
    try {
        const response = await axios.post(
            'https://ekaro-api.affiliaters.in/api/converter/public',
            {
                deal: messageText,
                convert_option: 'convert_only'
            },
            {
                headers: {
                    'Authorization': `Bearer ${EKARO_API_TOKEN}`,
                    'Content-Type': 'application/json'
                },
                timeout: 20000
            }
        );
        console.log(response.data, "earnkarooooooooo")
        return response.data?.data || messageText;
    } catch (error) {
        console.error('⚠️ Failed to convert affiliate link:', error.message);
        return messageText; // Return original if conversion fails
    }
}

function initializeClient() {
    client = new Client({
        authStrategy: new LocalAuth(),
        puppeteer: {
            headless: true,
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        }
    });

    client.on('qr', (qr) => {
        console.log('📱 Scan this QR code with WhatsApp:');
        qrcode.generate(qr, { small: true });
    });

    client.on('ready', async () => {
        console.log('✅ WhatsApp Client is ready!');
        console.log(`📡 Webhook URL: ${N8N_WEBHOOK_URL}`);
        console.log(`🔗 Link Conversion: ${CONVERT_LINKS_IN_SCRIPT ? 'Script' : 'n8n'}`);
        
        // List all groups
        const chats = await client.getChats();
        const groups = chats.filter(chat => chat.isGroup);
        
        console.log('\n📋 Available Groups:');
        groups.forEach((group, index) => {
            console.log(`${index + 1}. ${group.name}`);
            console.log(`   ID: ${group.id._serialized}\n`);
        });
        
        if (MONITORED_GROUPS.length === 0) {
            console.log('⚠️ No groups are being monitored!');
            console.log('📝 Add group IDs to MONITORED_GROUPS array\n');
        } else {
            console.log(`👀 Monitoring ${MONITORED_GROUPS.length} groups...\n`);
        }
    });

    client.on('authenticated', () => {
        console.log('🔐 Authenticated successfully');
    });

    client.on('message', async (message) => {
        try {
            const chat = await message.getChat();
            
            // Check if message is from monitored group
            if (chat.isGroup && MONITORED_GROUPS.includes(chat.id._serialized)) {
                const contact = await message.getContact();
                
                console.log(`📨 New message from: ${chat.name}`);
                console.log(`   Sender: ${contact.pushname || contact.number}`);
                
                let messageBody = message.body;
                
                // Convert links if enabled in script
                if (CONVERT_LINKS_IN_SCRIPT ) {
                    console.log(`🔗 Converting affiliate links...`);
                    messageBody = await convertToAffiliateLink(messageBody);
                    console.log(`✅ Links converted`);
                }
                
                const messageData = {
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
                console.log(`🚀 Sending to n8n...`);
                const response = await axios.post(N8N_WEBHOOK_URL, messageData, {
                    timeout: 30000,
                    headers: {
                        'Content-Type': 'application/json'
                    }
                });
                
                console.log(`✅ Successfully forwarded! Status: ${response.status}`);
                console.log(`   Preview: ${messageBody.substring(0, 80)}...\n`);
            }
        } catch (error) {
            console.error('❌ Error processing message:');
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
        }
    });

    client.on('disconnected', (reason) => {
        console.log('⚠️ Client disconnected:', reason);
        console.log('🔄 Reconnecting in 5 seconds...');
        setTimeout(() => {
            initializeClient();
        }, 5000);
    });

    client.initialize();
}

// Start
console.log('🚀 Starting WhatsApp to Telegram Bridge with Affiliate Links...\n');
initializeClient();

// Graceful shutdown
process.on('SIGINT', async () => {
    console.log('\n⏹️ Shutting down gracefully...');
    await client.destroy();
    console.log('👋 Goodbye!');
    process.exit(0);
});