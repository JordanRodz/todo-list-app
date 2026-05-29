// ============================================================
// IMPORTANT: Set APP_PIN to your chosen 4-digit PIN before
// deploying. Never commit or share this file with a real PIN.
// ============================================================
const APP_PIN = '1346';

// Paste your Apps Script Web App URL here after deployment.
// Leave empty ('') until you have deployed the Apps Script.
const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbziIm54-Po69XcYY099r8AUUFDO6HkPXYzmjzk8MEufVVLJLkRB8JpR4v-WTHoh8v7q/exec';

const APP_VERSION = '1.0.0';

// Evening mode activates at this hour (24h). Default: 19 = 7:00 PM.
const EVENING_MODE_HOUR = 19;

// History rolling window in days.
const HISTORY_DAYS = 7;

const CATEGORIES = [
  { id: 'work',         name: 'Work',         color: '#1B3A5C', isMeals: false },
  { id: 'personal',     name: 'Personal',     color: '#2A9D8F', isMeals: false },
  { id: 'appointments', name: 'Appointments', color: '#E9C46A', isMeals: false },
  { id: 'cfa',          name: 'CFA',          color: '#264653', isMeals: false },
  { id: 'wedding',      name: 'Wedding',      color: '#E76F51', isMeals: false },
  { id: 'meals',        name: 'Meals',        color: '#9B72CF', isMeals: true  }
];
