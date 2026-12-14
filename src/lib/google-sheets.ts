import { google } from 'googleapis';

const SPREADSHEET_ID = process.env.GOOGLE_SHEETS_LINGUIST_ID ?? '';

function getAuth() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON env var not set');
  const credentials = JSON.parse(raw);
  return new google.auth.GoogleAuth({
    credentials,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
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
    console.warn('[sheets] GOOGLE_SHEETS_LINGUIST_ID not set — skipping sheet append');
    return;
  }
  const auth = getAuth();
  const sheets = google.sheets({ version: 'v4', auth });
  await sheets.spreadsheets.values.append({
    spreadsheetId: SPREADSHEET_ID,
    range: 'Sheet1!A:H',
    valueInputOption: 'USER_ENTERED',
    requestBody: {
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
    },
  });
}
