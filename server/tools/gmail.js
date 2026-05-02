const { google } = require('googleapis');

/**
 * Gmail Tool - Handles reading and sending emails.
 */

async function getGmailClient() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN;

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error('Google OAuth credentials (ID, Secret, or Refresh Token) missing in .env');
  }

  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret);
  oauth2Client.setCredentials({ refresh_token: refreshToken });
  
  return google.gmail({ version: 'v1', auth: oauth2Client });
}

async function sendEmail({ to, subject, body }) {
  try {
    const gmail = await getGmailClient();
    
    // Create RFC822 message
    const utf8Subject = `=?utf-8?B?${Buffer.from(subject).toString('base64')}?=`;
    const messageParts = [
      `To: ${to}`,
      'Content-Type: text/html; charset=utf-8',
      'MIME-Version: 1.0',
      `Subject: ${utf8Subject}`,
      '',
      body,
    ];
    const message = messageParts.join('\n');

    // The body needs to be base64url encoded
    const encodedMessage = Buffer.from(message)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    const res = await gmail.users.messages.send({
      userId: 'me',
      requestBody: { raw: encodedMessage },
    });

    return { success: true, message: `Email sent successfully. ID: ${res.data.id}` };
  } catch (error) {
    console.error('[gmail]', error);
    return { success: false, message: `Failed to send email: ${error.message}` };
  }
}

async function listEmails({ maxResults = 5, query = '' }) {
  try {
    const gmail = await getGmailClient();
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

module.exports = { sendEmail, listEmails };
