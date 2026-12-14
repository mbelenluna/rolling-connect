import { createSign } from 'crypto';

const SPREADSHEET_ID = process.env.GOOGLE_SHEETS_LINGUIST_ID ?? '';
const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

interface ServiceAccount {
  client_email: string;
  private_key: string;
}

function base64url(input: string | Buffer): string {
  const buf = typeof input === 'string' ? Buffer.from(input) : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function getAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64url(JSON.stringify({
    iss: sa.client_email,
    scope: SHEETS_SCOPE,
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }));
  const unsigned = `${header}.${payload}`;
  const sign = createSign('RSA-SHA256');
  sign.update(unsigned);
  const signature = base64url(sign.sign(sa.private_key));
  const jwt = `${unsigned}.${signature}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });
  const data = await res.json() as { access_token?: string; error?: string };
  if (!data.access_token) throw new Error(`Google token error: ${data.error}`);
  return data.access_token;
}

export interface LinguistRow {
  registeredAt: string;
  name: string;
  email: string;
  languagePairs: string;
  specialties: string;
  timezone: string;
  userId: string;
}

export async function appendLinguistRow(row: LinguistRow): Promise<void> {
  if (!SPREADSHEET_ID) {
    console.warn('[sheets] GOOGLE_SHEETS_LINGUIST_ID not set — skipping');
    return;
  }
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) {
    console.warn('[sheets] GOOGLE_SERVICE_ACCOUNT_JSON not set — skipping');
    return;
  }
  const sa = JSON.parse(raw) as ServiceAccount;
  const token = await getAccessToken(sa);

  const url = `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}/values/Sheet1!A:H:append?valueInputOption=USER_ENTERED`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      values: [[
        row.registeredAt,
        row.name,
        row.email,
        row.languagePairs,
        row.specialties,
        row.timezone,
        row.userId,
        'Pending approval',
      ]],
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Sheets API error ${res.status}: ${err}`);
  }
}
