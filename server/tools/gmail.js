require('dotenv').config();
const { google } = require('googleapis');

function getAuth() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN;

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error('Google OAuth credentials (ID, Secret, or Refresh Token) missing in .env');
  }

  const auth = new google.auth.OAuth2(clientId, clientSecret);
  auth.setCredentials({ refresh_token: refreshToken });
  return auth;
}

async function sendEmail({ to, subject, body }) {
  try {
    const auth = getAuth();
    const gmail = google.gmail({ version: 'v1', auth });
    
    const messageParts = [
      'From: me',
      'To: ' + to,
      'Subject: ' + subject,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=utf-8',
      '',
      body
    ];
    
    const message = messageParts.join('\n');
    const encodedMessage = Buffer.from(message)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    const res = await gmail.users.messages.send({
      userId: 'me',
      requestBody: {
        raw: encodedMessage
      }
    });

    console.log('Email sent! Message ID:', res.data.id);
    return { success: true, message: 'Email sent to ' + to };
  } catch (err) {
    console.error('Gmail error:', err.message);
    return { success: false, message: 'Failed: ' + err.message };
  }
}

async function readEmails({ count }) {
  try {
    const auth = getAuth();
    const gmail = google.gmail({ version: 'v1', auth });
    
    const res = await gmail.users.messages.list({
      userId: 'me',
      maxResults: count || 5
    });

    const messages = res.data.messages || [];
    return { success: true, messages, message: 'Found ' + messages.length + ' emails' };
  } catch (err) {
    return { success: false, message: 'Failed: ' + err.message };
  }
}

async function listEmails({ maxResults = 5, query = '' }) {
  try {
    const auth = getAuth();
    const gmail = google.gmail({ version: 'v1', auth });
    const res = await gmail.users.messages.list({
      userId: 'me',
      maxResults: maxResults,
      q: query,
    });

    const messages = res.data.messages || [];
    const details = [];

    for (const msg of messages) {
      const fullMsg = await gmail.users.messages.get({
        userId: 'me',
        id: msg.id,
        format: 'full',
      });
      
      const headers = fullMsg.data.payload.headers;
      const subject = headers.find(h => h.name === 'Subject')?.value || 'No Subject';
      const from = headers.find(h => h.name === 'From')?.value || 'Unknown';
      const snippet = fullMsg.data.snippet;

      details.push({ id: msg.id, from, subject, snippet });
    }

    return { success: true, emails: details };
  } catch (error) {
    console.error('[gmail]', error);
    return { success: false, message: `Failed to list emails: ${error.message}` };
  }
}

module.exports = { sendEmail, readEmails, listEmails };
