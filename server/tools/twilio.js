const twilio = require('twilio');

/**
 * Resolves a given string to an E.164 phone number.
 * If the string is already a formatted number (e.g. +1234567890), it returns it.
 * Otherwise, it searches the Twilio account's Verified Caller IDs for a matching Friendly Name.
 */
async function resolvePhoneNumber(client, toStr) {
  const cleanTo = (toStr || '').trim();
  
  // If it already looks like an E.164 formatted number
  if (/^\+[1-9]\d{1,14}$/.test(cleanTo)) {
    return cleanTo;
  }
  
  // Attempt to match against Twilio Verified Caller IDs by Friendly Name
  const callerIds = await client.outgoingCallerIds.list();
  const match = callerIds.find(
    c => c.friendlyName && c.friendlyName.toLowerCase() === cleanTo.toLowerCase()
  );
  
  if (match) {
    return match.phoneNumber;
  }
  
  throw new Error(`Could not find a Twilio Verified Caller ID with the friendly name "${cleanTo}"`);
}

/**
 * Twilio Tool - Handles SMS and Voice Calls.
 */

async function sendSMS({ to, body }) {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_PHONE_NUMBER;

  if (!accountSid || !authToken || !from) {
    return { success: false, message: 'Twilio credentials (SID, Token, or Phone Number) missing in .env' };
  }

  const client = twilio(accountSid, authToken);

  try {
    const resolvedTo = await resolvePhoneNumber(client, to);
    const message = await client.messages.create({
      body: body,
      from: from,
      to: resolvedTo
    });
    return { success: true, message: `SMS sent successfully to ${resolvedTo}. SID: ${message.sid}` };
  } catch (error) {
    console.error('[twilio]', error);
    return { success: false, message: `Failed to send SMS: ${error.message}` };
  }
}

async function makeCall({ to, message }) {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_PHONE_NUMBER;

  if (!accountSid || !authToken || !from) {
    return { success: false, message: 'Twilio credentials (SID, Token, or Phone Number) missing in .env' };
  }

  const client = twilio(accountSid, authToken);

  try {
    const resolvedTo = await resolvePhoneNumber(client, to);
    const call = await client.calls.create({
      twiml: `<Response><Say>${message}</Say></Response>`,
      from: from,
      to: resolvedTo
    });
    return { success: true, message: `Call initiated successfully to ${resolvedTo}. SID: ${call.sid}` };
  } catch (error) {
    console.error('[twilio]', error);
    return { success: false, message: `Failed to initiate call: ${error.message}` };
  }
}

async function sendWhatsApp({ to, body }) {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  // Fallback to standard sandbox number if not specified in .env
  const from = process.env.TWILIO_WHATSAPP_NUMBER || '+14155238886';

  if (!accountSid || !authToken) {
    return { success: false, message: 'Twilio credentials (SID or Token) missing in .env' };
  }

  const client = twilio(accountSid, authToken);

  try {
    const resolvedTo = await resolvePhoneNumber(client, to);
    const message = await client.messages.create({
      body: body,
      from: `whatsapp:${from}`,
      to: `whatsapp:${resolvedTo}`
    });
    return { success: true, message: `WhatsApp message sent successfully to ${resolvedTo}. SID: ${message.sid}` };
  } catch (error) {
    console.error('[twilio]', error);
    return { success: false, message: `Failed to send WhatsApp message: ${error.message}` };
  }
}

module.exports = { sendSMS, makeCall, sendWhatsApp };
