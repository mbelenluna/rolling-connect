'use client';

import { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLanguage } from '@/contexts/LanguageContext';
import { getTranslatedLanguageName, getTranslatedSpecialtyName } from '@/lib/translations';

type LanguagePair = { source: string; target: string };
type Language = { code: string; name: string };
type Specialty = { code: string; name: string };

export default function InterpreterProfileClient() {
  const { locale } = useLanguage();
  const searchParams = useSearchParams();
  const isSetup = searchParams.get('setup') === '1';
  const [profile, setProfile] = useState<{
    languagePairs: LanguagePair[];
    specialties: string[];
    timeZone?: string;
    maxConcurrentJobs: number;
  } | null>(null);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [mfaSaving, setMfaSaving] = useState(false);
  const [mfaMessage, setMfaMessage] = useState('');

  const [editForm, setEditForm] = useState<{
    languagePairs: LanguagePair[];
    specialties: string[];
    timeZone: string;
  }>({ languagePairs: [], specialties: [], timeZone: '' });

  useEffect(() => {
    Promise.all([
      fetch('/api/interpreter/profile').then((r) => r.json()),
      fetch('/api/languages?all=1').then((r) => r.json()),
      fetch('/api/specialties').then((r) => r.json()),
      fetch('/api/auth/mfa').then((r) => r.json()),
    ])
      .then(([p, l, s, mfa]) => {
        setProfile(p);
        setLanguages(l);
        setSpecialties(s);
        setMfaEnabled(mfa.mfaEnabled ?? false);
        setEditForm({
          languagePairs: p.languagePairs?.length ? p.languagePairs : [{ source: 'en', target: 'es' }],
          specialties: p.specialties?.length ? p.specialties : [],
          timeZone: p.timeZone || 'America/Los_Angeles',
        });
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const toggleMfa = async () => {
    setMfaSaving(true);
    setMfaMessage('');
    try {
      const res = await fetch('/api/auth/mfa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !mfaEnabled }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update');
      setMfaEnabled(data.mfaEnabled);
      setMfaMessage(data.mfaEnabled ? 'Two-factor authentication enabled.' : 'Two-factor authentication disabled.');
    } catch (e) {
      setMfaMessage(e instanceof Error ? e.message : 'Failed to update');
    } finally {
      setMfaSaving(false);
    }
  };

  const addLanguagePair = () => {
    setEditForm((f) => ({
      ...f,
      languagePairs: [...f.languagePairs, { source: 'en', target: 'es' }],
    }));
  };

  const removeLanguagePair = (i: number) => {
    setEditForm((f) => ({
      ...f,
      languagePairs: f.languagePairs.filter((_, idx) => idx !== i),
    }));
  };

  const updateLanguagePair = (i: number, field: 'source' | 'target', value: string) => {
    setEditForm((f) => ({
      ...f,
      languagePairs: f.languagePairs.map((p, idx) =>
        idx === i ? { ...p, [field]: value } : p
      ),
    }));
  };

  const toggleSpecialty = (code: string) => {
    setEditForm((f) => ({
      ...f,
      specialties: f.specialties.includes(code)
        ? f.specialties.filter((s) => s !== code)
        : [...f.specialties, code],
    }));
  };

  const handleSave = async () => {
    if (editForm.languagePairs.length === 0 || editForm.specialties.length === 0) {
      setMessage('Add at least one language pair and one specialty.');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      const res = await fetch('/api/interpreter/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save');
      setProfile({ ...profile!, ...editForm });
      setMessage('Profile saved. You will only receive offers that match your languages and specialties.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="text-slate-600">Loading…</div>;
  if (!profile) return <div className="text-slate-600">No profile found.</div>;

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-900 mb-2">Profile</h1>
      {isSetup && (
        <div className="mb-5 rounded-lg bg-brand-50 border border-brand-200 px-4 py-3 text-sm text-brand-800">
          <strong>Welcome! One more step before you start.</strong> Please add your language pairs and specialties below so we can match you with the right requests. You can update these at any time.
        </div>
      )}
      <p className="text-slate-600 mb-6">
        Set your working languages and specialties. You will only receive job offers that match your skills.
      </p>

      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-6">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-2">Language pairs</label>
          <p className="text-xs text-slate-500 mb-2">Add each language pair you can interpret (e.g., English → Spanish)</p>
          {editForm.languagePairs.map((p, i) => (
            <div key={i} className="flex gap-2 mb-2">
              <select
                value={p.source}
                onChange={(e) => updateLanguagePair(i, 'source', e.target.value)}
                className="flex-1 px-3 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
              >
                {languages.map((l) => (
                  <option key={l.code} value={l.code}>{getTranslatedLanguageName(locale, l.code, l.name)}</option>
                ))}
              </select>
              <span className="py-2 text-slate-500">→</span>
              <select
                value={p.target}
                onChange={(e) => updateLanguagePair(i, 'target', e.target.value)}
                className="flex-1 px-3 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
              >
                {languages.map((l) => (
                  <option key={l.code} value={l.code}>{getTranslatedLanguageName(locale, l.code, l.name)}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => removeLanguagePair(i)}
                className="px-2 text-red-600 hover:bg-red-50 rounded"
              >
                Remove
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={addLanguagePair}
            className="text-sm text-brand-600 hover:underline"
          >
            + Add language pair
          </button>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-2">Specialties</label>
          <p className="text-xs text-slate-500 mb-2">Select the areas you can interpret in. &quot;General&quot; matches any request.</p>
          <div className="flex flex-wrap gap-2">
            {specialties.map((s) => (
              <button
                key={s.code}
                type="button"
                onClick={() => toggleSpecialty(s.code)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium ${
                editForm.specialties.includes(s.code)
                  ? 'bg-brand-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {getTranslatedSpecialtyName(locale, s.code, s.name)}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Time zone</label>
          <select
            value={editForm.timeZone}
            onChange={(e) => setEditForm((f) => ({ ...f, timeZone: e.target.value }))}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
          >
            <optgroup label="North America">
              <option value="Pacific/Honolulu">Hawaii (Honolulu)</option>
              <option value="America/Anchorage">Alaska (Anchorage)</option>
              <option value="America/Los_Angeles">Pacific – US/Canada (Los Angeles)</option>
              <option value="America/Tijuana">Pacific – Mexico (Tijuana)</option>
              <option value="America/Denver">Mountain – US/Canada (Denver)</option>
              <option value="America/Phoenix">Mountain – no DST (Phoenix)</option>
              <option value="America/Chicago">Central – US/Canada (Chicago)</option>
              <option value="America/Mexico_City">Central – Mexico (Mexico City)</option>
              <option value="America/New_York">Eastern – US/Canada (New York)</option>
              <option value="America/Halifax">Atlantic – Canada (Halifax)</option>
              <option value="America/St_Johns">Newfoundland (St. John's)</option>
              <option value="America/Nuuk">Greenland (Nuuk)</option>
            </optgroup>
            <optgroup label="Caribbean">
              <option value="America/Nassau">Bahamas (Nassau)</option>
              <option value="America/Havana">Cuba (Havana)</option>
              <option value="America/Port-au-Prince">Haiti (Port-au-Prince)</option>
              <option value="America/Jamaica">Jamaica</option>
              <option value="America/Puerto_Rico">Puerto Rico</option>
              <option value="America/Santo_Domingo">Dominican Republic (Santo Domingo)</option>
              <option value="America/Barbados">Barbados</option>
              <option value="America/Trinidad">Trinidad and Tobago</option>
              <option value="America/Guadeloupe">Guadeloupe</option>
              <option value="America/Martinique">Martinique</option>
              <option value="America/Curacao">Curaçao</option>
              <option value="America/Aruba">Aruba</option>
              <option value="Atlantic/Bermuda">Bermuda</option>
              <option value="America/Antigua">Antigua and Barbuda</option>
              <option value="America/Grenada">Grenada</option>
              <option value="America/St_Lucia">St. Lucia</option>
              <option value="America/St_Vincent">St. Vincent and the Grenadines</option>
              <option value="America/Dominica">Dominica</option>
              <option value="America/St_Kitts">St. Kitts and Nevis</option>
            </optgroup>
            <optgroup label="Central America">
              <option value="America/Belize">Belize</option>
              <option value="America/Guatemala">Guatemala</option>
              <option value="America/El_Salvador">El Salvador</option>
              <option value="America/Tegucigalpa">Honduras (Tegucigalpa)</option>
              <option value="America/Managua">Nicaragua (Managua)</option>
              <option value="America/Costa_Rica">Costa Rica</option>
              <option value="America/Panama">Panama</option>
            </optgroup>
            <optgroup label="South America">
              <option value="America/Bogota">Colombia (Bogotá)</option>
              <option value="America/Lima">Peru (Lima)</option>
              <option value="America/Guayaquil">Ecuador (Guayaquil)</option>
              <option value="America/Caracas">Venezuela (Caracas)</option>
              <option value="America/La_Paz">Bolivia (La Paz)</option>
              <option value="America/Santiago">Chile (Santiago)</option>
              <option value="America/Argentina/Buenos_Aires">Argentina (Buenos Aires)</option>
              <option value="America/Montevideo">Uruguay (Montevideo)</option>
              <option value="America/Asuncion">Paraguay (Asunción)</option>
              <option value="America/Guyana">Guyana</option>
              <option value="America/Paramaribo">Suriname (Paramaribo)</option>
              <option value="America/Cayenne">French Guiana (Cayenne)</option>
              <option value="America/Sao_Paulo">Brazil (São Paulo)</option>
              <option value="America/Manaus">Brazil (Manaus)</option>
              <option value="America/Belem">Brazil (Belém)</option>
              <option value="America/Fortaleza">Brazil (Fortaleza)</option>
              <option value="America/Recife">Brazil (Recife)</option>
              <option value="America/Noronha">Brazil (Fernando de Noronha)</option>
            </optgroup>
            <optgroup label="Europe">
              <option value="UTC">UTC</option>
              <option value="Atlantic/Reykjavik">Iceland (Reykjavik)</option>
              <option value="Europe/London">United Kingdom (London)</option>
              <option value="Europe/Dublin">Ireland (Dublin)</option>
              <option value="Europe/Lisbon">Portugal (Lisbon)</option>
              <option value="Atlantic/Azores">Portugal – Azores</option>
              <option value="Europe/Madrid">Spain (Madrid)</option>
              <option value="Europe/Paris">France (Paris)</option>
              <option value="Europe/Berlin">Germany (Berlin)</option>
              <option value="Europe/Rome">Italy (Rome)</option>
              <option value="Europe/Amsterdam">Netherlands (Amsterdam)</option>
              <option value="Europe/Brussels">Belgium (Brussels)</option>
              <option value="Europe/Luxembourg">Luxembourg</option>
              <option value="Europe/Zurich">Switzerland (Zurich)</option>
              <option value="Europe/Vienna">Austria (Vienna)</option>
              <option value="Europe/Warsaw">Poland (Warsaw)</option>
              <option value="Europe/Prague">Czech Republic (Prague)</option>
              <option value="Europe/Bratislava">Slovakia (Bratislava)</option>
              <option value="Europe/Budapest">Hungary (Budapest)</option>
              <option value="Europe/Bucharest">Romania (Bucharest)</option>
              <option value="Europe/Sofia">Bulgaria (Sofia)</option>
              <option value="Europe/Athens">Greece (Athens)</option>
              <option value="Europe/Belgrade">Serbia (Belgrade)</option>
              <option value="Europe/Zagreb">Croatia (Zagreb)</option>
              <option value="Europe/Ljubljana">Slovenia (Ljubljana)</option>
              <option value="Europe/Sarajevo">Bosnia and Herzegovina (Sarajevo)</option>
              <option value="Europe/Skopje">North Macedonia (Skopje)</option>
              <option value="Europe/Podgorica">Montenegro (Podgorica)</option>
              <option value="Europe/Tirane">Albania (Tirana)</option>
              <option value="Europe/Helsinki">Finland (Helsinki)</option>
              <option value="Europe/Stockholm">Sweden (Stockholm)</option>
              <option value="Europe/Oslo">Norway (Oslo)</option>
              <option value="Europe/Copenhagen">Denmark (Copenhagen)</option>
              <option value="Europe/Tallinn">Estonia (Tallinn)</option>
              <option value="Europe/Riga">Latvia (Riga)</option>
              <option value="Europe/Vilnius">Lithuania (Vilnius)</option>
              <option value="Europe/Chisinau">Moldova (Chișinău)</option>
              <option value="Europe/Kiev">Ukraine (Kyiv)</option>
              <option value="Europe/Minsk">Belarus (Minsk)</option>
              <option value="Europe/Moscow">Russia (Moscow)</option>
              <option value="Asia/Yekaterinburg">Russia (Yekaterinburg)</option>
              <option value="Asia/Novosibirsk">Russia (Novosibirsk)</option>
              <option value="Asia/Vladivostok">Russia (Vladivostok)</option>
              <option value="Europe/Istanbul">Turkey (Istanbul)</option>
              <option value="Asia/Nicosia">Cyprus (Nicosia)</option>
              <option value="Europe/Malta">Malta</option>
            </optgroup>
            <optgroup label="Africa">
              <option value="Africa/Abidjan">Côte d'Ivoire (Abidjan)</option>
              <option value="Africa/Accra">Ghana (Accra)</option>
              <option value="Africa/Addis_Ababa">Ethiopia (Addis Ababa)</option>
              <option value="Africa/Algiers">Algeria (Algiers)</option>
              <option value="Africa/Asmara">Eritrea (Asmara)</option>
              <option value="Africa/Bamako">Mali (Bamako)</option>
              <option value="Africa/Bangui">Central African Republic (Bangui)</option>
              <option value="Africa/Banjul">Gambia (Banjul)</option>
              <option value="Africa/Bissau">Guinea-Bissau (Bissau)</option>
              <option value="Africa/Blantyre">Malawi (Blantyre)</option>
              <option value="Africa/Brazzaville">Republic of Congo (Brazzaville)</option>
              <option value="Africa/Bujumbura">Burundi (Bujumbura)</option>
              <option value="Africa/Cairo">Egypt (Cairo)</option>
              <option value="Africa/Casablanca">Morocco (Casablanca)</option>
              <option value="Africa/Conakry">Guinea (Conakry)</option>
              <option value="Africa/Dakar">Senegal (Dakar)</option>
              <option value="Africa/Dar_es_Salaam">Tanzania (Dar es Salaam)</option>
              <option value="Africa/Djibouti">Djibouti</option>
              <option value="Africa/Douala">Cameroon (Douala)</option>
              <option value="Africa/El_Aaiun">Western Sahara</option>
              <option value="Africa/Freetown">Sierra Leone (Freetown)</option>
              <option value="Africa/Gaborone">Botswana (Gaborone)</option>
              <option value="Africa/Harare">Zimbabwe (Harare)</option>
              <option value="Africa/Johannesburg">South Africa (Johannesburg)</option>
              <option value="Africa/Juba">South Sudan (Juba)</option>
              <option value="Africa/Kampala">Uganda (Kampala)</option>
              <option value="Africa/Khartoum">Sudan (Khartoum)</option>
              <option value="Africa/Kigali">Rwanda (Kigali)</option>
              <option value="Africa/Kinshasa">DR Congo – West (Kinshasa)</option>
              <option value="Africa/Lagos">Nigeria (Lagos)</option>
              <option value="Africa/Libreville">Gabon (Libreville)</option>
              <option value="Africa/Lome">Togo (Lomé)</option>
              <option value="Africa/Luanda">Angola (Luanda)</option>
              <option value="Africa/Lubumbashi">DR Congo – East (Lubumbashi)</option>
              <option value="Africa/Lusaka">Zambia (Lusaka)</option>
              <option value="Africa/Malabo">Equatorial Guinea (Malabo)</option>
              <option value="Africa/Maputo">Mozambique (Maputo)</option>
              <option value="Africa/Maseru">Lesotho (Maseru)</option>
              <option value="Africa/Mbabane">Eswatini (Mbabane)</option>
              <option value="Africa/Mogadishu">Somalia (Mogadishu)</option>
              <option value="Africa/Monrovia">Liberia (Monrovia)</option>
              <option value="Africa/Nairobi">Kenya (Nairobi)</option>
              <option value="Africa/Ndjamena">Chad (N'Djamena)</option>
              <option value="Africa/Niamey">Niger (Niamey)</option>
              <option value="Africa/Nouakchott">Mauritania (Nouakchott)</option>
              <option value="Africa/Ouagadougou">Burkina Faso (Ouagadougou)</option>
              <option value="Africa/Porto-Novo">Benin (Porto-Novo)</option>
              <option value="Africa/Sao_Tome">São Tomé and Príncipe</option>
              <option value="Africa/Tripoli">Libya (Tripoli)</option>
              <option value="Africa/Tunis">Tunisia (Tunis)</option>
              <option value="Africa/Windhoek">Namibia (Windhoek)</option>
              <option value="Atlantic/Cape_Verde">Cape Verde</option>
              <option value="Indian/Antananarivo">Madagascar (Antananarivo)</option>
              <option value="Indian/Comoro">Comoros</option>
              <option value="Indian/Mauritius">Mauritius</option>
              <option value="Indian/Mayotte">Mayotte</option>
              <option value="Indian/Reunion">Réunion</option>
            </optgroup>
            <optgroup label="Middle East">
              <option value="Asia/Aden">Yemen (Aden)</option>
              <option value="Asia/Amman">Jordan (Amman)</option>
              <option value="Asia/Baghdad">Iraq (Baghdad)</option>
              <option value="Asia/Bahrain">Bahrain</option>
              <option value="Asia/Beirut">Lebanon (Beirut)</option>
              <option value="Asia/Damascus">Syria (Damascus)</option>
              <option value="Asia/Dubai">UAE (Dubai)</option>
              <option value="Asia/Gaza">Palestine (Gaza)</option>
              <option value="Asia/Jerusalem">Israel (Jerusalem)</option>
              <option value="Asia/Kuwait">Kuwait</option>
              <option value="Asia/Muscat">Oman (Muscat)</option>
              <option value="Asia/Qatar">Qatar (Doha)</option>
              <option value="Asia/Riyadh">Saudi Arabia (Riyadh)</option>
              <option value="Asia/Tehran">Iran (Tehran)</option>
            </optgroup>
            <optgroup label="Asia">
              <option value="Asia/Kabul">Afghanistan (Kabul)</option>
              <option value="Asia/Karachi">Pakistan (Karachi)</option>
              <option value="Asia/Kolkata">India (Kolkata)</option>
              <option value="Asia/Kathmandu">Nepal (Kathmandu)</option>
              <option value="Asia/Dhaka">Bangladesh (Dhaka)</option>
              <option value="Asia/Colombo">Sri Lanka (Colombo)</option>
              <option value="Indian/Maldives">Maldives</option>
              <option value="Asia/Thimphu">Bhutan (Thimphu)</option>
              <option value="Asia/Yangon">Myanmar (Yangon)</option>
              <option value="Asia/Bangkok">Thailand (Bangkok)</option>
              <option value="Asia/Ho_Chi_Minh">Vietnam (Ho Chi Minh)</option>
              <option value="Asia/Phnom_Penh">Cambodia (Phnom Penh)</option>
              <option value="Asia/Vientiane">Laos (Vientiane)</option>
              <option value="Asia/Jakarta">Indonesia – West (Jakarta)</option>
              <option value="Asia/Makassar">Indonesia – Central (Makassar)</option>
              <option value="Asia/Jayapura">Indonesia – East (Jayapura)</option>
              <option value="Asia/Kuala_Lumpur">Malaysia (Kuala Lumpur)</option>
              <option value="Asia/Brunei">Brunei</option>
              <option value="Asia/Singapore">Singapore</option>
              <option value="Asia/Manila">Philippines (Manila)</option>
              <option value="Asia/Hong_Kong">Hong Kong</option>
              <option value="Asia/Shanghai">China (Shanghai)</option>
              <option value="Asia/Taipei">Taiwan (Taipei)</option>
              <option value="Asia/Seoul">South Korea (Seoul)</option>
              <option value="Asia/Pyongyang">North Korea (Pyongyang)</option>
              <option value="Asia/Tokyo">Japan (Tokyo)</option>
              <option value="Asia/Ulaanbaatar">Mongolia (Ulaanbaatar)</option>
              <option value="Asia/Almaty">Kazakhstan (Almaty)</option>
              <option value="Asia/Tashkent">Uzbekistan (Tashkent)</option>
              <option value="Asia/Dushanbe">Tajikistan (Dushanbe)</option>
              <option value="Asia/Bishkek">Kyrgyzstan (Bishkek)</option>
              <option value="Asia/Ashgabat">Turkmenistan (Ashgabat)</option>
              <option value="Asia/Baku">Azerbaijan (Baku)</option>
              <option value="Asia/Tbilisi">Georgia (Tbilisi)</option>
              <option value="Asia/Yerevan">Armenia (Yerevan)</option>
              <option value="Asia/Dili">Timor-Leste (Dili)</option>
            </optgroup>
            <optgroup label="Oceania">
              <option value="Australia/Perth">Australia (Perth)</option>
              <option value="Australia/Darwin">Australia (Darwin)</option>
              <option value="Australia/Adelaide">Australia (Adelaide)</option>
              <option value="Australia/Brisbane">Australia (Brisbane)</option>
              <option value="Australia/Sydney">Australia (Sydney)</option>
              <option value="Australia/Melbourne">Australia (Melbourne)</option>
              <option value="Pacific/Auckland">New Zealand (Auckland)</option>
              <option value="Pacific/Port_Moresby">Papua New Guinea</option>
              <option value="Pacific/Guadalcanal">Solomon Islands</option>
              <option value="Pacific/Fiji">Fiji</option>
              <option value="Pacific/Noumea">New Caledonia (Noumea)</option>
              <option value="Pacific/Efate">Vanuatu</option>
              <option value="Pacific/Tongatapu">Tonga</option>
              <option value="Pacific/Apia">Samoa</option>
              <option value="Pacific/Pago_Pago">American Samoa</option>
              <option value="Pacific/Tarawa">Kiribati</option>
              <option value="Pacific/Majuro">Marshall Islands</option>
              <option value="Pacific/Pohnpei">Micronesia</option>
              <option value="Pacific/Palau">Palau</option>
              <option value="Pacific/Nauru">Nauru</option>
              <option value="Pacific/Funafuti">Tuvalu</option>
              <option value="Pacific/Rarotonga">Cook Islands</option>
              <option value="Pacific/Guam">Guam</option>
            </optgroup>
          </select>
        </div>

        {message && (
          <p className={`text-sm ${message.includes('saved') ? 'text-green-600' : 'text-red-600'}`}>
            {message}
          </p>
        )}

        <button
          onClick={handleSave}
          disabled={saving}
          className="px-6 py-2 bg-brand-600 text-white rounded-xl font-semibold hover:bg-brand-700 disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save profile'}
        </button>
      </div>

      {/* MFA / Two-Factor Authentication */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 mt-6">
        <h2 className="text-lg font-semibold text-slate-900 mb-1">Two-Factor Authentication (2FA)</h2>
        <p className="text-sm text-slate-600 mb-4">
          When enabled, you will be required to enter a one-time verification code sent to your email each time you sign in.
        </p>
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-slate-700">
            Status: <span className={mfaEnabled ? 'text-green-600' : 'text-slate-500'}>{mfaEnabled ? 'Enabled' : 'Disabled'}</span>
          </span>
          <button
            onClick={toggleMfa}
            disabled={mfaSaving}
            className={`px-5 py-2 rounded-xl font-semibold text-sm transition disabled:opacity-50 ${mfaEnabled ? 'bg-red-100 text-red-700 hover:bg-red-200' : 'bg-brand-600 text-white hover:bg-brand-700'}`}
          >
            {mfaSaving ? 'Saving…' : mfaEnabled ? 'Disable 2FA' : 'Enable 2FA'}
          </button>
        </div>
        {mfaMessage && (
          <p className={`mt-3 text-sm ${mfaMessage.includes('enabled') ? 'text-green-600' : mfaMessage.includes('disabled') ? 'text-slate-600' : 'text-red-600'}`}>
            {mfaMessage}
          </p>
        )}
      </div>
    </div>
  );
}
