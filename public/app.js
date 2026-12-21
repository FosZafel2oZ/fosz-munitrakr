"use strict";

/* ---------------- State ---------------- */
const PREFS_KEY = "fin_prefs";
const STORE_KEY = "fin_store"; // offline data lives here (this device only)
const APP_VERSION = "v102"; // keep in step with sw.js CACHE
// Label used as both the donut slice AND the list-filter key for records
// without a subcategory — single constant so the two can't drift apart.
const NO_SUB_LABEL = "No Sub-category";
let displayName = "Me";
let records = [];
let settings = { expense: [], investment: [] };
let currentView = "dashboard";
let activeType = "expense"; // dashboard active type
let range = { type: "month", offset: 0, start: null, end: null };
let drillCategory = null;
let selectedSlice = null; // first-tap selected category/sub on the donut
let lastDrillable = {}; // categories that have sub-categories (for 2nd-tap drill)
// The records behind the donut's centre number (renderDashboard) — the
// centre-tap breakdown pop-up groups exactly these.
let centreRecords = [];
let chart = null;
let editingId = null;
let modalType = "expense";
let pendingNew = null; // [{kind, type, category, name}] awaiting colour pick
let _colourDetourAt = 0; // when the colour detour last opened its panel (0 = none)
// The record editor session: bumped by every openModal and closeModal, so a
// save that awaited something can tell the editor it started from is gone
// (closed, or another record opened) — submitRecordForm.
let _recordSession = 0;
let selected = new Set();
let settingsDraft = null;
let catTypeTab = "expense";
// Category Edit page draft: { type, isNew, draft, opened (JSON of the draft as opened) }; null when closed.
let catEdit = null;

/* ---- DebtTrakr mode state ----
   Not persisted. Every fresh boot starts in MuniTrakr. */
let currentMode = "finance"; // "finance" | "debt"

/* ---- Summary page state (MuniTrakr) ---- */
let summaryMode = "months"; // "months" | "years" — remembered in fin_prefs
let summaryYear = null; // year picked in Months view; null = the current year
let summaryShownYear = null; // year actually on screen (after clamping)
let summaryPrev = "dashboard"; // view the Summary page returns to

/* ---- Recurring rules runtime state ---- */
let pendingConfirmations = []; // [{ ruleId, dueDate, rule }] — derived, not persisted
let recurringProcessedThisBoot = false; // the boot run has started (boot only)
let _recurringRun = null;  // the processRecurring run in progress (a promise)
let _recurringNext = null; // { promise, source } — the one fresh run queued behind it
// Bumped by applyBackupData when a restore replaces the saved data: code that
// awaited something (a recurring run, a banner Confirm) compares it and
// writes nothing into the restored data.
let storeGeneration = 0;

const FALLBACK = [
  "#7c5cff","#00d2b4","#ff6b81","#ffb84d","#4dabff",
  "#b06bff","#3ddc97","#ff8fa3","#ffd166","#5cd0ff",
];

/* Curated vector icon set (white on the category colour).
   323 icons: 266 are from Lucide v1.50.0 (https://lucide.dev, ISC licence — notice in
   vendor/lucide-LICENSE.txt); `plate`, `boba`, the five game icons (crown, tacet,
   slug, steam, apex) and the app's original icons are the app's own drawings.
   Ids are stored in users' data — never rename or remove one. */
const ICONS = {
  tag: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.4"/>',
  food: '<path d="M6 3v7a2 2 0 0 0 4 0V3M8 11v10M17 3c-1.7 0-3 2.2-3 5s1.3 4 3 4v9"/>',
  cart: '<circle cx="9" cy="20" r="1.6"/><circle cx="18" cy="20" r="1.6"/><path d="M2 3h3l2.4 12.2a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 2-1.6L21.5 7H6"/>',
  car: '<path d="M5 13l1.6-4.7A2 2 0 0 1 8.5 7h7a2 2 0 0 1 1.9 1.3L19 13v5h-3v-2H8v2H5z"/><circle cx="7.5" cy="15.5" r="1.2"/><circle cx="16.5" cy="15.5" r="1.2"/>',
  home: '<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
  bolt: '<path d="M13 2L4 14h6l-1 8 9-12h-6z"/>',
  heart: '<path d="M20.8 5.6a5 5 0 0 0-7.1 0L12 7.3l-1.7-1.7a5 5 0 1 0-7.1 7.1L12 21l8.8-8.3a5 5 0 0 0 0-7.1z"/>',
  film: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 8h4M3 16h4M17 8h4M17 16h4"/>',
  plane: '<path d="M21 3L3 10l7 3 3 7z"/>',
  book: '<path d="M5 19.5A2.5 2.5 0 0 1 7.5 17H20V3H7.5A2.5 2.5 0 0 0 5 5.5z"/>',
  chart: '<path d="M3 17l6-6 4 4 8-8"/><path d="M16 7h5v5"/>',
  bitcoin: '<circle cx="12" cy="12" r="9"/><path d="M9.5 8h4a2 2 0 0 1 0 4h-4zM9.5 12h4.5a2 2 0 0 1 0 4h-4.5zM10.5 8V6M10.5 18v-2M13 8V6M13 18v-2"/>',
  briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M8 21V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v16"/>',
  building: '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 7h.5M14.5 7h.5M9 11h.5M14.5 11h.5M9 15h.5M14.5 15h.5M10 21v-3h4v3"/>',
  piggy: '<path d="M4 13a8 5.5 0 1 1 16 0 8 5.5 0 0 1-16 0z"/><path d="M9 7.5l1-2h4l1 2M6 18v2M16 18v2M20 11.5h1.5"/><circle cx="15.5" cy="11" r="1"/>',
  shield: '<path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/>',
  wallet: '<path d="M3 7a2 2 0 0 1 2-2h13v3"/><path d="M3 6v13a2 2 0 0 0 2 2h15V8H5"/><circle cx="17" cy="14" r="1.5"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9"/><path d="M12 8v13"/><path d="M12 8C11 4 8 4 7.5 5.5 7 7 9.5 8 12 8zM12 8c1-4 4-4 4.5-2.5C17 7 14.5 8 12 8z"/>',
  coffee: '<path d="M4 8h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M17 9h2a2 2 0 0 1 0 6h-2"/><path d="M7 2v2M11 2v2M15 2v2"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 3 5.2 2 2 0 0 1 5 3h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L9 11a16 16 0 0 0 6 6l1.4-1.2a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7A2 2 0 0 1 22 16.9z"/>',
  wifi: '<path d="M5 12.6a11 11 0 0 1 14 0M8.5 16a6 6 0 0 1 7 0M2 9a15 15 0 0 1 20 0"/><circle cx="12" cy="19.5" r="1"/>',
  dumbbell: '<path d="M2 12h2M20 12h2M5 9v6M19 9v6M8 7v10M16 7v10M8 12h8"/>',
  pill: '<path d="M10.5 3.5a5 5 0 0 1 7 7l-7 7a5 5 0 0 1-7-7z"/><path d="M8.5 8.5l7 7"/>',
  music: '<path d="M9 18V5l11-2v12"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="15" r="3"/>',
  gamepad: '<path d="M7 9h10a4 4 0 0 1 4 4 4 4 0 0 1-7 2.5H10A4 4 0 0 1 3 13a4 4 0 0 1 4-4z"/><path d="M8 12v2M7 13h2M15.5 12.5h.1M17.5 14.5h.1"/>',
  dollar: '<path d="M12 2v20M16.5 6H10a3 3 0 0 0 0 6h4a3 3 0 0 1 0 6H7"/>',
  droplet: '<path d="M12 3S6 9.5 6 14a6 6 0 0 0 12 0c0-4.5-6-11-6-11z"/>',
  star: '<path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z"/>',
  receipt: '<path d="M5 3h14v18l-2.5-1.5L14 21l-2.5-1.5L9 21l-2.5-1.5L5 21z"/><path d="M9 8h6M9 12h6"/>',
  // General icons added with the category editor (v88)
  bag: '<path d="M5 8h14l1 13H4z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  shirt: '<path d="M8 3l4 2 4-2 5 4-3 3-2-1v12H8V9l-2 1-3-3z"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12"/>',
  paw: '<circle cx="7" cy="9" r="1.8"/><circle cx="12" cy="6.5" r="1.8"/><circle cx="17" cy="9" r="1.8"/><path d="M12 12c-3 0-5 2.5-5 4.8 0 1.5 1.2 2.2 2.5 2.2 1 0 1.6-.5 2.5-.5s1.5.5 2.5.5c1.3 0 2.5-.7 2.5-2.2 0-2.3-2-4.8-5-4.8z"/>',
  bus: '<rect x="4" y="3" width="16" height="15" rx="2"/><path d="M4 11h16M8 18v3M16 18v3M8 14.5h.1M16 14.5h.1"/>',
  bike: '<circle cx="6" cy="17" r="3.5"/><circle cx="18" cy="17" r="3.5"/><path d="M6 17l4-8h5l3 8M10 9l4 8M9 6h3"/>',
  fuel: '<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M4 10h10M14 13h2a2 2 0 0 1 2 2v2a1.5 1.5 0 0 0 3 0V9l-3-3"/>',
  wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  cap: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11.5V16c0 1.5 2.7 3 6 3s6-1.5 6-3v-4.5M22 9v6"/>',
  medical: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M12 8v8M8 12h8"/>',
  glass: '<path d="M5 4h14l-7 8zM12 12v8M8 20h8"/>',
  camera: '<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.5"/>',
  laptop: '<rect x="5" y="5" width="14" height="10" rx="1"/><path d="M2 19h20"/>',
  tv: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M8 21h8M9 3l3 3 3-3"/>',
  ticket: '<path d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4z"/><path d="M14 7v2M14 11v2M14 15v2"/>',
  gem: '<path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M9 3l-2 6 5 12 5-12-2-6"/>',
  sparkles: '<path d="M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7-4.7-1.8 4.7-1.8z"/><path d="M19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2L16 18l2.2-.8zM5 3v3M3.5 4.5h3"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 9h.1M15 9h.1M12 12h.1M9 15h.1M15 15h.1"/>',
  umbrella: '<path d="M12 3a9 9 0 0 1 9 9H3a9 9 0 0 1 9-9zM12 12v7a2 2 0 0 0 4 0"/>',
  bank: '<path d="M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  // Game icons (the "Games" group of ICON_GROUPS)
  crown: '<ellipse cx="12" cy="15" rx="8.6" ry="3.4"/><path d="M12 2.2l1.7 2.9L12 8l-1.7-2.9z"/><path d="M12 8v12.3"/><path d="M8.6 10.2h6.8"/>',
  tacet: '<g fill="currentColor" stroke-width=".9" transform="rotate(90 12 12)"><path d="M12 1.8v20.4"/><path d="M9.6 4.6l1.7-.5.7-1.3.7 1.3 1.7.5-1.7.5-.7 1.3-.7-1.3z"/><path d="M7.2 8.2l3.9-.6.9-1.5.9 1.5 3.9.6-3.9.6-.9 1.5-.9-1.5z"/><path d="M3 12l7.9-.8L12 9.6l1.1 1.6 7.9.8-7.9.8-1.1 1.6-1.1-1.6z"/><path d="M7.2 15.8l3.9-.6.9-1.5.9 1.5 3.9.6-3.9.6-.9 1.5-.9-1.5z"/><path d="M9.6 19.4l1.7-.5.7-1.3.7 1.3 1.7.5-1.7.5-.7 1.3-.7-1.3z"/></g>',
  slug: '<path d="M3 18.5c0-3.2 2.6-5.5 6.2-5.5h4.6c3.7 0 6.3 1.8 7.2 5.5z"/><path d="M7 13l1.6-5 1.9 4.4M10.6 12.6L12.7 6l2.1 6.6M14.9 12.9l1.2-3.4 1.4 3.7"/><path d="M19 14.4l1.3-3M17.2 13.5l.3-2.7"/>',
  steam: '<circle cx="12" cy="12" r="9.6"/><circle cx="15.3" cy="9.2" r="2.7"/><circle cx="9" cy="15.6" r="2"/><path d="M13.3 11.2l-2.7 3.1M2.7 12.4l4.5 2.2"/>',
  apex: '<path d="M12 1.8L22.6 18.9l-3 2.9-6.2-4h3.6L12 9.6 7 17.8h3.6l-6.2 4-3-2.9z" fill="currentColor" stroke-width=".6"/>',
  // Added in v89: Lucide icons + plate/boba, shown in the 12 groups of ICON_GROUPS
  plate: '<circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="2.2"/><path d="M3.5 4v16M2 4v3.5a1.5 1.5 0 0 0 3 0V4"/><path d="M21 20V4c-1.6 1.2-2.2 3.4-2.2 6H21"/>',
  boba: '<path d="M7 9l1.2 11.2a2 2 0 0 0 2 1.8h3.6a2 2 0 0 0 2-1.8L17 9"/><path d="M5.5 9h13"/><path d="M7.5 9a4.5 4.5 0 0 1 9 0"/><path d="M13 9l1.4-7"/><path d="M10.2 18.6h.01M12.4 19.3h.01M14 17.6h.01M11.4 16.6h.01"/>',
  "utensils-crossed": '<path d="m16 2-2.3 2.3a3 3 0 0 0 0 4.2l1.8 1.8a3 3 0 0 0 4.2 0L22 8"/><path d="M15 15 3.3 3.3a4.2 4.2 0 0 0 0 6l7.3 7.3c.7.7 2 .7 2.8 0L15 15Zm0 0 7 7"/><path d="m2.1 21.8 6.4-6.3"/><path d="m19 5-7 7"/>',
  "chef-hat": '<path d="M17 21a1 1 0 0 0 1-1v-5.35c0-.457.316-.844.727-1.041a4 4 0 0 0-2.134-7.589 5 5 0 0 0-9.186 0 4 4 0 0 0-2.134 7.588c.411.198.727.585.727 1.041V20a1 1 0 0 0 1 1Z"/><path d="M6 17h12"/>',
  "cooking-pot": '<path d="M2 12h20"/><path d="M20 12v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8"/><path d="m4 8 16-4"/><path d="m8.86 6.78-.45-1.81a2 2 0 0 1 1.45-2.43l1.94-.48a2 2 0 0 1 2.43 1.46l.45 1.8"/>',
  soup: '<path d="M12 21a9 9 0 0 0 9-9H3a9 9 0 0 0 9 9Z"/><path d="M7 21h10"/><path d="M19.5 12 22 6"/><path d="M16.25 3c.27.1.8.53.75 1.36-.06.83-.93 1.2-1 2.02-.05.78.34 1.24.73 1.62"/><path d="M11.25 3c.27.1.8.53.74 1.36-.05.83-.93 1.2-.98 2.02-.06.78.33 1.24.72 1.62"/><path d="M6.25 3c.27.1.8.53.75 1.36-.06.83-.93 1.2-1 2.02-.05.78.34 1.24.74 1.62"/>',
  salad: '<path d="M7 21h10"/><path d="M12 21a9 9 0 0 0 9-9H3a9 9 0 0 0 9 9Z"/><path d="M11.38 12a2.4 2.4 0 0 1-.4-4.77 2.4 2.4 0 0 1 3.2-2.77 2.4 2.4 0 0 1 3.47-.63 2.4 2.4 0 0 1 3.37 3.37 2.4 2.4 0 0 1-1.1 3.7 2.51 2.51 0 0 1 .03 1.1"/><path d="m13 12 4-4"/><path d="M10.9 7.25A3.99 3.99 0 0 0 4 10c0 .73.2 1.41.54 2"/>',
  sandwich: '<path d="m2.37 11.223 8.372-6.777a2 2 0 0 1 2.516 0l8.371 6.777"/><path d="M21 15a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-5.25"/><path d="M3 15a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h9"/><path d="m6.67 15 6.13 4.6a2 2 0 0 0 2.8-.4l3.15-4.2"/><rect width="20" height="4" x="2" y="11" rx="1"/>',
  hamburger: '<path d="M12 16H4a2 2 0 1 1 0-4h16a2 2 0 1 1 0 4h-4.25"/><path d="M5 12a2 2 0 0 1-2-2 9 7 0 0 1 18 0 2 2 0 0 1-2 2"/><path d="M5 16a2 2 0 0 0-2 2 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 2 2 0 0 0-2-2q0 0 0 0"/><path d="m6.67 12 6.13 4.6a2 2 0 0 0 2.8-.4l3.15-4.2"/>',
  pizza: '<path d="m12 14-1 1"/><path d="m13.75 18.25-1.25 1.42"/><path d="M17.775 5.654a15.68 15.68 0 0 0-12.121 12.12"/><path d="M18.8 9.3a1 1 0 0 0 2.1 7.7"/><path d="M21.964 20.732a1 1 0 0 1-1.232 1.232l-18-5a1 1 0 0 1-.695-1.232A19.68 19.68 0 0 1 15.732 2.037a1 1 0 0 1 1.232.695z"/>',
  ham: '<path d="M13.144 21.144A7.274 10.445 45 1 0 2.856 10.856"/><path d="M13.144 21.144A7.274 4.365 45 0 0 2.856 10.856a7.274 4.365 45 0 0 10.288 10.288"/><path d="M16.565 10.435 18.6 8.4a2.501 2.501 0 1 0 1.65-4.65 2.5 2.5 0 1 0-4.66 1.66l-2.024 2.025"/><path d="m8.5 16.5-1-1"/>',
  beef: '<path d="M16.4 13.7A6.5 6.5 0 1 0 6.28 6.6c-1.1 3.13-.78 3.9-3.18 6.08A3 3 0 0 0 5 18c4 0 8.4-1.8 11.4-4.3"/><path d="m18.5 6 1.754 3.5a6.48 6.48 0 0 1-1.854 8.2C15.4 20.2 11 22 7 22a3 3 0 0 1-2.68-1.66L2.4 16.5"/><circle cx="12.5" cy="8.5" r="2.5"/>',
  drumstick: '<path d="M15.4 15.63a7.875 6 135 1 1 6.23-6.23 4.5 3.43 135 0 0-6.23 6.23"/><path d="m8.29 12.71-2.6 2.6a2.5 2.5 0 1 0-1.65 4.65A2.5 2.5 0 1 0 8.7 18.3l2.59-2.59"/>',
  fish: '<path d="M6.5 12c.94-3.46 4.94-6 8.5-6 3.56 0 6.06 2.54 7 6-.94 3.47-3.44 6-7 6s-7.56-2.53-8.5-6Z"/><path d="M18 12v.5"/><path d="M16 17.93a9.77 9.77 0 0 1 0-11.86"/><path d="M7 10.67C7 8 5.58 5.97 2.73 5.5c-1 1.5-1 5 .23 6.5-1.24 1.5-1.24 5-.23 6.5C5.58 18.03 7 16 7 13.33"/><path d="M10.46 7.26C10.2 5.88 9.17 4.24 8 3h5.8a2 2 0 0 1 1.98 1.67l.23 1.4"/><path d="m16.01 17.93-.23 1.4A2 2 0 0 1 13.8 21H9.5a5.96 5.96 0 0 0 1.49-3.98"/>',
  egg: '<path d="M12 2C8 2 4 8 4 14a8 8 0 0 0 16 0c0-6-4-12-8-12"/>',
  "egg-fried": '<circle cx="11.5" cy="12.5" r="3.5"/><path d="M3 8c0-3.5 2.5-6 6.5-6 5 0 4.83 3 7.5 5s5 2 5 6c0 4.5-2.5 6.5-7 6.5-2.5 0-2.5 2.5-6 2.5s-7-2-7-5.5c0-3 1.5-3 1.5-5C3.5 10 3 9 3 8Z"/>',
  croissant: '<path d="M10.2 18H4.774a1.5 1.5 0 0 1-1.352-.97 11 11 0 0 1 .132-6.487"/><path d="M18 10.2V4.774a1.5 1.5 0 0 0-.97-1.352 11 11 0 0 0-6.486.132"/><path d="M18 5a4 3 0 0 1 4 3 2 2 0 0 1-2 2 10 10 0 0 0-5.139 1.42"/><path d="M5 18a3 4 0 0 0 3 4 2 2 0 0 0 2-2 10 10 0 0 1 1.42-5.14"/><path d="M8.709 2.554a10 10 0 0 0-6.155 6.155 1.5 1.5 0 0 0 .676 1.626l9.807 5.42a2 2 0 0 0 2.718-2.718l-5.42-9.807a1.5 1.5 0 0 0-1.626-.676"/>',
  wheat: '<path d="M2 22 16 8"/><path d="M3.47 12.53 5 11l1.53 1.53a3.5 3.5 0 0 1 0 4.94L5 19l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z"/><path d="M7.47 8.53 9 7l1.53 1.53a3.5 3.5 0 0 1 0 4.94L9 15l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z"/><path d="M11.47 4.53 13 3l1.53 1.53a3.5 3.5 0 0 1 0 4.94L13 11l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z"/><path d="M20 2h2v2a4 4 0 0 1-4 4h-2V6a4 4 0 0 1 4-4Z"/><path d="M11.47 17.47 13 19l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L5 19l1.53-1.53a3.5 3.5 0 0 1 4.94 0Z"/><path d="M15.47 13.47 17 15l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L9 15l1.53-1.53a3.5 3.5 0 0 1 4.94 0Z"/><path d="M19.47 9.47 21 11l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L13 11l1.53-1.53a3.5 3.5 0 0 1 4.94 0Z"/>',
  apple: '<path d="M12 6.528V3a1 1 0 0 1 1-1h0"/><path d="M18.237 21A15 15 0 0 0 22 11a6 6 0 0 0-10-4.472A6 6 0 0 0 2 11a15.1 15.1 0 0 0 3.763 10 3 3 0 0 0 3.648.648 5.5 5.5 0 0 1 5.178 0A3 3 0 0 0 18.237 21"/>',
  banana: '<path d="M4 13c3.5-2 8-2 10 2a5.5 5.5 0 0 1 8 5"/><path d="M5.15 17.89c5.52-1.52 8.65-6.89 7-12C11.55 4 11.5 2 13 2c3.22 0 5 5.5 5 8 0 6.5-4.2 12-10.49 12C5.11 22 2 22 2 20c0-1.5 1.14-1.55 3.15-2.11Z"/>',
  cherry: '<path d="M2 17a5 5 0 0 0 10 0c0-2.76-2.5-5-5-3-2.5-2-5 .24-5 3Z"/><path d="M12 17a5 5 0 0 0 10 0c0-2.76-2.5-5-5-3-2.5-2-5 .24-5 3Z"/><path d="M7 14c3.22-2.91 4.29-8.75 5-12 1.66 2.38 4.94 9 5 12"/><path d="M22 9c-4.29 0-7.14-2.33-10-7 5.71 0 10 4.67 10 7Z"/>',
  grape: '<path d="M22 5V2l-5.89 5.89"/><circle cx="16.6" cy="15.89" r="3"/><circle cx="8.11" cy="7.4" r="3"/><circle cx="12.35" cy="11.65" r="3"/><circle cx="13.91" cy="5.85" r="3"/><circle cx="18.15" cy="10.09" r="3"/><circle cx="6.56" cy="13.2" r="3"/><circle cx="10.8" cy="17.44" r="3"/><circle cx="5" cy="19" r="3"/>',
  citrus: '<path d="M21.66 17.67a1.08 1.08 0 0 1-.04 1.6A12 12 0 0 1 4.73 2.38a1.1 1.1 0 0 1 1.61-.04z"/><path d="M19.65 15.66A8 8 0 0 1 8.35 4.34"/><path d="m14 10-5.5 5.5"/><path d="M14 17.85V10H6.15"/>',
  carrot: '<path d="M15 16a1 1 0 0 0-7-7q-4 4-5.987 12.385a.5.5 0 0 0 .602.602Q11 20 15 16l-3-3"/><path d="M15 9q4 4 7 0-3-4-7 0 4-4 0-7-4 3 0 7"/><path d="m8 15-2.58-2.58"/>',
  bean: '<path d="M10.165 6.598C9.954 7.478 9.64 8.36 9 9c-.64.64-1.521.954-2.402 1.165A6 6 0 0 0 8 22c7.732 0 14-6.268 14-14a6 6 0 0 0-11.835-1.402Z"/><path d="M5.341 10.62a4 4 0 1 0 5.279-5.28"/>',
  nut: '<path d="M16.847 5.847 20 9a7.23 7.23 0 011.551 7.516C21.241 17.352 21 17.932 21 19v1a1 1 0 01-1 1h-1c-1.069 0-1.648.242-2.485.552A7.2 7.2 0 019.002 20l-3.155-3.153"/><path d="M18.21 5.43c-1.71.69-5.07 1.07-6.71 1.07.46 1.38.91 2.74.61 4.88a.88.88 0 01-.73.74c-1.78.28-3.54-.17-4.88-.62 0 1.64-.38 5-1.07 6.71-.21.52-.82.55-1.17.12A10 10 0 0118.33 4.26c.43.35.4.97-.12 1.17"/><path d="M4.93 4.93 3 3a.7.7 0 010-1"/>',
  vegan: '<path d="M16 8q6 0 6-6-6 0-6 6"/><path d="M17.41 3.59a10 10 0 1 0 3 3"/><path d="M2 2a26.6 26.6 0 0 1 10 20c.9-6.82 1.5-9.5 4-14"/>',
  cookie: '<path d="M11 17h.01"/><path d="M11.496 2c.324-.016.558.292.529.615a4 4 0 004.235 4.368.713.713 0 01.758.757 4 4 0 004.366 4.237c.323-.03.63.204.614.527a10 10 0 01-2.915 6.566A1 1 0 114.93 4.918 10 10 0 0111.496 2"/><path d="M12 12h.01"/><path d="M16 16h.01"/><path d="M16 3h.01"/><path d="M21 4h.01"/><path d="M21 8h.01"/><path d="M7 14h.01"/><path d="M9 8h.01"/>',
  donut: '<path d="M20.5 10a2.5 2.5 0 0 1-2.4-3H18a2.95 2.95 0 0 1-2.6-4.4 10 10 0 1 0 6.3 7.1c-.3.2-.8.3-1.2.3"/><circle cx="12" cy="12" r="3"/>',
  cake: '<path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8"/><path d="M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1"/><path d="M2 21h20"/><path d="M7 8v3"/><path d="M12 8v3"/><path d="M17 8v3"/><path d="M7 4h.01"/><path d="M12 4h.01"/><path d="M17 4h.01"/>',
  "cake-slice": '<path d="M16 13H3"/><path d="M16 17H3"/><path d="m7.2 7.9-3.388 2.5A2 2 0 0 0 3 12.01V20a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-8.654c0-2-2.44-6.026-6.44-8.026a1 1 0 0 0-1.082.057L10.4 5.6"/><circle cx="9" cy="7" r="2"/>',
  cupcake: '<path d="M12 22v-9"/><path d="M14 4h1a3 3 0 013 3l-.004.125A4 4 0 0121 11v2"/><path d="m15.5 22 1.5-9"/><path d="M21 13a1 1 0 01.919 1.394l-2.74 6.394A2 2 0 0117.34 22H6.659a2 2 0 01-1.838-1.212l-2.74-6.394A1 1 0 013 13z"/><path d="M3 13v-2a4 4 0 013.003-3.875L6 7a3 3 0 013-3h1"/><path d="M8.5 22 7 13"/><circle cx="12" cy="4" r="2"/>',
  candy: '<path d="M10 7v10.9"/><path d="M14 6.1V17"/><path d="M16 7V3a1 1 0 0 1 1.707-.707 2.5 2.5 0 0 0 2.152.717 1 1 0 0 1 1.131 1.131 2.5 2.5 0 0 0 .717 2.152A1 1 0 0 1 21 8h-4"/><path d="M16.536 7.465a5 5 0 0 0-7.072 0l-2 2a5 5 0 0 0 0 7.07 5 5 0 0 0 7.072 0l2-2a5 5 0 0 0 0-7.07"/><path d="M8 17v4a1 1 0 0 1-1.707.707 2.5 2.5 0 0 0-2.152-.717 1 1 0 0 1-1.131-1.131 2.5 2.5 0 0 0-.717-2.152A1 1 0 0 1 3 16h4"/>',
  lollipop: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M11 11a2 2 0 0 0 4 0 4 4 0 0 0-8 0 6 6 0 0 0 12 0"/>',
  popsicle: '<path d="M18.6 14.4c.8-.8.8-2 0-2.8l-8.1-8.1a4.95 4.95 0 1 0-7.1 7.1l8.1 8.1c.9.7 2.1.7 2.9-.1Z"/><path d="m22 22-5.5-5.5"/>',
  "ice-cream-cone": '<path d="m7 11 4.08 10.35a1 1 0 0 0 1.84 0L17 11"/><path d="M17 7A5 5 0 0 0 7 7"/><path d="M17 7a2 2 0 0 1 0 4H7a2 2 0 0 1 0-4"/>',
  "ice-cream-bowl": '<path d="M12 17c5 0 8-2.69 8-6H4c0 3.31 3 6 8 6m-4 4h8m-4-3v3M5.14 11a3.5 3.5 0 1 1 6.71 0"/><path d="M12.14 11a3.5 3.5 0 1 1 6.71 0"/><path d="M15.5 6.5a3.5 3.5 0 1 0-7 0"/>',
  popcorn: '<path d="M18 8a2 2 0 0 0 0-4 2 2 0 0 0-4 0 2 2 0 0 0-4 0 2 2 0 0 0-4 0 2 2 0 0 0 0 4"/><path d="M10 22 9 8"/><path d="m14 22 1-14"/><path d="M20 8c.5 0 .9.4.8 1l-2.6 12c-.1.5-.7 1-1.2 1H7c-.6 0-1.1-.4-1.2-1L3.2 9c-.1-.6.3-1 .8-1Z"/>',
  milk: '<path d="M8 2h8"/><path d="M9 2v2.789a4 4 0 0 1-.672 2.219l-.656.984A4 4 0 0 0 7 10.212V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-9.789a4 4 0 0 0-.672-2.219l-.656-.984A4 4 0 0 1 15 4.788V2"/><path d="M7 15a6.472 6.472 0 0 1 5 0 6.47 6.47 0 0 0 5 0"/>',
  "cup-soda": '<path d="m6 8 1.75 12.28a2 2 0 0 0 2 1.72h4.54a2 2 0 0 0 2-1.72L18 8"/><path d="M5 8h14"/><path d="M7 15a6.47 6.47 0 0 1 5 0 6.47 6.47 0 0 0 5 0"/><path d="m12 8 1-6h2"/>',
  "glass-water": '<path d="M5.116 4.104A1 1 0 0 1 6.11 3h11.78a1 1 0 0 1 .994 1.105L17.19 20.21A2 2 0 0 1 15.2 22H8.8a2 2 0 0 1-2-1.79z"/><path d="M6 12a5 5 0 0 1 6 0 5 5 0 0 0 6 0"/>',
  beer: '<path d="M17 11h1a3 3 0 0 1 0 6h-1"/><path d="M9 12v6"/><path d="M13 12v6"/><path d="M14 7.5c-1 0-1.44.5-3 .5s-2-.5-3-.5-1.72.5-2.5.5a2.5 2.5 0 0 1 0-5c.78 0 1.57.5 2.5.5S9.44 2 11 2s2 1.5 3 1.5 1.72-.5 2.5-.5a2.5 2.5 0 0 1 0 5c-.78 0-1.5-.5-2.5-.5Z"/><path d="M5 8v12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8"/>',
  wine: '<path d="M8 22h8"/><path d="M7 10h10"/><path d="M12 15v7"/><path d="M12 15a5 5 0 0 0 5-5c0-2-.5-4-2-8H9c-1.5 4-2 6-2 8a5 5 0 0 0 5 5Z"/>',
  "bottle-wine": '<path d="M10 3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v2a6 6 0 0 0 1.2 3.6l.6.8A6 6 0 0 1 17 13v8a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-8a6 6 0 0 1 1.2-3.6l.6-.8A6 6 0 0 0 10 5z"/><path d="M17 13h-4a1 1 0 0 0-1 1v3a1 1 0 0 0 1 1h4"/>',
  "car-side": '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>',
  "car-taxi-front": '<path d="M10 2h4"/><path d="m21 8-2 2-1.5-3.7A2 2 0 0 0 15.646 5H8.4a2 2 0 0 0-1.903 1.257L5 10 3 8"/><path d="M7 14h.01"/><path d="M17 14h.01"/><rect width="18" height="8" x="3" y="10" rx="2"/><path d="M5 18v2"/><path d="M19 18v2"/>',
  van: '<path d="M13 6v5a1 1 0 0 0 1 1h6.102a1 1 0 0 1 .712.298l.898.91a1 1 0 0 1 .288.702V17a1 1 0 0 1-1 1h-3"/><path d="M5 18H3a1 1 0 0 1-1-1V8a2 2 0 0 1 2-2h12c1.1 0 2.1.8 2.4 1.8l1.176 4.2"/><path d="M9 18h5"/><circle cx="16" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  truck: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  "train-front": '<path d="M8 3.1V7a4 4 0 0 0 8 0V3.1"/><path d="m9 15-1-1"/><path d="m15 15 1-1"/><path d="M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5Z"/><path d="m8 19-2 3"/><path d="m16 19 2 3"/>',
  "train-track": '<path d="M2 17 17 2"/><path d="m2 14 8 8"/><path d="m5 11 8 8"/><path d="m8 8 8 8"/><path d="m11 5 8 8"/><path d="m14 2 8 8"/><path d="M7 22 22 7"/>',
  "cable-car": '<path d="M10 3h.01"/><path d="M14 2h.01"/><path d="m2 9 20-5"/><path d="M12 12V6.5"/><rect width="16" height="10" x="4" y="12" rx="3"/><path d="M9 12v5"/><path d="M15 12v5"/><path d="M4 17h16"/>',
  motorbike: '<path d="m18 14-1-3"/><path d="m3 9 6 2a2 2 0 0 1 2-2h2a2 2 0 0 1 1.99 1.81"/><path d="M8 17h3a1 1 0 0 0 1-1 6 6 0 0 1 6-6 1 1 0 0 0 1-1v-.75A5 5 0 0 0 17 5"/><circle cx="19" cy="17" r="3"/><circle cx="5" cy="17" r="3"/>',
  scooter: '<path d="M21 4h-3.5l2 11.05"/><path d="M6.95 17h5.142c.523 0 .95-.406 1.063-.916a6.5 6.5 0 0 1 5.345-5.009"/><circle cx="19.5" cy="17.5" r="2.5"/><circle cx="4.5" cy="17.5" r="2.5"/>',
  airplane: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
  helicopter: '<path d="M11 17v4"/><path d="M14 3v8a2 2 0 0 0 2 2h5.865"/><path d="M17 17v4"/><path d="M18 17a4 4 0 0 0 4-4 8 6 0 0 0-8-6 6 5 0 0 0-6 5v3a2 2 0 0 0 2 2z"/><path d="M2 10v5"/><path d="M6 3h16"/><path d="M7 21h14"/><path d="M8 13H2"/>',
  rocket: '<path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09"/><path d="M9 12a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.4 22.4 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 .05 5 .05"/>',
  ship: '<path d="M12 2v2"/><path d="M12 9.189V13"/><path d="M19 12V6a2 2 0 00-2-2H7a2 2 0 00-2 2v6"/><path d="M19.38 19A11.6 11.6 0 0021 13l-8.188-3.639a2 2 0 00-1.624 0L3 13.001a11.6 11.6 0 002.81 7.76"/><path d="M2 20c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1s1.2 1 2.5 1c2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/>',
  sailboat: '<path d="M10 2v15"/><path d="M7 22a4 4 0 0 1-4-4 1 1 0 0 1 1-1h16a1 1 0 0 1 1 1 4 4 0 0 1-4 4z"/><path d="M9.159 2.46a1 1 0 0 1 1.521-.193l9.977 8.98A1 1 0 0 1 20 13H4a1 1 0 0 1-.824-1.567z"/>',
  anchor: '<path d="M12 6v16"/><path d="m19 13 2-1a9 9 0 0 1-18 0l2 1"/><path d="M9 11h6"/><circle cx="12" cy="4" r="2"/>',
  tractor: '<path d="m10 11 11 .9a1 1 0 0 1 .8 1.1l-.665 4.158a1 1 0 0 1-.988.842H20"/><path d="M16 18h-5"/><path d="M18 5a1 1 0 0 0-1 1v5.573"/><path d="M3 4h8.129a1 1 0 0 1 .99.863L13 11.246"/><path d="M4 11V4"/><path d="M7 15h.01"/><path d="M8 10.1V4"/><circle cx="18" cy="18" r="2"/><circle cx="7" cy="15" r="5"/>',
  caravan: '<path d="M18 19V9a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v8a2 2 0 0 0 2 2h2"/><path d="M2 9h3a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H2"/><path d="M22 17v1a1 1 0 0 1-1 1H10v-9a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v9"/><circle cx="8" cy="19" r="2"/>',
  "ev-charger": '<path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-6.998a2 2 0 0 0-.59-1.42L18 5"/><path d="M14 21V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v16"/><path d="M2 21h13"/><path d="M3 7h11"/><path d="m9 11-2 3h3l-2 3"/>',
  "traffic-cone": '<path d="M16.05 10.966a5 2.5 0 0 1-8.1 0"/><path d="m16.923 14.049 4.48 2.04a1 1 0 0 1 .001 1.831l-8.574 3.9a2 2 0 0 1-1.66 0l-8.574-3.91a1 1 0 0 1 0-1.83l4.484-2.04"/><path d="M16.949 14.14a5 2.5 0 1 1-9.9 0L10.063 3.5a2 2 0 0 1 3.874 0z"/><path d="M9.194 6.57a5 2.5 0 0 0 5.61 0"/>',
  "square-parking": '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 17V7h4a3 3 0 0 1 0 6H9"/>',
  "parking-meter": '<path d="M11 15h2"/><path d="M12 12v3"/><path d="M12 19v3"/><path d="M15.282 19a1 1 0 0 0 .948-.68l2.37-6.988a7 7 0 1 0-13.2 0l2.37 6.988a1 1 0 0 0 .948.68z"/><path d="M9 9a3 3 0 1 1 6 0"/>',
  route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
  footprints: '<path d="M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z"/><path d="M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z"/><path d="M16 17h4"/><path d="M4 13h4"/>',
  "shopping-basket": '<path d="m15 11-1 9"/><path d="m19 11-4-7"/><path d="M2 11h20"/><path d="m3.5 11 1.6 7.4a2 2 0 0 0 2 1.6h9.8a2 2 0 0 0 2-1.6l1.7-7.4"/><path d="M4.5 15.5h15"/><path d="m5 11 4-7"/><path d="m9 11 1 9"/>',
  store: '<path d="M15 21v-5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5"/><path d="M17.774 10.31a1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.451 0 1.12 1.12 0 0 0-1.548 0 2.5 2.5 0 0 1-3.452 0 1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.77-3.248l2.889-4.184A2 2 0 0 1 7 2h10a2 2 0 0 1 1.653.873l2.895 4.192a2.5 2.5 0 0 1-3.774 3.244"/><path d="M4 10.95V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8.05"/>',
  package: '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><polyline points="3.29 7 12 12 20.71 7"/><path d="m7.5 4.27 9 5.15"/>',
  tags: '<path d="M13.172 2a2 2 0 0 1 1.414.586l6.71 6.71a2.4 2.4 0 0 1 0 3.408l-4.592 4.592a2.4 2.4 0 0 1-3.408 0l-6.71-6.71A2 2 0 0 1 6 9.172V3a1 1 0 0 1 1-1z"/><path d="M2 7v6.172a2 2 0 0 0 .586 1.414l6.71 6.71a2.4 2.4 0 0 0 3.191.193"/><circle cx="10.5" cy="6.5" r=".5" fill="currentColor"/>',
  barcode: '<path d="M3 5v14"/><path d="M8 5v14"/><path d="M12 5v14"/><path d="M17 5v14"/><path d="M21 5v14"/>',
  "sport-shoe": '<path d="m15 10.42 4.8-5.07"/><path d="M19 18h3"/><path d="M9.5 22 21.414 9.415A2 2 0 0 0 21.2 6.4l-5.61-4.208A1 1 0 0 0 14 3v2a2 2 0 0 1-1.394 1.906L8.677 8.053A1 1 0 0 0 8 9c-.155 6.393-2.082 9-4 9a2 2 0 0 0 0 4h14"/>',
  glasses: '<circle cx="6" cy="15" r="4"/><circle cx="18" cy="15" r="4"/><path d="M14 15a2 2 0 0 0-2-2 2 2 0 0 0-2 2"/><path d="M2.5 13 5 7c.7-1.3 1.4-2 3-2"/><path d="M21.5 13 19 7c-.7-1.3-1.5-2-3-2"/>',
  watch: '<path d="M12 10v2.2l1.6 1"/><path d="m16.13 7.66-.81-4.05a2 2 0 0 0-2-1.61h-2.68a2 2 0 0 0-2 1.61l-.78 4.05"/><path d="m7.88 16.36.8 4a2 2 0 0 0 2 1.61h2.72a2 2 0 0 0 2-1.61l.81-4.05"/><circle cx="12" cy="12" r="6"/>',
  handbag: '<path d="M2.048 18.566A2 2 0 0 0 4 21h16a2 2 0 0 0 1.952-2.434l-2-9A2 2 0 0 0 18 8H6a2 2 0 0 0-1.952 1.566z"/><path d="M8 11V6a4 4 0 0 1 8 0v5"/>',
  backpack: '<path d="M4 10a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M8 10h8"/><path d="M8 18h8"/><path d="M8 22v-6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v6"/><path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/>',
  smartphone: '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
  monitor: '<rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/>',
  speaker: '<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M12 6h.01"/><circle cx="12" cy="14" r="4"/><path d="M12 14h.01"/>',
  printer: '<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
  sofa: '<path d="M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3"/><path d="M2 16a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z"/><path d="M4 18v2"/><path d="M20 18v2"/><path d="M12 4v9"/>',
  lamp: '<path d="M12 12v6"/><path d="M4.077 10.615A1 1 0 0 0 5 12h14a1 1 0 0 0 .923-1.385l-3.077-7.384A2 2 0 0 0 15 2H9a2 2 0 0 0-1.846 1.23Z"/><path d="M8 20a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1z"/>',
  "badge-percent": '<path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="m15 9-6 6"/><path d="M9 9h.01"/><path d="M15 15h.01"/>',
  "ticket-percent": '<path d="M2 9a3 3 0 1 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 1 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M9 9h.01"/><path d="m15 9-6 6"/><path d="M15 15h.01"/>',
  bed: '<path d="M2 4v16"/><path d="M2 8h18a2 2 0 0 1 2 2v10"/><path d="M2 17h20"/><path d="M6 8v9"/>',
  bath: '<path d="M10 4 8 6"/><path d="M17 19v2"/><path d="M2 12h20"/><path d="M7 19v2"/><path d="M9 5 7.621 3.621A2.121 2.121 0 0 0 4 5v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/>',
  "shower-head": '<path d="m4 4 2.5 2.5"/><path d="M13.5 6.5a4.95 4.95 0 0 0-7 7"/><path d="M15 5 5 15"/><path d="M14 17v.01"/><path d="M10 16v.01"/><path d="M13 13v.01"/><path d="M16 10v.01"/><path d="M11 20v.01"/><path d="M17 14v.01"/><path d="M20 11v.01"/>',
  toilet: '<path d="M7 12h13a1 1 0 0 1 1 1 5 5 0 0 1-5 5h-.598a.5.5 0 0 0-.424.765l1.544 2.47a.5.5 0 0 1-.424.765H5.402a.5.5 0 0 1-.424-.765L7 18"/><path d="M8 18a5 5 0 0 1-5-5V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8"/>',
  "washing-machine": '<path d="M3 6h3"/><path d="M17 6h.01"/><rect width="18" height="20" x="3" y="2" rx="2"/><circle cx="12" cy="13" r="5"/><path d="M12 18a2.5 2.5 0 0 0 0-5 2.5 2.5 0 0 1 0-5"/>',
  refrigerator: '<path d="M5 6a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6Z"/><path d="M5 10h14"/><path d="M15 7v6"/>',
  microwave: '<rect width="20" height="15" x="2" y="4" rx="2"/><rect width="8" height="7" x="6" y="8" rx="1"/><path d="M18 8v7"/><path d="M6 19v2"/><path d="M18 19v2"/>',
  "air-vent": '<path d="M18 17.5a2.5 2.5 0 1 1-4 2.03V12"/><path d="M6 12H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 8h12"/><path d="M6.6 15.572A2 2 0 1 0 10 17v-5"/>',
  fan: '<path d="M10.827 16.379a6.082 6.082 0 0 1-8.618-7.002l5.412 1.45a6.082 6.082 0 0 1 7.002-8.618l-1.45 5.412a6.082 6.082 0 0 1 8.618 7.002l-5.412-1.45a6.082 6.082 0 0 1-7.002 8.618l1.45-5.412Z"/><path d="M12 12v.01"/>',
  heater: '<path d="M11 8c2-3-2-3 0-6"/><path d="M15.5 8c2-3-2-3 0-6"/><path d="M6 10h.01"/><path d="M6 14h.01"/><path d="M10 16v-4"/><path d="M14 16v-4"/><path d="M18 16v-4"/><path d="M20 6a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3"/><path d="M5 20v2"/><path d="M19 20v2"/>',
  thermometer: '<path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"/>',
  plug: '<path d="M12 22v-5"/><path d="M15 8V2"/><path d="M17 8a1 1 0 0 1 1 1v4a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1z"/><path d="M9 8V2"/>',
  "plug-zap": '<path d="M6.3 20.3a2.4 2.4 0 0 0 3.4 0L12 18l-6-6-2.3 2.3a2.4 2.4 0 0 0 0 3.4Z"/><path d="m2 22 3-3"/><path d="M7.5 13.5 10 11"/><path d="M10.5 16.5 13 14"/><path d="m18 3-4 4h6l-4 4"/>',
  lightbulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  flame: '<path d="M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4"/>',
  router: '<rect width="20" height="8" x="2" y="14" rx="2"/><path d="M6.01 18H6"/><path d="M10.01 18H10"/><path d="M15 10v4"/><path d="M17.84 7.17a4 4 0 0 0-5.66 0"/><path d="M20.66 4.34a8 8 0 0 0-11.31 0"/>',
  "key-round": '<path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"/><circle cx="16.5" cy="7.5" r=".5" fill="currentColor"/>',
  "door-open": '<path d="M10 21H2"/><path d="M10 3H7a2 2 0 00-2 2v16"/><path d="M14 12h.01"/><path d="M19 21V5a2 2 0 00-1.675-1.974l-6.163-1.013A1 1 0 0010 3v18a1 1 0 001.124.992z"/><path d="M22 21h-3"/>',
  fence: '<path d="M4 3 2 5v15c0 .6.4 1 1 1h2c.6 0 1-.4 1-1V5Z"/><path d="M6 8h4"/><path d="M6 18h4"/><path d="m12 3-2 2v15c0 .6.4 1 1 1h2c.6 0 1-.4 1-1V5Z"/><path d="M14 8h4"/><path d="M14 18h4"/><path d="m20 3-2 2v15c0 .6.4 1 1 1h2c.6 0 1-.4 1-1V5Z"/>',
  hammer: '<path d="m15 12-9.373 9.373a1 1 0 0 1-3.001-3L12 9"/><path d="m18 15 4-4"/><path d="m21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172v-.344a2 2 0 0 0-.586-1.414l-1.657-1.657A6 6 0 0 0 12.516 3H9l1.243 1.243A6 6 0 0 1 12 8.485V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5"/>',
  drill: '<path d="M10 18a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H5a3 3 0 0 1-3-3 1 1 0 0 1 1-1z"/><path d="M13 10H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1l-.81 3.242a1 1 0 0 1-.97.758H8"/><path d="M14 4h3a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-3"/><path d="M18 6h4"/><path d="m5 10-2 8"/><path d="m7 18 2-8"/>',
  "paint-roller": '<rect width="16" height="6" x="2" y="2" rx="2"/><path d="M10 16v-2a2 2 0 0 1 2-2h8a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect width="4" height="6" x="8" y="16" rx="1"/>',
  paintbrush: '<path d="m14.622 17.897-10.68-2.913"/><path d="M18.376 2.622a1 1 0 1 1 3.002 3.002L17.36 9.643a.5.5 0 0 0 0 .707l.944.944a2.41 2.41 0 0 1 0 3.408l-.944.944a.5.5 0 0 1-.707 0L8.354 7.348a.5.5 0 0 1 0-.707l.944-.944a2.41 2.41 0 0 1 3.408 0l.944.944a.5.5 0 0 0 .707 0z"/><path d="M9 8c-1.804 2.71-3.97 3.46-6.583 3.948a.507.507 0 0 0-.302.819l7.32 8.883a1 1 0 0 0 1.185.204C12.735 20.405 16 16.792 16 15"/>',
  "trash-2": '<path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  recycle: '<path d="M7 19H4.815a1.83 1.83 0 0 1-1.57-.881 1.785 1.785 0 0 1-.004-1.784L7.196 9.5"/><path d="M11 19h8.203a1.83 1.83 0 0 0 1.556-.89 1.784 1.784 0 0 0 0-1.775l-1.226-2.12"/><path d="m14 16-3 3 3 3"/><path d="M8.293 13.596 7.196 9.5 3.1 10.598"/><path d="m9.344 5.811 1.093-1.892A1.83 1.83 0 0 1 11.985 3a1.784 1.784 0 0 1 1.546.888l3.943 6.843"/><path d="m13.378 9.633 4.096 1.098 1.097-4.096"/>',
  broom: '<path d="M13.5 10.5 22 2"/><path d="M14.734 13.841a2 2 0 00-.314-2.42L12.58 9.58a2 2 0 00-2.421-.314l-7.657 4.461A1 1 0 002.3 15.3l6.403 6.403a1 1 0 001.571-.204z"/><path d="m5 18 2-2"/><path d="m7.699 10.7 5.602 5.601"/>',
  "robot-vacuum": '<path d="M11 17h2"/><path d="M12 12h.01"/><path d="M17 12a5 5 0 00-10 0"/><path d="M19 2v2.8"/><path d="M2 5h2.8"/><path d="M22 5h-2.8"/><path d="M5 2v2.8"/><circle cx="12" cy="12" r="10"/>',
  cctv: '<path d="M16.75 12h3.632a1 1 0 0 1 .894 1.447l-2.034 4.069a1 1 0 0 1-1.708.134l-2.124-2.97"/><path d="M17.106 9.053a1 1 0 0 1 .447 1.341l-3.106 6.211a1 1 0 0 1-1.342.447L3.61 12.3a2.92 2.92 0 0 1-1.3-3.91L3.69 5.6a2.92 2.92 0 0 1 3.92-1.3z"/><path d="M2 19h3.76a2 2 0 0 0 1.8-1.1L9 15"/><path d="M2 21v-4"/><path d="M7 9h.01"/>',
  mailbox: '<path d="M22 17a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9.5C2 7 4 5 6.5 5H18c2.2 0 4 1.8 4 4v8Z"/><polyline points="15,9 18,9 18,11"/><path d="M6.5 5C9 5 11 7 11 9.5V17a2 2 0 0 1-2 2"/><line x1="6" x2="7" y1="10" y2="10"/>',
  warehouse: '<path d="M18 21V10a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1v11"/><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 1.132-1.803l7.95-3.974a2 2 0 0 1 1.837 0l7.948 3.974A2 2 0 0 1 22 8z"/><path d="M6 13h12"/><path d="M6 17h12"/>',
  "lamp-desk": '<path d="M10.293 2.293a1 1 0 0 1 1.414 0l2.5 2.5 5.994 1.227a1 1 0 0 1 .506 1.687l-7 7a1 1 0 0 1-1.687-.506l-1.227-5.994-2.5-2.5a1 1 0 0 1 0-1.414z"/><path d="m14.207 4.793-3.414 3.414"/><path d="M3 20a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="m9.086 6.5-4.793 4.793a1 1 0 0 0-.18 1.17L7 18"/>',
  "satellite-dish": '<path d="M18 12a6 6 0 00-6-6"/><path d="M2.824 10.459a8 8 0 0010.717 10.717c.558-.276.623-1.012.183-1.452l-9.448-9.448c-.44-.44-1.176-.375-1.452.183"/><path d="M22 12A10 10 0 0012 2"/><path d="m9 15 4-4"/>',
  "heart-pulse": '<path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5"/><path d="M3.22 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27"/>',
  activity: '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
  stethoscope: '<path d="M11 2v2"/><path d="M5 2v2"/><path d="M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1"/><path d="M8 15a6 6 0 0 0 12 0v-3"/><circle cx="20" cy="10" r="2"/>',
  syringe: '<path d="m18 2 4 4"/><path d="m17 7 3-3"/><path d="M19 9 8.7 19.3c-1 1-2.5 1-3.4 0l-.6-.6c-1-1-1-2.5 0-3.4L15 5"/><path d="m9 11 4 4"/><path d="m5 19-3 3"/><path d="m14 4 6 6"/>',
  tablets: '<circle cx="7" cy="7" r="5"/><circle cx="17" cy="17" r="5"/><path d="M12 17h10"/><path d="m3.46 10.54 7.08-7.08"/>',
  bandage: '<path d="M10 10.01h.01"/><path d="M10 14.01h.01"/><path d="M14 10.01h.01"/><path d="M14 14.01h.01"/><path d="M18 6v12"/><path d="M6 6v12"/><rect x="2" y="6" width="20" height="12" rx="2"/>',
  hospital: '<path d="M12 7v4"/><path d="M14 21v-3a2 2 0 0 0-4 0v3"/><path d="M14 9h-4"/><path d="M18 11h2a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h2"/><path d="M18 21V5a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16"/>',
  ambulance: '<path d="M10 10H6"/><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.28a1 1 0 0 0-.684-.948l-1.923-.641a1 1 0 0 1-.578-.502l-1.539-3.076A1 1 0 0 0 16.382 8H14"/><path d="M8 8v4"/><path d="M9 18h6"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
  ear: '<path d="M6 8.5a6.5 6.5 0 1 1 13 0c0 6-6 6-6 10a3.5 3.5 0 1 1-7 0"/><path d="M15 8.5a2.5 2.5 0 0 0-5 0v1a2 2 0 1 1 0 4"/>',
  brain: '<path d="M12 18V5"/><path d="M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4"/><path d="M17.598 6.5A3 3 0 1 0 12 5a3 3 0 1 0-5.598 1.5"/><path d="M17.997 5.125a4 4 0 0 1 2.526 5.77"/><path d="M18 18a4 4 0 0 0 2-7.464"/><path d="M19.967 17.483A4 4 0 1 1 12 18a4 4 0 1 1-7.967-.517"/><path d="M6 18a4 4 0 0 1-2-7.464"/><path d="M6.003 5.125a4 4 0 0 0-2.526 5.77"/>',
  toothbrush: '<path d="M15 11c-2 2-4 2-6 4l-7 7"/><path d="m22 4-7.414 7.414-2-2A2 2 0 0114 6c0-.512.196-1.024.586-1.414A2 2 0 0116 4a2 2 0 013.262-1.552l2.152 2.138"/>',
  "pill-bottle": '<path d="M18 11h-4a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h4"/><path d="M6 7v13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7"/><rect width="16" height="5" x="4" y="2" rx="1"/>',
  "biceps-flexed": '<path d="M12.409 13.017A5 5 0 0 1 22 15c0 3.866-4 7-9 7-4.077 0-8.153-.82-10.371-2.462-.426-.316-.631-.832-.62-1.362C2.118 12.723 2.627 2 10 2a3 3 0 0 1 3 3 2 2 0 0 1-2 2c-1.105 0-1.64-.444-2-1"/><path d="M15 14a5 5 0 0 0-7.584 2"/><path d="M9.964 6.825C8.019 7.977 9.5 13 8 15"/>',
  "person-standing": '<circle cx="12" cy="5" r="1"/><path d="m9 20 3-6 3 6"/><path d="m6 8 6 2 6-2"/><path d="M12 10v4"/>',
  volleyball: '<path d="M11 7a16 16 20 0 1 10.98 4.362"/><path d="M12 12a13 13 0 0 1-8.66 5"/><path d="M16.83 13.634a16 16 0 0 1-9.267 7.328"/><path d="M20.66 17A13 13 0 0 0 12 12a13 13 0 0 1 0-10"/><path d="M8.17 15.366a16 16 0 0 1-1.713-11.69"/><circle cx="12" cy="12" r="10"/>',
  medal: '<path d="M7.21 15 2.66 7.14a2 2 0 0 1 .13-2.2L4.4 2.8A2 2 0 0 1 6 2h12a2 2 0 0 1 1.6.8l1.6 2.14a2 2 0 0 1 .14 2.2L16.79 15"/><path d="M11 12 5.12 2.2"/><path d="m13 12 5.88-9.8"/><path d="M8 7h8"/><circle cx="12" cy="17" r="5"/><path d="M12 18v-2h-.5"/>',
  "flower-2": '<path d="M12 5a3 3 0 1 1 3 3m-3-3a3 3 0 1 0-3 3m3-3v1M9 8a3 3 0 1 0 3 3M9 8h1m5 0a3 3 0 1 1-3 3m3-3h-1m-2 3v-1"/><circle cx="12" cy="8" r="2"/><path d="M12 10v12"/><path d="M12 22c4.2 0 7-1.667 7-5-4.2 0-7 1.667-7 5Z"/><path d="M12 22c-4.2 0-7-1.667-7-5 4.2 0 7 1.667 7 5Z"/>',
  accessibility: '<circle cx="16" cy="4" r="1"/><path d="m18 19 1-7-6 1"/><path d="m5 8 3-3 5.5 3-2.36 3.5"/><path d="M4.24 14.5a5 5 0 0 0 6.88 6"/><path d="M13.76 17.5a5 5 0 0 0-6.88-6"/>',
  scale: '<path d="M12 3v18"/><path d="m19 8 3 8a5 5 0 0 1-6 0zV7"/><path d="M3 7h1a17 17 0 0 0 8-2 17 17 0 0 0 8 2h1"/><path d="m5 8 3 8a5 5 0 0 1-6 0zV7"/><path d="M7 21h10"/>',
  "spray-can": '<path d="M3 3h.01"/><path d="M7 5h.01"/><path d="M11 7h.01"/><path d="M3 7h.01"/><path d="M7 9h.01"/><path d="M3 11h.01"/><rect width="4" height="4" x="15" y="5"/><path d="m19 9 2 2v10c0 .6-.4 1-1 1h-6c-.6 0-1-.4-1-1V11l2-2"/><path d="m13 14 8-2"/><path d="m13 19 8-2"/>',
  clapperboard: '<path d="m12.296 3.464 3.02 3.956"/><path d="M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3z"/><path d="M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="m6.18 5.276 3.1 3.899"/>',
  headphones: '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/>',
  mic: '<path d="M12 19v3"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><rect x="9" y="2" width="6" height="13" rx="3"/>',
  "mic-vocal": '<path d="m11 7.601-5.994 8.19a1 1 0 0 0 .1 1.298l.817.818a1 1 0 0 0 1.314.087L15.09 12"/><path d="M16.5 21.174C15.5 20.5 14.372 20 13 20c-2.058 0-3.928 2.356-6 2-2.072-.356-2.775-3.369-1.5-4.5"/><circle cx="16" cy="7" r="5"/>',
  guitar: '<path d="m11.9 12.1 4.514-4.514"/><path d="M20.1 2.3a1 1 0 0 0-1.4 0l-1.114 1.114A2 2 0 0 0 17 4.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 17.828 7h1.344a2 2 0 0 0 1.414-.586L21.7 5.3a1 1 0 0 0 0-1.4z"/><path d="m6 16 2 2"/><path d="M8.23 9.85A3 3 0 0 1 11 8a5 5 0 0 1 5 5 3 3 0 0 1-1.85 2.77l-.92.38A2 2 0 0 0 12 18a4 4 0 0 1-4 4 6 6 0 0 1-6-6 4 4 0 0 1 4-4 2 2 0 0 0 1.85-1.23z"/>',
  piano: '<path d="M10 13v4"/><path d="M14 13v4"/><path d="M18 13v4"/><path d="M2 13h20"/><path d="M22 11.5A3.5 3.5 0 0018.5 8a3.52 3.52 0 01-3.173-2A7 7 0 002 9v10a2 2 0 002 2h16a2 2 0 002-2z"/><path d="M6 13v4"/>',
  drum: '<path d="m2 2 8 8"/><path d="m22 2-8 8"/><ellipse cx="12" cy="9" rx="10" ry="5"/><path d="M7 13.4v7.9"/><path d="M12 14v8"/><path d="M17 13.4v7.9"/><path d="M2 9v8a10 5 0 0 0 20 0V9"/>',
  drama: '<path d="M10 11h.01"/><path d="M14 6h.01"/><path d="M18 6h.01"/><path d="M6.5 13.1h.01"/><path d="M22 5c0 9-4 12-6 12s-6-3-6-12c0-2 2-3 6-3s6 1 6 3"/><path d="M17.4 9.9c-.8.8-2 .8-2.8 0"/><path d="M10.1 7.1C9 7.2 7.7 7.7 6 8.6c-3.5 2-4.7 3.9-3.7 5.6 4.5 7.8 9.5 8.4 11.2 7.4.9-.5 1.9-2.1 1.9-4.7"/><path d="M9.1 16.5c.3-1.1 1.4-1.7 2.4-1.4"/>',
  "party-popper": '<path d="M5.8 11.3 2 22l10.7-3.79"/><path d="M4 3h.01"/><path d="M22 8h.01"/><path d="M15 2h.01"/><path d="M22 20h.01"/><path d="m22 2-2.24.75a2.9 2.9 0 0 0-1.96 3.12c.1.86-.57 1.63-1.45 1.63h-.38c-.86 0-1.6.6-1.76 1.44L14 10"/><path d="m22 13-.82-.33c-.86-.34-1.82.2-1.98 1.11c-.11.7-.72 1.22-1.43 1.22H17"/><path d="m11 2 .33.82c.34.86-.2 1.82-1.11 1.98C9.52 4.9 9 5.52 9 6.23V7"/><path d="M11 13c1.93 1.93 2.83 4.17 2 5-.83.83-3.07-.07-5-2-1.93-1.93-2.83-4.17-2-5 .83-.83 3.07.07 5 2Z"/>',
  video: '<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  radio: '<path d="M16.247 7.761a6 6 0 0 1 0 8.478"/><path d="M19.075 4.933a10 10 0 0 1 0 14.134"/><path d="M4.925 19.067a10 10 0 0 1 0-14.134"/><path d="M7.753 16.239a6 6 0 0 1 0-8.478"/><circle cx="12" cy="12" r="2"/>',
  podcast: '<path d="M12 17v4"/><path d="M18 11a6 6 0 00-3-5.197"/><path d="M2 11a10 10 0 015-8.662"/><path d="M22 11a10 10 0 00-5-8.662"/><path d="M6 11a6 6 0 013-5.197"/><path d="M9 21h6"/><rect x="10" y="9" width="4" height="8" rx="2"/>',
  palette: '<path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z"/><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/>',
  library: '<path d="m16 6 4 14"/><path d="M12 6v14"/><path d="M8 8v12"/><path d="M4 4v16"/>',
  newspaper: '<path d="M15 18h-5"/><path d="M18 14h-8"/><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-4 0v-9a2 2 0 0 1 2-2h2"/><rect width="8" height="4" x="10" y="6" rx="1"/>',
  "tv-minimal-play": '<path d="M15.033 9.44a.647.647 0 0 1 0 1.12l-4.065 2.352a.645.645 0 0 1-.968-.56V7.648a.645.645 0 0 1 .967-.56z"/><path d="M7 21h10"/><rect width="20" height="14" x="2" y="3" rx="2"/>',
  "disc-3": '<circle cx="12" cy="12" r="10"/><path d="M6 12c0-1.7.7-3.2 1.8-4.2"/><circle cx="12" cy="12" r="2"/><path d="M18 12c0 1.7-.7 3.2-1.8 4.2"/>',
  "ferris-wheel": '<circle cx="12" cy="12" r="2"/><path d="M12 2v4"/><path d="m6.8 15-3.5 2"/><path d="m20.7 7-3.5 2"/><path d="M6.8 9 3.3 7"/><path d="m20.7 17-3.5-2"/><path d="m9 22 3-8 3 8"/><path d="M8 22h8"/><path d="M18 18.7a9 9 0 1 0-12 0"/>',
  "roller-coaster": '<path d="M6 19V5"/><path d="M10 19V6.8"/><path d="M14 19v-7.8"/><path d="M18 5v4"/><path d="M18 19v-6"/><path d="M22 19V9"/><path d="M2 19V9a4 4 0 0 1 4-4c2 0 4 1.33 6 4s4 4 6 4a4 4 0 1 0-3-6.65"/>',
  "gamepad-2": '<line x1="6" x2="10" y1="11" y2="11"/><line x1="8" x2="8" y1="9" y2="13"/><line x1="15" x2="15.01" y1="12" y2="12"/><line x1="18" x2="18.01" y1="10" y2="10"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z"/>',
  "gamepad-directional": '<path d="M11.146 15.854a1.207 1.207 0 0 1 1.708 0l1.56 1.56A2 2 0 0 1 15 18.828V21a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-2.172a2 2 0 0 1 .586-1.414z"/><path d="M18.828 15a2 2 0 0 1-1.414-.586l-1.56-1.56a1.207 1.207 0 0 1 0-1.708l1.56-1.56A2 2 0 0 1 18.828 9H21a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1z"/><path d="M6.586 14.414A2 2 0 0 1 5.172 15H3a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h2.172a2 2 0 0 1 1.414.586l1.56 1.56a1.207 1.207 0 0 1 0 1.708z"/><path d="M9 3a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2.172a2 2 0 0 1-.586 1.414l-1.56 1.56a1.207 1.207 0 0 1-1.708 0l-1.56-1.56A2 2 0 0 1 9 5.172z"/>',
  joystick: '<path d="M21 17a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v2a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-2Z"/><path d="M6 15v-2"/><path d="M12 15V9"/><circle cx="12" cy="6" r="3"/>',
  keyboard: '<path d="M10 8h.01"/><path d="M12 12h.01"/><path d="M14 8h.01"/><path d="M16 12h.01"/><path d="M18 8h.01"/><path d="M6 8h.01"/><path d="M7 16h10"/><path d="M8 12h.01"/><rect width="20" height="16" x="2" y="4" rx="2"/>',
  mouse: '<rect x="5" y="2" width="14" height="20" rx="7"/><path d="M12 6v4"/>',
  dices: '<rect width="12" height="12" x="2" y="10" rx="2" ry="2"/><path d="m17.92 14 3.5-3.5a2.24 2.24 0 0 0 0-3l-5-4.92a2.24 2.24 0 0 0-3 0L10 6"/><path d="M6 18h.01"/><path d="M10 14h.01"/><path d="M15 6h.01"/><path d="M18 9h.01"/>',
  puzzle: '<path d="M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z"/>',
  "chess-pawn": '<path d="M5 20a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z"/><path d="m14.5 10 1.5 8"/><path d="M7 10h10"/><path d="m8 18 1.5-8"/><circle cx="12" cy="6" r="4"/>',
  "chess-knight": '<path d="M5 20a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z"/><path d="M16.5 18c1-2 2.5-5 2.5-9a7 7 0 0 0-7-7H6.635a1 1 0 0 0-.768 1.64L7 5l-2.32 5.802a2 2 0 0 0 .95 2.526l2.87 1.456"/><path d="m15 5 1.425-1.425"/><path d="m17 8 1.53-1.53"/><path d="M9.713 12.185 7 18"/>',
  "chess-king": '<path d="M4 20a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="m6.7 18-1-1C4.35 15.682 3 14.09 3 12a5 5 0 0 1 4.95-5c1.584 0 2.7.455 4.05 1.818C13.35 7.455 14.466 7 16.05 7A5 5 0 0 1 21 12c0 2.082-1.359 3.673-2.7 5l-1 1"/><path d="M10 4h4"/><path d="M12 2v6.818"/>',
  "chess-rook": '<path d="M5 20a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z"/><path d="M10 2v2"/><path d="M14 2v2"/><path d="m17 18-1-9"/><path d="M6 2v5a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V2"/><path d="M6 4h12"/><path d="m7 18 1-9"/>',
  "playing-cards": '<path d="M14.832 8.445a1 1 0 00-1.589-.098l-2.075 3.098a1 1 0 000 1.11l2 3a1 1 0 001.664 0l2-3a1 1 0 000-1.11z"/><path d="m7.18 20.827-5-11a2 2 0 01.993-2.647L7 5.44"/><rect x="7" y="2" width="14" height="20" rx="2"/>',
  spade: '<path d="M12 18v4"/><path d="M2 14.499a5.5 5.5 0 0 0 9.591 3.675.6.6 0 0 1 .818.001A5.5 5.5 0 0 0 22 14.5c0-2.29-1.5-4-3-5.5l-5.492-5.312a2 2 0 0 0-3-.02L5 8.999c-1.5 1.5-3 3.2-3 5.5"/>',
  club: '<path d="M17.28 9.05a5.5 5.5 0 1 0-10.56 0A5.5 5.5 0 1 0 12 17.66a5.5 5.5 0 1 0 5.28-8.6Z"/><path d="M12 17.66L12 22"/>',
  diamond: '<path d="M2.7 10.3a2.41 2.41 0 0 0 0 3.41l7.59 7.59a2.41 2.41 0 0 0 3.41 0l7.59-7.59a2.41 2.41 0 0 0 0-3.41l-7.59-7.59a2.41 2.41 0 0 0-3.41 0Z"/>',
  swords: '<path d="m13 19 6-6"/><path d="M14.5 17.5 3.586 6.586A2 2 0 013 5.172V3h2.172a2 2 0 011.414.586L17.5 14.5"/><path d="m14.828 6.172 2.586-2.586A2 2 0 0118.828 3H21v2.172a2 2 0 01-.586 1.414l-2.586 2.586"/><path d="m16 16 4 4"/><path d="m19 21 2-2"/><path d="m5 14 4 4"/><path d="m5 21-2-2"/><path d="M7.5 16.5 4 20"/>',
  sword: '<path d="m11 19-6-6"/><path d="m5 21-2-2"/><path d="m8 16-4 4"/><path d="M9.5 17.5 20.414 6.586A2 2 0 0021 5.172V3h-2.172a2 2 0 00-1.414.586L6.5 14.5"/>',
  "wand-sparkles": '<path d="m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72"/><path d="m14 7 3 3"/><path d="M5 6v4"/><path d="M19 14v4"/><path d="M10 2v2"/><path d="M7 8H3"/><path d="M21 16h-4"/><path d="M11 3H9"/>',
  ghost: '<path d="M15 10v1"/><path d="M7.528 20.472a1.6 1.6 0 012.277 0l1.057 1.056a1.6 1.6 0 002.276 0l1.057-1.056a1.6 1.6 0 012.277 0l1.114 1.114a1.4 1.4 0 002.414-1V10a8 8 0 00-16 0v10.586a1.4 1.4 0 002.414 1z"/><path d="M9 10v1"/>',
  skull: '<path d="m12.5 17-.5-1-.5 1h1z"/><path d="M15 22a1 1 0 0 0 1-1v-1a2 2 0 0 0 1.56-3.25 8 8 0 1 0-11.12 0A2 2 0 0 0 8 20v1a1 1 0 0 0 1 1z"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="12" r="1"/>',
  bomb: '<circle cx="11" cy="13" r="9"/><path d="M14.35 4.65 16.3 2.7a2.41 2.41 0 0 1 3.4 0l1.6 1.6a2.4 2.4 0 0 1 0 3.4l-1.95 1.95"/><path d="m22 2-1.5 1.5"/>',
  trophy: '<path d="M10 14.66V17a1 1 0 0 1-1 1 2 2 0 0 0-2 2v2"/><path d="M14 14.66V17a1 1 0 0 0 1 1 2 2 0 0 1 2 2v2"/><path d="M17.916 10H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3"/><path d="M4 22h16"/><path d="M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z"/><path d="M6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  crosshair: '<circle cx="12" cy="12" r="10"/><line x1="22" x2="18" y1="12" y2="12"/><line x1="6" x2="2" y1="12" y2="12"/><line x1="12" x2="12" y1="6" y2="2"/><line x1="12" x2="12" y1="22" y2="18"/>',
  "plane-takeoff": '<path d="M2 22h20"/><path d="M6.36 17.4 4 17l-2-4 1.1-.55a2 2 0 0 1 1.8 0l.17.1a2 2 0 0 0 1.8 0L8 12 5 6l.9-.45a2 2 0 0 1 2.09.2l4.02 3a2 2 0 0 0 2.1.2l4.19-2.06a2.41 2.41 0 0 1 1.73-.17L21 7a1.4 1.4 0 0 1 .87 1.99l-.38.76c-.23.46-.6.84-1.07 1.08L7.58 17.2a2 2 0 0 1-1.22.18Z"/>',
  "tickets-plane": '<path d="M10.5 17h1.227a2 2 0 0 0 1.345-.52L18 12"/><path d="m12 13.5 3.794.506"/><path d="m3.173 8.18 11-5a2 2 0 0 1 2.647.993L18.56 8"/><path d="M6 10V8"/><path d="M6 14v1"/><path d="M6 19v2"/><rect x="2" y="8" width="20" height="13" rx="2"/>',
  luggage: '<path d="M6 20a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2"/><path d="M8 18V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v14"/><path d="M10 20h4"/><circle cx="16" cy="20" r="2"/><circle cx="8" cy="20" r="2"/>',
  map: '<path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"/><path d="M15 5.764v15"/><path d="M9 3.236v15"/>',
  "map-pin": '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  compass: '<circle cx="12" cy="12" r="10"/><path d="m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z"/>',
  tent: '<path d="M3.5 21 14 3"/><path d="M20.5 21 10 3"/><path d="M15.5 21 12 15l-3.5 6"/><path d="M2 21h20"/>',
  "tree-palm": '<path d="M13 8c0-2.76-2.46-5-5.5-5S2 5.24 2 8h2l1-1 1 1h4"/><path d="M13 7.14A5.82 5.82 0 0 1 16.5 6c3.04 0 5.5 2.24 5.5 5h-3l-1-1-1 1h-3"/><path d="M5.89 9.71c-2.15 2.15-2.3 5.47-.35 7.43l4.24-4.25.7-.7.71-.71 2.12-2.12c-1.95-1.96-5.27-1.8-7.42.35"/><path d="M11 15.5c.5 2.5-.17 4.5-1 6.5h4c2-5.5-.5-12-1-14"/>',
  mountain: '<path d="m8 3 4 8 5-5 5 15H2L8 3z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  snowflake: '<path d="m10 20-1.25-2.5L6 18"/><path d="M10 4 8.75 6.5 6 6"/><path d="m14 20 1.25-2.5L18 18"/><path d="m14 4 1.25 2.5L18 6"/><path d="m17 21-3-6h-4"/><path d="m17 3-3 6 1.5 3"/><path d="M2 12h6.5L10 9"/><path d="m20 10-1.5 2 1.5 2"/><path d="M22 12h-6.5L14 15"/><path d="m4 10 1.5 2L4 14"/><path d="m7 21 3-6-1.5-3"/><path d="m7 3 3 6h4"/>',
  waves: '<path d="M2 12q2.5 2 5 0t5 0 5 0 5 0"/><path d="M2 19q2.5 2 5 0t5 0 5 0 5 0"/><path d="M2 5q2.5 2 5 0t5 0 5 0 5 0"/>',
  binoculars: '<path d="M10 10h4"/><path d="M19 7V4a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1v3"/><path d="M20 21a2 2 0 0 0 2-2v-3.851c0-1.39-2-2.962-2-4.829V8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v11a2 2 0 0 0 2 2z"/><path d="M 22 16 L 2 16"/><path d="M4 21a2 2 0 0 1-2-2v-3.851c0-1.39 2-2.962 2-4.829V8a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v11a2 2 0 0 1-2 2z"/><path d="M9 7V4a1 1 0 0 0-1-1H6a1 1 0 0 0-1 1v3"/>',
  castle: '<path d="M10 5V3"/><path d="M14 5V3"/><path d="M15 21v-3a3 3 0 0 0-6 0v3"/><path d="M18 3v8"/><path d="M18 5H6"/><path d="M22 11H2"/><path d="M22 9v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9"/><path d="M6 3v8"/>',
  signpost: '<path d="M12 13v8"/><path d="M12 3v3"/><path d="M2.354 10.354a1.207 1.207 0 0 1 0-1.708l2.06-2.06A2 2 0 0 1 5.828 6h12.344a2 2 0 0 1 1.414.586l2.06 2.06a1.207 1.207 0 0 1 0 1.708l-2.06 2.06a2 2 0 0 1-1.414.586H5.828a2 2 0 0 1-1.414-.586z"/>',
  "fishing-rod": '<path d="M4 11h1"/><path d="M8 15a2 2 0 0 1-4 0V3a1 1 0 0 1 1-1h.5C14 2 20 9 20 18v4"/><circle cx="18" cy="18" r="2"/>',
  "flame-kindling": '<path d="M12 2c1 3 2.5 3.5 3.5 4.5A5 5 0 0 1 17 10a5 5 0 1 1-10 0c0-.3 0-.6.1-.9a2 2 0 1 0 3.3-2C8 4.5 11 2 12 2Z"/><path d="m5 22 14-4"/><path d="m5 18 14 4"/>',
  "book-open": '<path d="M12 5v16"/><path d="M20.001 19A2 2 0 0022 17V5a2 2 0 00-1.999-2L16 3.002A5 5 0 0012 5a5 5 0 00-4-2H4a2 2 0 00-2 2v12a2 2 0 001.999 2H8a5 5 0 014 2 5 5 0 014-2z"/>',
  school: '<path d="M14 21v-3a2 2 0 0 0-4 0v3"/><path d="M18 4.933V21"/><path d="m4 6 7.106-3.79a2 2 0 0 1 1.788 0L20 6"/><path d="m6 11-3.52 2.147a1 1 0 0 0-.48.854V19a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a1 1 0 0 0-.48-.853L18 11"/><path d="M6 4.933V21"/><circle cx="12" cy="9" r="2"/>',
  pencil: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
  "notebook-pen": '<path d="M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4"/><path d="M2 6h4"/><path d="M2 10h4"/><path d="M2 14h4"/><path d="M2 18h4"/><path d="M21.378 5.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z"/>',
  calculator: '<rect width="16" height="20" x="4" y="2" rx="2"/><line x1="8" x2="16" y1="6" y2="6"/><line x1="16" x2="16" y1="14" y2="18"/><path d="M16 10h.01"/><path d="M12 10h.01"/><path d="M8 10h.01"/><path d="M12 14h.01"/><path d="M8 14h.01"/><path d="M12 18h.01"/><path d="M8 18h.01"/>',
  presentation: '<path d="M2 3h20"/><path d="M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3"/><path d="m7 21 5-5 5 5"/>',
  mail: '<path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7"/><rect x="2" y="4" width="20" height="16" rx="2"/>',
  "file-text": '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  clipboard: '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
  ruler: '<path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z"/><path d="m14.5 12.5 2-2"/><path d="m11.5 9.5 2-2"/><path d="m8.5 6.5 2-2"/><path d="m17.5 15.5 2-2"/>',
  microscope: '<path d="M6 18h8"/><path d="M3 22h18"/><path d="M14 22a7 7 0 1 0 0-14h-1"/><path d="M9 14h2"/><path d="M9 12a2 2 0 0 1-2-2V6h6v4a2 2 0 0 1-2 2Z"/><path d="M12 6V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3"/>',
  "flask-conical": '<path d="M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2"/><path d="M6.453 15h11.094"/><path d="M8.5 2h7"/>',
  atom: '<circle cx="12" cy="12" r="1"/><path d="M20.2 20.2c2.04-2.03.02-7.36-4.5-11.9-4.54-4.52-9.87-6.54-11.9-4.5-2.04 2.03-.02 7.36 4.5 11.9 4.54 4.52 9.87 6.54 11.9 4.5Z"/><path d="M15.7 15.7c4.52-4.54 6.54-9.87 4.5-11.9-2.03-2.04-7.36-.02-11.9 4.5-4.52 4.54-6.54 9.87-4.5 11.9 2.03 2.04 7.36.02 11.9-4.5Z"/>',
  languages: '<path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/>',
  "id-card": '<path d="M13 19a4 4 0 00-8 0"/><path d="M16 10h2"/><path d="M16 14h2"/><circle cx="9" cy="12" r="3"/><rect x="2" y="5" width="20" height="14" rx="2"/>',
  handshake: '<path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2"/><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"/><path d="M3 4h8"/>',
  "hard-hat": '<path d="M10 10V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5"/><path d="M14 6a6 6 0 0 1 6 6v3"/><path d="M4 15v-3a6 6 0 0 1 6-6"/><rect x="2" y="15" width="20" height="4" rx="1"/>',
  factory: '<path d="M12 16h.01"/><path d="M16 16h.01"/><path d="M3 19a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5a.5.5 0 0 0-.769-.422l-4.462 2.844A.5.5 0 0 1 15 10.5v-2a.5.5 0 0 0-.769-.422L9.77 10.922A.5.5 0 0 1 9 10.5V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2z"/><path d="M8 16h.01"/>',
  "building-2": '<path d="M10 12h4"/><path d="M10 8h4"/><path d="M14 21v-3a2 2 0 0 0-4 0v3"/><path d="M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2"/><path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16"/>',
  baby: '<path d="M10 16c.5.3 1.2.5 2 .5s1.5-.2 2-.5"/><path d="M15 12h.01"/><path d="M19.38 6.813A9 9 0 0 1 20.8 10.2a2 2 0 0 1 0 3.6 9 9 0 0 1-17.6 0 2 2 0 0 1 0-3.6A9 9 0 0 1 12 3c2 0 3.5 1.1 3.5 2.5s-.9 2.5-2 2.5c-.8 0-1.5-.4-1.5-1"/><path d="M9 12h.01"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><path d="M16 3.128a4 4 0 0 1 0 7.744"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><circle cx="9" cy="7" r="4"/>',
  "heart-handshake": '<path d="M19.414 14.414C21 12.828 22 11.5 22 9.5a5.5 5.5 0 0 0-9.591-3.676.6.6 0 0 1-.818.001A5.5 5.5 0 0 0 2 9.5c0 2.3 1.5 4 3 5.5l5.535 5.362a2 2 0 0 0 2.879.052 2.12 2.12 0 0 0-.004-3 2.124 2.124 0 1 0 3-3 2.124 2.124 0 0 0 3.004 0 2 2 0 0 0 0-2.828l-1.881-1.882a2.41 2.41 0 0 0-3.409 0l-1.71 1.71a2 2 0 0 1-2.828 0 2 2 0 0 1 0-2.828l2.823-2.762"/>',
  "hand-heart": '<path d="M11 14h2a2 2 0 0 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 16"/><path d="m14.45 13.39 5.05-4.694C20.196 8 21 6.85 21 5.75a2.75 2.75 0 0 0-4.797-1.837.276.276 0 0 1-.406 0A2.75 2.75 0 0 0 11 5.75c0 1.2.802 2.248 1.5 2.946L16 11.95"/><path d="m2 15 6 6"/><path d="m7 20 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a1 1 0 0 0-2.75-2.91"/>',
  dog: '<path d="M11.25 16.25h1.5L12 17z"/><path d="M16 14v.5"/><path d="M4.42 11.247A13.152 13.152 0 0 0 4 14.556C4 18.728 7.582 21 12 21s8-2.272 8-6.444a11.702 11.702 0 0 0-.493-3.309"/><path d="M8 14v.5"/><path d="M8.5 8.5c-.384 1.05-1.083 2.028-2.344 2.5-1.931.722-3.576-.297-3.656-1-.113-.994 1.177-6.53 4-7 1.923-.321 3.651.845 3.651 2.235A7.497 7.497 0 0 1 14 5.277c0-1.39 1.844-2.598 3.767-2.277 2.823.47 4.113 6.006 4 7-.08.703-1.725 1.722-3.656 1-1.261-.472-1.855-1.45-2.239-2.5"/>',
  cat: '<path d="M12 5c.67 0 1.35.09 2 .26 1.78-2 5.03-2.84 6.42-2.26 1.4.58-.42 7-.42 7 .57 1.07 1 2.24 1 3.44C21 17.9 16.97 21 12 21s-9-3-9-7.56c0-1.25.5-2.4 1-3.44 0 0-1.89-6.42-.5-7 1.39-.58 4.72.23 6.5 2.23A9.04 9.04 0 0 1 12 5Z"/><path d="M8 14v.5"/><path d="M16 14v.5"/><path d="M11.25 16.25h1.5L12 17l-.75-.75Z"/>',
  bird: '<path d="M16 7h.01"/><path d="M3.4 18H12a8 8 0 0 0 8-8V7a4 4 0 0 0-7.28-2.3L2 20"/><path d="m20 7 2 .5-2 .5"/><path d="M10 18v3"/><path d="M14 17.75V21"/><path d="M7 18a6 6 0 0 0 3.84-10.61"/>',
  rabbit: '<path d="M13 16a3 3 0 0 1 2.24 5"/><path d="M18 12h.01"/><path d="M18 21h-8a4 4 0 0 1-4-4 7 7 0 0 1 7-7h.2L9.6 6.4a1 1 0 1 1 2.8-2.8L15.8 7h.2c3.3 0 6 2.7 6 6v1a2 2 0 0 1-2 2h-1a3 3 0 0 0-3 3"/><path d="M20 8.54V4a2 2 0 1 0-4 0v3"/><path d="M7.612 12.524a3 3 0 1 0-1.6 4.3"/>',
  turtle: '<path d="m12 10 2 4v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3a8 8 0 1 0-16 0v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3l2-4h4Z"/><path d="M4.82 7.9 8 10"/><path d="M15.18 7.9 12 10"/><path d="M16.93 10H20a2 2 0 0 1 0 4H2"/>',
  "fish-symbol": '<path d="M2 16s9-15 20-4C11 23 2 8 2 8"/>',
  bone: '<path d="M17 10c.7-.7 1.69 0 2.5 0a2.5 2.5 0 1 0 0-5 .5.5 0 0 1-.5-.5 2.5 2.5 0 1 0-5 0c0 .81.7 1.8 0 2.5l-7 7c-.7.7-1.69 0-2.5 0a2.5 2.5 0 0 0 0 5c.28 0 .5.22.5.5a2.5 2.5 0 1 0 5 0c0-.81-.7-1.8 0-2.5Z"/>',
  flower: '<circle cx="12" cy="12" r="3"/><path d="M12 16.5A4.5 4.5 0 1 1 7.5 12 4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 1 1 4.5 4.5 4.5 4.5 0 1 1-4.5 4.5"/><path d="M12 7.5V9"/><path d="M7.5 12H9"/><path d="M16.5 12H15"/><path d="M12 16.5V15"/><path d="m8 8 1.88 1.88"/><path d="M14.12 9.88 16 8"/><path d="m8 16 1.88-1.88"/><path d="M14.12 14.12 16 16"/>',
  "toy-brick": '<rect width="18" height="12" x="3" y="8" rx="1"/><path d="M10 8V5c0-.6-.4-1-1-1H6a1 1 0 0 0-1 1v3"/><path d="M19 8V5c0-.6-.4-1-1-1h-3a1 1 0 0 0-1 1v3"/>',
  blocks: '<path d="M10 22V7a1 1 0 0 0-1-1H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5a1 1 0 0 0-1-1H2"/><rect x="14" y="2" width="8" height="8" rx="1"/>',
  church: '<path d="M10 9h4"/><path d="M12 7v5"/><path d="M14 21v-3a2 2 0 0 0-4 0v3"/><path d="m18 9 3.52 2.147a1 1 0 0 1 .48.854V19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6.999a1 1 0 0 1 .48-.854L6 9"/><path d="M6 21V7a1 1 0 0 1 .376-.782l5-3.999a1 1 0 0 1 1.249.001l5 4A1 1 0 0 1 18 7v14"/>',
  ribbon: '<path d="M12 11.22C11 9.997 10 9 10 8a2 2 0 0 1 4 0c0 1-.998 2.002-2.01 3.22"/><path d="m12 18 2.57-3.5"/><path d="M6.243 9.016a7 7 0 0 1 11.507-.009"/><path d="M9.35 14.53 12 11.22"/><path d="M9.35 14.53C7.728 12.246 6 10.221 6 7a6 5 0 0 1 12 0c-.005 3.22-1.778 5.235-3.43 7.5l3.557 4.527a1 1 0 0 1-.203 1.43l-1.894 1.36a1 1 0 0 1-1.384-.215L12 18l-2.679 3.593a1 1 0 0 1-1.39.213l-1.865-1.353a1 1 0 0 1-.203-1.422z"/>',
  squirrel: '<path d="M15.236 22a3 3 0 0 0-2.2-5"/><path d="M16 20a3 3 0 0 1 3-3h1a2 2 0 0 0 2-2v-2a4 4 0 0 0-4-4V4"/><path d="M18 13h.01"/><path d="M18 6a4 4 0 0 0-4 4 7 7 0 0 0-7 7c0-5 4-5 4-10.5a4.5 4.5 0 1 0-9 0 2.5 2.5 0 0 0 5 0C7 10 3 11 3 17c0 2.8 2.2 5 5 5h10"/>',
  "credit-card": '<rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/><path d="M6 14h2"/>',
  banknote: '<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
  coins: '<path d="M13.744 17.736a6 6 0 1 1-7.48-7.48"/><path d="M15 6h1v4"/><path d="m6.134 14.768.866-.5 2 3.464"/><circle cx="16" cy="8" r="6"/>',
  "hand-coins": '<path d="M11 15h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 17"/><path d="m7 21 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9"/><path d="m2 16 6 6"/><circle cx="16" cy="9" r="2.9"/><circle cx="6" cy="5" r="3"/>',
  "circle-dollar-sign": '<circle cx="12" cy="12" r="10"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 18V6"/>',
  euro: '<path d="M4 10h12"/><path d="M4 14h9"/><path d="M19 6a7.7 7.7 0 0 0-5.2-2A7.9 7.9 0 0 0 6 12c0 4.4 3.5 8 7.8 8 2 0 3.8-.8 5.2-2"/>',
  "pound-sterling": '<path d="M18 7c0-5.333-8-5.333-8 0"/><path d="M10 7v14"/><path d="M6 21h12"/><path d="M6 13h10"/>',
  "japanese-yen": '<path d="M12 9.5V21m0-11.5L6 3m6 6.5L18 3"/><path d="M6 15h12"/><path d="M6 11h12"/>',
  "indian-rupee": '<path d="M6 3h12"/><path d="M6 8h12"/><path d="m6 13 8.5 8"/><path d="M6 13h3"/><path d="M9 13c6.667 0 6.667-10 0-10"/>',
  percent: '<line x1="19" x2="5" y1="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
  "trending-down": '<path d="M16 17h6v-6"/><path d="m22 17-8.5-8.5-5 5L2 7"/>',
  "chart-pie": '<path d="M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z"/><path d="M21.21 15.89A10 10 0 1 1 8 2.83"/>',
  "chart-column": '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  "chart-candlestick": '<path d="M9 5v4"/><rect width="4" height="6" x="7" y="9" rx="1"/><path d="M9 15v2"/><path d="M17 3v2"/><rect width="4" height="8" x="15" y="5" rx="1"/><path d="M17 13v3"/><path d="M3 3v16a2 2 0 0 0 2 2h16"/>',
  "chart-line": '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="m19 9-5 5-4-4-3 3"/>',
  vault: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/><path d="m7.9 7.9 2.7 2.7"/><circle cx="16.5" cy="7.5" r=".5" fill="currentColor"/><path d="m13.4 10.6 2.7-2.7"/><circle cx="7.5" cy="16.5" r=".5" fill="currentColor"/><path d="m7.9 16.1 2.7-2.7"/><circle cx="16.5" cy="16.5" r=".5" fill="currentColor"/><path d="m13.4 13.4 2.7 2.7"/><circle cx="12" cy="12" r="2"/>',
  "circle-question-mark": '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  ellipsis: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  flag: '<path d="M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528"/>',
  bell: '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>',
  calendar: '<path d="M8 2v3"/><path d="M16 2v3"/><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  leaf: '<path d="M11 20a10 10 0 0010-10 25.9 25.9 0 00-1.04-7.281 1 1 0 00-1.755-.325C15.833 5.5 13 5.5 9.8 6.1A7 7 0 0011 20"/><path d="M2 21a5 5 0 012.911-4.544C7.613 15.212 8.351 15.24 11 13"/>',
  "tree-pine": '<path d="m17 14 3 3.3a1 1 0 0 1-.7 1.7H4.7a1 1 0 0 1-.7-1.7L7 14h-.3a1 1 0 0 1-.7-1.7L9 9h-.2A1 1 0 0 1 8 7.3L12 3l4 4.3a1 1 0 0 1-.8 1.7H15l3 3.3a1 1 0 0 1-.7 1.7H17Z"/><path d="M12 22v-3"/>',
  moon: '<path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  cigarette: '<path d="M17 12H3a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h14"/><path d="M18 8c0-2.5-2-2.5-2-5"/><path d="M21 16a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M22 8c0-2.5-2-2.5-2-5"/><path d="M7 12v4"/>',
  smile: '<path d="M15 10V9"/><path d="M16.472 15a6 6 0 01-8.943 0"/><path d="M9 10V9"/><circle cx="12" cy="12" r="10"/>',
  "thumbs-up": '<path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/><path d="M7 10v12"/>',
  pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
  bookmark: '<path d="M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z"/>',
  infinity: '<path d="M6 16c5 0 7-8 12-8a4 4 0 0 1 0 8c-5 0-7-8-12-8a4 4 0 1 0 0 8"/>',
  hash: '<line x1="4" x2="20" y1="9" y2="9"/><line x1="4" x2="20" y1="15" y2="15"/><line x1="10" x2="8" y1="3" y2="21"/><line x1="16" x2="14" y1="3" y2="21"/>',
};
// The icon picker's 12 groups, in display order; every ICONS id is in exactly one.
const ICON_GROUPS = [
  {
    name: "Food & Drink",
    ids: [
      "food", "plate", "coffee", "glass", "boba", "utensils-crossed", "chef-hat", "cooking-pot", "soup",
      "salad", "sandwich", "hamburger", "pizza", "ham", "beef", "drumstick", "fish", "egg", "egg-fried",
      "croissant", "wheat", "apple", "banana", "cherry", "grape", "citrus", "carrot", "bean", "nut", "vegan",
      "cookie", "donut", "cake", "cake-slice", "cupcake", "candy", "lollipop", "popsicle", "ice-cream-cone",
      "ice-cream-bowl", "popcorn", "milk", "cup-soda", "glass-water", "beer", "wine", "bottle-wine"
    ],
  },
  {
    name: "Transport",
    ids: [
      "car", "car-side", "car-taxi-front", "van", "truck", "bus", "train-front", "train-track", "cable-car",
      "motorbike", "scooter", "bike", "plane", "airplane", "helicopter", "rocket", "ship", "sailboat",
      "anchor", "tractor", "caravan", "fuel", "ev-charger", "traffic-cone", "square-parking", "parking-meter",
      "route", "footprints"
    ],
  },
  {
    name: "Shopping",
    ids: [
      "cart", "bag", "shopping-basket", "store", "package", "tag", "tags", "barcode", "gift", "shirt",
      "sport-shoe", "glasses", "watch", "gem", "handbag", "backpack", "laptop", "smartphone", "monitor",
      "speaker", "printer", "sofa", "lamp", "badge-percent", "ticket-percent"
    ],
  },
  {
    name: "Home & Bills",
    ids: [
      "home", "bolt", "droplet", "wifi", "phone", "tv", "wrench", "bed", "bath", "shower-head", "toilet",
      "washing-machine", "refrigerator", "microwave", "air-vent", "fan", "heater", "thermometer", "plug",
      "plug-zap", "lightbulb", "flame", "router", "key-round", "door-open", "fence", "hammer", "drill",
      "paint-roller", "paintbrush", "trash-2", "recycle", "broom", "robot-vacuum", "cctv", "mailbox",
      "warehouse", "lamp-desk", "satellite-dish"
    ],
  },
  {
    name: "Health & Care",
    ids: [
      "heart", "pill", "medical", "dumbbell", "scissors", "heart-pulse", "activity", "stethoscope", "syringe",
      "tablets", "bandage", "hospital", "ambulance", "eye", "ear", "brain", "toothbrush", "pill-bottle",
      "biceps-flexed", "person-standing", "volleyball", "medal", "flower-2", "accessibility", "scale",
      "spray-can"
    ],
  },
  {
    name: "Entertainment",
    ids: [
      "film", "music", "ticket", "camera", "clapperboard", "headphones", "mic", "mic-vocal", "guitar", "piano",
      "drum", "drama", "party-popper", "video", "radio", "podcast", "palette", "library", "newspaper",
      "tv-minimal-play", "disc-3", "ferris-wheel", "roller-coaster"
    ],
  },
  {
    name: "Games",
    ids: [
      "gamepad", "gamepad-2", "gamepad-directional", "joystick", "keyboard", "mouse", "dice", "dices",
      "puzzle", "chess-pawn", "chess-knight", "chess-king", "chess-rook", "playing-cards", "spade", "club",
      "diamond", "swords", "sword", "wand-sparkles", "ghost", "skull", "bomb", "trophy", "target", "crosshair",
      "crown", "tacet", "slug", "steam", "apex"
    ],
  },
  {
    name: "Travel",
    ids: [
      "globe", "umbrella", "plane-takeoff", "tickets-plane", "luggage", "map", "map-pin", "compass", "tent",
      "tree-palm", "mountain", "sun", "snowflake", "waves", "binoculars", "castle", "signpost", "fishing-rod",
      "flame-kindling"
    ],
  },
  {
    name: "Education & Work",
    ids: [
      "book", "cap", "briefcase", "building", "book-open", "school", "pencil", "notebook-pen", "calculator",
      "presentation", "mail", "file-text", "clipboard", "ruler", "microscope", "flask-conical", "atom",
      "languages", "id-card", "handshake", "hard-hat", "factory", "building-2"
    ],
  },
  {
    name: "Family & Pets",
    ids: [
      "paw", "baby", "users", "heart-handshake", "hand-heart", "dog", "cat", "bird", "rabbit", "turtle",
      "fish-symbol", "bone", "flower", "toy-brick", "blocks", "church", "ribbon", "squirrel"
    ],
  },
  {
    name: "Money & Investments",
    ids: [
      "dollar", "wallet", "piggy", "bank", "chart", "bitcoin", "receipt", "shield", "credit-card", "banknote",
      "coins", "hand-coins", "circle-dollar-sign", "euro", "pound-sterling", "japanese-yen", "indian-rupee",
      "percent", "trending-down", "chart-pie", "chart-column", "chart-candlestick", "chart-line", "vault"
    ],
  },
  {
    name: "Others",
    ids: [
      "star", "sparkles", "circle-question-mark", "ellipsis", "flag", "bell", "calendar", "clock", "lock",
      "leaf", "tree-pine", "moon", "cloud", "cigarette", "smile", "thumbs-up", "pin", "bookmark", "infinity",
      "hash"
    ],
  },
];
// Every id of ICONS.
const ICON_IDS = Object.keys(ICONS);
function iconSvg(id, cls) {
  return (
    `<svg class="${cls || ""}" viewBox="0 0 24 24" fill="none" ` +
    `stroke="currentColor" stroke-width="2" stroke-linecap="round" ` +
    `stroke-linejoin="round">${ICONS[id] || ICONS.tag}</svg>`
  );
}

// People-icon library — separate from the category ICONS map. Used by the
// Settings People section and the DebtTrakr "Who" picker.
const PEOPLE_ICONS = {
  // Generic / age silhouettes
  person:    '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  man:       '<circle cx="12" cy="7" r="3.5"/><path d="M6 21v-5a6 6 0 0 1 12 0v5"/>',
  woman:     '<circle cx="12" cy="6.5" r="3"/><path d="M8 21l1.5-8h5L16 21M9.5 13l2.5 5 2.5-5"/>',
  boy:       '<circle cx="12" cy="7" r="2.8"/><path d="M9 5h6"/><path d="M7 21v-5a5 5 0 0 1 10 0v5"/>',
  girl:      '<circle cx="12" cy="7" r="2.8"/><path d="M9.5 5q-1.5 .5-2 2M14.5 5q1.5 .5 2 2"/><path d="M8 21l1.5-7h5L16 21M9.5 14l2.5 3 2.5-3"/>',
  child:     '<circle cx="12" cy="9" r="3"/><path d="M7 21v-4a5 5 0 0 1 10 0v4"/><path d="M10 9.5h.1M14 9.5h.1"/>',
  elder:     '<circle cx="12" cy="8" r="3.5"/><path d="M6 21v-3a6 6 0 0 1 12 0v3M9 8.5h.1M14.5 8.5h.1M10 11.5q2 1 4 0"/>',
  // Gender symbols
  female:    '<circle cx="12" cy="9" r="5"/><path d="M12 14v7M9 18h6"/>',
  male:      '<circle cx="10" cy="14" r="5"/><path d="M14 10l6-6M16 4h4v4"/>',
  nb:        '<circle cx="12" cy="13" r="4.5"/><path d="M12 8.5V3M9.5 5h5M10 18.5h4"/>',
  // Relationships / groups
  mother:    '<circle cx="8" cy="6.5" r="2.5"/><path d="M5 21l1.2-7h3.6L11 21M6.5 14l1.5 3 1.5-3"/><circle cx="17" cy="13" r="1.8"/><path d="M14 21v-4a3 3 0 0 1 6 0v4"/>',
  father:    '<circle cx="8" cy="6.5" r="2.5"/><path d="M4.5 21v-5a3.5 3.5 0 0 1 7 0v5"/><circle cx="17" cy="13" r="1.8"/><path d="M14 21v-4a3 3 0 0 1 6 0v4"/>',
  couple:    '<circle cx="8" cy="7.5" r="2.8"/><circle cx="16" cy="7.5" r="2.8"/><path d="M3 21v-3a4.5 4.5 0 0 1 9 0v3M12 21v-3a4.5 4.5 0 0 1 9 0v3"/>',
  family:    '<circle cx="7" cy="7" r="2.6"/><circle cx="17" cy="7" r="2.6"/><circle cx="12" cy="14" r="2"/><path d="M3 18v-2.5a3.5 3.5 0 0 1 7 0V18M14 18v-2.5a3.5 3.5 0 0 1 7 0V18M9.5 21v-2a2.5 2.5 0 0 1 5 0v2"/>',
  friend:    '<circle cx="7" cy="8" r="2.8"/><circle cx="17" cy="8" r="2.8"/><path d="M3 21v-3a4.4 4.4 0 0 1 8 0M13 21v-3a4.4 4.4 0 0 1 8 0M11 12.5l1 1.5 1-1.5a1.4 1.4 0 1 0-2 0z"/>',
  // Occupations
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/><path d="M3 12h18"/>',
  graduation:'<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11.5V16c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.5M22 9v6"/>',
  chef:      '<path d="M7 12h10v8a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1z"/><path d="M7 12a3 3 0 0 1-3-3 3 3 0 0 1 4-2.8A3.5 3.5 0 0 1 12 4a3.5 3.5 0 0 1 4 2.2A3 3 0 0 1 20 9a3 3 0 0 1-3 3"/>',
  doctor:    '<rect x="4" y="8" width="16" height="12" rx="2"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/><path d="M12 11v6M9 14h6"/>',
  worker:    '<path d="M3 18h18l-2-6a8 8 0 0 0-14 0z"/><path d="M11 4h2v4h-2zM3 18v2h18v-2"/>',
  // Tokens
  crown:     '<path d="M3 18h18M3 18l2-9 5 5 2-8 2 8 5-5 2 9"/>',
  star:      '<path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z"/>',
  heart:     '<path d="M20.8 5.6a5 5 0 0 0-7.1 0L12 7.3l-1.7-1.7a5 5 0 1 0-7.1 7.1L12 21l8.8-8.3a5 5 0 0 0 0-7.1z"/>',
  paw:       '<circle cx="6" cy="11" r="1.8"/><circle cx="10" cy="7" r="1.8"/><circle cx="14" cy="7" r="1.8"/><circle cx="18" cy="11" r="1.8"/><path d="M7 19a5 5 0 0 1 10 0c0 1.5-1.5 2.5-5 2.5S7 20.5 7 19z"/>',
};
const PEOPLE_ICON_IDS = Object.keys(PEOPLE_ICONS);

function personIconSvg(id, cls) {
  const path = PEOPLE_ICONS[id] || PEOPLE_ICONS.person;
  return (
    '<svg class="' + (cls || "") + '" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    path +
    '</svg>'
  );
}

function catIcon(type, name) {
  const c = findCat(type, name);
  return (c && c.icon) || "tag";
}

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

/* ---------------- Preferences (persist across sessions) ---------------- */
function savePrefs() {
  try {
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({
        view: currentView === "settings" || currentView === "catedit" ? "dashboard" : currentView,
        activeType,
        summaryMode,
        range: {
          type: range.type,
          offset: range.offset,
          start: range.start,
          end: range.end,
        },
      })
    );
  } catch {}
}
function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || "null");
    if (!p) return;
    if (p.range) {
      range.type = p.range.type || "month";
      range.offset = p.range.offset || 0;
      range.start = p.range.start || null;
      range.end = p.range.end || null;
    }
    if (p.activeType) activeType = p.activeType;
    if (p.summaryMode === "months" || p.summaryMode === "years") summaryMode = p.summaryMode;
    if (p.view) currentView = p.view;
  } catch {}
}

/* ---------------- Local store (offline, this device only) ---------------- */
const PALETTE = [
  "#7c5cff","#00d2b4","#ff6b81","#ffb84d","#4dabff",
  "#b06bff","#3ddc97","#ff8fa3","#ffd166","#5cd0ff",
  "#9b8cff","#2bb9a0","#e96e8a","#f0a93b","#6ba8ff",
];
const pickClr = (i) => PALETTE[i % PALETTE.length];
function defaultSettings() {
  const exp = [
    ["Food & Dining", ["Groceries","Restaurants","Coffee","Delivery"], "food"],
    ["Transport", ["Fuel","Public Transit","Taxi / Ride","Parking"], "car"],
    ["Housing", ["Rent","Mortgage","Maintenance","Furniture"], "home"],
    ["Utilities", ["Electricity","Water","Internet","Phone"], "bolt"],
    ["Shopping", ["Clothing","Electronics","Home","Gifts"], "cart"],
    ["Health", ["Pharmacy","Doctor","Fitness","Insurance"], "heart"],
    ["Entertainment", ["Streaming","Games","Events","Hobbies"], "film"],
    ["Travel", ["Flights","Hotels","Activities"], "plane"],
    ["Education", ["Courses","Books","Subscriptions"], "book"],
    ["Other", [], "tag"],
  ];
  const inv = [
    ["Stocks", ["Individual","ETF","Dividends"], "chart"],
    ["Crypto", ["Bitcoin","Ethereum","Altcoins"], "bitcoin"],
    ["Mutual Funds", ["Index","Active"], "briefcase"],
    ["Real Estate", ["Property","REIT"], "building"],
    ["Savings", ["Emergency Fund","High-Yield"], "piggy"],
    ["Retirement", ["401k","IRA","Pension"], "shield"],
    ["Other", [], "tag"],
  ];
  const rid = () => Math.random().toString(16).slice(2, 10);
  const build = (rows) =>
    rows.map(([name, subs, icon], i) => ({
      id: rid(), name, color: pickClr(i), icon: icon || "tag",
      subs: subs.map((s, j) => ({ id: rid(), name: s, color: pickClr(i + j + 3) })),
    }));
  return {
    theme: "default",
    headerIconFinance: null,
    headerIconDebt: null,
    headerIconFinanceChoice: "wallet",
    headerIconDebtChoice: "wallet",
    homeIcon: "wallet",
    homeIconCustom: null,
    defaultCurrency: "THB",
    debtShareLanguage: "en",
    currencies: ["THB", "USD", "EUR", "GBP", "INR", "PHP", "JPY", "AUD", "CAD"],
    expense: build(exp),
    investment: build(inv),
  };
}

// ECB reference-rate currencies — pairs where BOTH codes are in this set use
// Frankfurter; every other ISO currency converts via the currency-api fallback.
const ECB_CURRENCIES = new Set([
  "AUD","BGN","BRL","CAD","CHF","CNY","CZK","DKK","EUR","GBP","HKD","HUF",
  "IDR","ILS","INR","ISK","JPY","KRW","MXN","MYR","NOK","NZD","PHP","PLN",
  "RON","SEK","SGD","THB","TRY","USD","ZAR",
]);
function isRealCurrency(code) {
  if (!/^[A-Z]{3}$/.test(code)) return false;
  try {
    new Intl.NumberFormat("en", { style: "currency", currency: code });
    return true;
  } catch {
    return false;
  }
}
const isEcb = (c) => ECB_CURRENCIES.has(c);

let store = null;
function loadStore() {
  try {
    store = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
  } catch { store = null; }
  if (!store || typeof store !== "object") store = {};
  if (!store.settings) store.settings = defaultSettings();
  if (!store.settings.theme) store.settings.theme = "default";
  if (!store.settings.defaultCurrency) store.settings.defaultCurrency = "THB";
  if (!store.settings.debtShareLanguage) store.settings.debtShareLanguage = "en";
  if (typeof store.settings.fxMarkupPct !== "number")
    store.settings.fxMarkupPct = 0;
  if (!Array.isArray(store.settings.currencies) || !store.settings.currencies.length)
    store.settings.currencies = [
      "THB", "USD", "EUR", "GBP", "INR", "PHP", "JPY", "AUD", "CAD",
    ];
  if (!store.settings.currencies.includes(store.settings.defaultCurrency))
    store.settings.currencies.unshift(store.settings.defaultCurrency);
  if (!Array.isArray(store.settings.recurring)) store.settings.recurring = [];
  if (!Array.isArray(store.settings.people)) store.settings.people = [];
  if (!Array.isArray(store.records)) store.records = [];
  if (!Array.isArray(store.debts)) store.debts = [];
  if (!store.profile) store.profile = { displayName: "Me" };

  // Header-icon split: an older version had a single `settings.headerIcon`.
  // Move it into the MuniTrakr-mode slot and clear the old field.
  if (store.settings.headerIcon !== undefined) {
    if (store.settings.headerIconFinance === undefined) {
      store.settings.headerIconFinance = store.settings.headerIcon;
    }
    delete store.settings.headerIcon;
  }
  if (store.settings.headerIconFinance === undefined) store.settings.headerIconFinance = null;
  if (store.settings.headerIconDebt === undefined) store.settings.headerIconDebt = null;

  // Normalizes headerIconFinanceChoice/headerIconDebtChoice/homeIcon/homeIconCustom
  // in place (missing/invalid header choice inferred from the stored picture).
  migrateIconChoices(store.settings);
  // Main category colour on record cards: a missing / unknown value is "none".
  // (An older cached finance-helpers.js has no normalizeCardAccent: leave the
  // stored value alone — the cards then show nothing anyway.)
  if (typeof normalizeCardAccent === "function")
    store.settings.cardAccent = normalizeCardAccent(store.settings.cardAccent);

  // Migration: createdAt / updatedAt on records must be numeric ms — the
  // records-list sort tiebreaker uses (b.createdAt - a.createdAt). Records
  // generated by an old version of recurring.js wrote ISO strings, which
  // NaN'd the sort and pinned them to the top. Normalize legacy values.
  let migratedTimestamps = false;
  for (const r of store.records) {
    if (typeof r.createdAt === "string") {
      const t = Date.parse(r.createdAt);
      r.createdAt = Number.isFinite(t) ? t : 0;
      migratedTimestamps = true;
    }
    if (typeof r.updatedAt === "string") {
      const t = Date.parse(r.updatedAt);
      r.updatedAt = Number.isFinite(t) ? t : 0;
      migratedTimestamps = true;
    }
  }
  // Migration: every category and sub-category needs an id. Renames reach
  // records and rules only through reconcileRenames' id match (which skips
  // id-less entries), so heal any missing ones here — the old Settings screen
  // used to do it for categories when it opened; the view-only list doesn't.
  let healedIds = false;
  const takenIds = new Set();
  const cats = ["expense", "investment"]
    .map((t) => store.settings[t])
    .filter(Array.isArray)
    .flat()
    .filter((c) => c && typeof c === "object");
  cats.forEach((c) => {
    if (c.id) takenIds.add(c.id);
    if (Array.isArray(c.subs))
      c.subs.forEach((s) => { if (s && s.id) takenIds.add(s.id); });
  });
  const freshId = (prefix) => {
    let id;
    do { id = prefix + uid(); } while (takenIds.has(id));
    takenIds.add(id);
    return id;
  };
  cats.forEach((c) => {
    if (!c.id) { c.id = freshId("c"); healedIds = true; }
    if (Array.isArray(c.subs))
      c.subs.forEach((s) => {
        if (s && typeof s === "object" && !s.id) { s.id = freshId("s"); healedIds = true; }
      });
  });

  if (migratedTimestamps || healedIds) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(store));
      driveStoreWritten();
    } catch {}
  }
}
// Returns true when the write landed, false when storage refused it (e.g.
// full). Writers use commitStore() (below), which throws instead; only
// runConversion and applyBackupData still read this result themselves.
// Every fin_store write tells the Drive scheduler (changes waiting + 10 s).
function saveStore() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    return false;
  }
  driveStoreWritten();
  return true;
}

/* ---- Failed writes are never silent ----
   commitStore() is saveStore() that throws: when storage refuses the write it
   first reloads the store (so memory matches what is really saved again) and
   then throws a StorageFullError. Every route in api() that writes and every
   direct store writer uses it. showSaveError(err, editorErrorEl) shows one:
   in the editor's own error line when given (record #modalError, debt
   #debtError, rule #ruleError — the editor stays open), else in the top
   banner #appToast. It returns false, showing nothing, for any other error,
   so a caller's existing handling for those carries on. */
const SAVE_ERROR_MSG =
  "Couldn't save. Your phone's storage may be full. Nothing was changed.";
class StorageFullError extends Error {
  constructor(message) {
    super(message || SAVE_ERROR_MSG);
    this.name = "StorageFullError";
  }
}
function commitStore() {
  if (saveStore()) return;
  loadStore();
  throw new StorageFullError();
}
function showSaveError(err, editorErrorEl) {
  if (!(err instanceof StorageFullError)) return false;
  if (editorErrorEl) {
    editorErrorEl.style.color = "";
    editorErrorEl.textContent = err.message;
  } else {
    showAppToast(err.message);
  }
  return true;
}
// commitStore() for a caller that shows the failure itself: true when the
// write landed; on storage full it shows the message (in editorErrorEl when
// given, else the top banner) and returns false — each caller then decides
// whether to stop or carry on. Any other error is rethrown.
function commitOrShow(editorErrorEl) {
  try {
    commitStore();
    return true;
  } catch (err) {
    if (showSaveError(err, editorErrorEl)) return false;
    throw err;
  }
}

/* ---- Double-tap guard ----
   runSave(button, fn, lock) runs one async save at a time: while the save
   started from `lock` (default: the button itself) is running, another call
   returns at once without running fn. Otherwise the button is disabled and
   its label reads "Saving…" (the record editor's label is #saveBtnLabel, the
   others are the button's own text) until fn settles; then the button is
   enabled again and the label put back — unless fn changed the label itself
   (the colour detour sets "Confirm & Save"), which is kept. fn's errors are
   passed on. The banner's Confirm buttons share one lock (#confirmBanner). */
const _savesRunning = new Set();
function saveRunning(lock) {
  return _savesRunning.has(lock);
}
async function runSave(button, fn, lock) {
  const key = lock || button;
  if (_savesRunning.has(key)) return;
  _savesRunning.add(key);
  const labelEl = button && (button.id === "saveBtn" && document.getElementById("saveBtnLabel") || button);
  const label = labelEl ? labelEl.textContent : "";
  if (button) button.disabled = true;
  if (labelEl) labelEl.textContent = "Saving…";
  try {
    return await fn();
  } finally {
    _savesRunning.delete(key);
    if (button) button.disabled = false;
    if (labelEl && labelEl.textContent === "Saving…") labelEl.textContent = label;
  }
}

// The top banner (index.html #appToast): fixed just under the top bar, above
// every sheet; ✕ closes it, and it hides itself 6 s after the last message.
let _appToastTimer = 0;
function hideAppToast() {
  clearTimeout(_appToastTimer);
  _appToastTimer = 0;
  const t = document.getElementById("appToast");
  if (t) t.classList.add("hidden");
}
function showAppToast(text) {
  const t = document.getElementById("appToast");
  const msg = document.getElementById("appToastMsg");
  if (!t || !msg) return; // an older cached index.html has no banner
  // Shown first, then filled, so screen readers announce the alert.
  t.classList.remove("hidden");
  msg.textContent = text;
  clearTimeout(_appToastTimer);
  _appToastTimer = setTimeout(hideAppToast, 6000);
}
document.getElementById("appToastClose")?.addEventListener("click", hideAppToast);

function setMode(next) {
  if (next !== "finance" && next !== "debt") return;
  if (next === currentMode) return;
  currentMode = next;
  // Topbar title text
  const title = next === "debt" ? "DebtTrakr" : "MuniTrakr";
  const helloEl = document.getElementById("helloName");
  if (helloEl) helloEl.textContent = title;
  // Header icon — swap to the per-mode source
  if (typeof applyHeaderIcon === "function") applyHeaderIcon();
  // Hide the dashboard confirm banner in debt mode (banner is MuniTrakr-only)
  const cb = document.getElementById("confirmBanner");
  if (cb) {
    const hasPending = typeof pendingConfirmations !== "undefined" && pendingConfirmations && pendingConfirmations.length;
    cb.classList.toggle("hidden", next === "debt" || !hasPending);
  }
  // Force a clean dashboard re-render in the new mode.
  if (typeof showView === "function") showView("dashboard");
}
const uid = () =>
  Date.now().toString(16) + Math.random().toString(16).slice(2, 8);

/* ---- FX conversion (frankfurter.dev + currency-api fallback, in-browser) ----
   Logic lives in public/finance-helpers.js (testable). Here we instantiate
   the service with browser-provided deps and expose getRate/attachConversion
   as the same globals existing call sites already use. */
const RATE_KEY = "fin_rates";
const _rateService = makeRateService({
  fetch: (...a) => fetch(...a),
  storage: localStorage,
  now: () => new Date(),
  isEcb,
  rateKey: RATE_KEY,
});
const getRate = _rateService.getRate;
// Single funnel for every conversion in the app — the global card-FX markup
// is injected here so no call site needs to know about it.
async function attachConversion(r, manualRate) {
  const s = store && store.settings;
  return _rateService.attachConversion(
    r, manualRate, s && s.defaultCurrency, (s && s.fxMarkupPct) || 0
  );
}

// v102 money helpers from finance-helpers.js (cent rounding, the
// 999,999,999,999.99 limit, "too small to convert"). Transition guard for a
// mixed service-worker cache: with an older cached finance-helpers.js they
// are missing and the pre-v102 checks apply for that one load (round, then
// finite and >= 0 / > 0; no limit, no tiny-conversion block).
const AMOUNT_TOO_LARGE = "Amount is too large.";
const moneyRoundCents = typeof roundCents === "function" ? roundCents
  : (x) => Math.round(Number(x) * 100) / 100;
const moneyCheckAmount = typeof checkAmount === "function" ? checkAmount : (x, o) => {
  const amount = moneyRoundCents(x);
  const ok = Number.isFinite(amount) && (o && o.positive ? amount > 0 : amount >= 0);
  return { amount, error: ok ? null : "invalid" };
};
const moneyTooSmallError = typeof tooSmallToConvertError === "function"
  ? tooSmallToConvertError : () => "";

// Rounded to cents first, then the finiteness check: a value that overflows
// while rounding (≈1.8e306) is stored as 0, never as Infinity. The editors
// reject anything above the limit before it gets here.
function sanitizeRecord(b) {
  const type = b.type === "investment" ? "investment" : "expense";
  const amount = moneyRoundCents(b.amount);
  return {
    category: String(b.category || "").trim(),
    subcategory: String(b.subcategory || "").trim(),
    date: String(b.date || "").slice(0, 10),
    amount: Number.isFinite(amount) ? amount : 0,
    currency: String(b.currency || "USD").trim().slice(0, 6),
    notes: String(b.notes || "").trim(),
    type,
  };
}

// Propagate category/sub-category renames is implemented in
// public/finance-helpers.js as reconcileRenames(oldS, newS, records, rules).
// Its one call site, the PUT /settings route in api(), passes store.records
// and store.settings.recurring explicitly.

/* api(): same call sites as before, now backed by localStorage (no server) */
async function api(path, method = "GET", body) {
  loadStore();
  // ----- profile -----
  if (path === "/me") {
    return { displayName: store.profile.displayName, settings: store.settings };
  }
  if (path === "/account" && method === "PUT") {
    if (typeof body.displayName === "string" && body.displayName.trim())
      store.profile.displayName = body.displayName.trim().slice(0, 40);
    commitStore();
    return { displayName: store.profile.displayName };
  }
  // ----- settings -----
  if (path === "/settings" && method === "PUT") {
    // Renaming a category/sub in settings must rename it on existing records
    // (records store names as strings; categories are matched by id here).
    // Recurring rules (store.settings.recurring, kept below) follow the same
    // renames — same id match, same type-aware rules as records.
    reconcileRenames(store.settings, body, store.records, store.settings.recurring);
    // Recurring rules and people are only ever written straight to the store
    // (never through this route), and the in-memory `settings` copy a caller
    // sends goes stale after boot — always keep the store's own, current lists.
    body.recurring = store.settings.recurring;
    body.people = store.settings.people;
    // The card-accent choice is set only by its Settings → Theme picker: a
    // payload without it keeps the stored one; anything sent is normalised.
    if (body.cardAccent === undefined) body.cardAccent = store.settings.cardAccent;
    if (typeof normalizeCardAccent === "function")
      body.cardAccent = normalizeCardAccent(body.cardAccent);
    store.settings = body;
    if (!store.settings.defaultCurrency) store.settings.defaultCurrency = "THB";
    if (!Array.isArray(store.settings.currencies) || !store.settings.currencies.length)
      store.settings.currencies = [store.settings.defaultCurrency];
    if (!store.settings.currencies.includes(store.settings.defaultCurrency))
      store.settings.currencies.unshift(store.settings.defaultCurrency);
    commitStore();
    return store.settings;
  }
  // ----- records -----
  if (path === "/records" && method === "GET") {
    return store.records
      .slice()
      .sort((a, b) => {
        if (a.date < b.date) return 1;
        if (a.date > b.date) return -1;
        // Same-day tiebreak: newest createdAt first. Coerce to numeric ms so
        // any stray string survivor still sorts correctly.
        const ac = typeof a.createdAt === "number" ? a.createdAt : Date.parse(a.createdAt) || 0;
        const bc = typeof b.createdAt === "number" ? b.createdAt : Date.parse(b.createdAt) || 0;
        return bc - ac;
      });
  }
  if (path === "/records" && method === "POST") {
    const r = sanitizeRecord(body);
    await attachConversion(r, body.manualRate);
    // The rate fetch can take seconds and any other save reloads the global
    // store meanwhile: push into a freshly read store, not the one from before.
    loadStore();
    const rec = { id: uid(), ...r, createdAt: Date.now(), updatedAt: Date.now() };
    store.records.push(rec);
    commitStore();
    return rec;
  }
  if (path.startsWith("/records/") && path !== "/records/bulk") {
    const id = path.slice("/records/".length);
    const idx = store.records.findIndex((x) => x.id === id);
    if (method === "DELETE") {
      if (idx > -1) store.records.splice(idx, 1);
      commitStore();
      return { ok: true };
    }
    if (method === "PUT") {
      if (idx === -1) throw new Error("Record not found");
      const r = sanitizeRecord(body);
      await attachConversion(r, body.manualRate);
      // The rate fetch can take seconds and any other save reloads the
      // global store meanwhile: re-read it and re-find the record by id.
      loadStore();
      const at = store.records.findIndex((x) => x.id === id);
      if (at === -1) throw new Error("Record not found");
      store.records[at] = {
        ...store.records[at], ...r, updatedAt: Date.now(),
        convertedAmount: r.convertedAmount,
        convertedCurrency: r.convertedCurrency,
        rate: r.rate, rateDate: r.rateDate,
        rateUnavailable: r.rateUnavailable,
        manualRate: r.manualRate,
      };
      commitStore();
      return store.records[at];
    }
  }
  if (path === "/records/bulk" && method === "POST") {
    const ids = Array.isArray(body.ids) ? body.ids : [];
    if (body.action === "delete") {
      store.records = store.records.filter((r) => !ids.includes(r.id));
    } else if (body.action === "update") {
      const patch = {};
      if (typeof body.category === "string" && body.category.trim())
        patch.category = body.category.trim();
      if (typeof body.subcategory === "string")
        patch.subcategory = body.subcategory.trim();
      if (body.type === "expense" || body.type === "investment")
        patch.type = body.type;
      store.records.forEach((r) => {
        if (ids.includes(r.id)) Object.assign(r, patch, { updatedAt: Date.now() });
      });
    }
    commitStore();
    return { ok: true };
  }
  throw new Error("Unsupported operation");
}

/* ---------------- Settings helpers ---------------- */
function findCat(type, name) {
  return (settings[type] || []).find(
    (c) => c.name.toLowerCase() === String(name).toLowerCase()
  );
}
function catColor(type, name) {
  const c = findCat(type, name);
  if (c) return c.color;
  let h = 0;
  for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return FALLBACK[h % FALLBACK.length];
}
function subColor(type, catName, subName) {
  const c = findCat(type, catName);
  const s = c && c.subs.find(
    (x) => x.name.toLowerCase() === String(subName).toLowerCase()
  );
  if (s) return s.color;
  if (subName === NO_SUB_LABEL) return "#3a4152";
  return catColor(type, catName);
}
// Icon of a sub-category: its own (when set and known), else its category's,
// else "tag". `cat` / `sub` are the settings objects (either may be missing).
function subIconOf(cat, sub) {
  if (sub && ICONS.hasOwnProperty(sub.icon)) return sub.icon;
  return (cat && cat.icon) || "tag";
}
function subIcon(type, catName, subName) {
  const c = findCat(type, catName);
  const s = c && c.subs.find(
    (x) => x.name.toLowerCase() === String(subName).toLowerCase()
  );
  return subIconOf(c, s);
}
// The round-cornered icon tile a sub-category shows in pickers: its icon on its colour.
function subTileHTML(cat, sub) {
  return `<span class="pick-ico" style="background:${sub.color}">${iconSvg(
    subIconOf(cat, sub)
  )}</span>`;
}
function detectNew(type, category, subcategory) {
  const out = [];
  const cat = findCat(type, category);
  if (category && !cat)
    out.push({ kind: "cat", type, category, name: category });
  if (subcategory) {
    const exists =
      cat && cat.subs.some(
        (s) => s.name.toLowerCase() === subcategory.toLowerCase()
      );
    if (!exists)
      out.push({ kind: "sub", type, category, name: subcategory });
  }
  return out;
}
function applyNewToSettings(items, colors) {
  items.forEach((it, i) => {
    const color = colors[i];
    let cat = findCat(it.type, it.category);
    if (it.kind === "cat" && !cat) {
      settings[it.type].push({
        id: "c" + Date.now() + i,
        name: it.category,
        color,
        icon: "tag",
        subs: [],
      });
    } else if (it.kind === "sub") {
      if (!cat) {
        cat = {
          id: "c" + Date.now() + i,
          name: it.category,
          color: FALLBACK[0],
          icon: "tag",
          subs: [],
        };
        settings[it.type].push(cat);
      }
      cat.subs.push({ id: "s" + Date.now() + i, name: it.name, color });
    }
  });
}

/* ---------------- App init (no login — offline, on-device) ---------------- */
async function enterApp() {
  $("#app").classList.remove("hidden");
  $("#todayDate").textContent = new Date().toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const me = await api("/me");
  settings = me.settings || { expense: [], investment: [] };
  applyTheme(settings.theme || "default");
  applyHeaderIcon();
  applyHomeIcon();
  renderIconPickers();
  renderAccentPicker();
  $("#helloName").textContent = "MuniTrakr";
  loadPrefs();
  if (range.type === "custom" && range.start && range.end) {
    $("#customStart").value = range.start;
    $("#customEnd").value = range.end;
  }
  showView(currentView);
  populateDatalists();
  // Show existing records ASAP — don't block first paint on processRecurring.
  await loadRecords();
  // Run recurring backfill in the background. If it generates anything new,
  // re-render the records list and the dashboard banner. A save refused by
  // full storage shows the top banner (inside processRecurring) and the run
  // carries on here; other errors are swallowed (no-ops at the data layer).
  (async () => {
    try {
      await processRecurring();
      if (pendingConfirmations.length || (store.records && store.records.length !== records.length)) {
        await loadRecords();
      }
      renderConfirmBanner();
    } catch (_e) { /* ignore — recurring failures should never block the UI */ }
  })();
}

/* ---- Recurring rules: generate due records ----
   processRecurring(source) is single-flight: one run at a time. A call while
   a run is in progress waits for it and then starts ONE fresh run (calls
   that arrive while that fresh run is still queued share it — it hasn't read
   the store yet, so it sees their changes too). source: "boot" (the launch
   run, guarded by recurringProcessedThisBoot) or "rule" (the re-run after a
   rule Save, refreshAfterRuleSave). Each run:
   Phase 1: walk every rule, decide which records would be auto-confirmed and
            which would land in the pending queue. Build all record drafts up
            front (each with a snapshot of its rule) but DON'T call
            attachConversion yet.
   Phase 2: run attachConversion on every draft in parallel — for THB-only
            users this is a no-op; for multi-currency users this cuts startup
            from O(N) serial network calls to ~1 round-trip per unique date+pair.
            Each FX request gives up after 8 s (finance-helpers.js).
   Phase 3: if a restore replaced the data meanwhile (storeGeneration), drop
            everything. Otherwise reload the store, re-find each rule by id and
            drop its drafts when it is gone, paused or changed in any way since
            Phase 1 (draftDropReason — the next run regenerates what is still
            due). Push the rest into the fresh store, advance the fresh rules,
            save once. When a rule had CHANGED (not gone or paused), queue one
            fresh run so its records don't wait for the next launch; that run
            (noRequeue) never queues another. */
function processRecurring(source = "boot", noRequeue = false) {
  if (source === "boot") {
    if (recurringProcessedThisBoot) return Promise.resolve();
    recurringProcessedThisBoot = true;
  }
  if (_recurringNext) {
    // A fresh run is already queued: share it. A rule Save among its callers
    // gets the rule Save's failure text; a re-queue among them (see
    // recurringRun) stops it re-queuing again.
    if (source === "rule") _recurringNext.source = "rule";
    if (noRequeue) _recurringNext.noRequeue = true;
    return _recurringNext.promise;
  }
  if (_recurringRun) {
    const next = { source, noRequeue };
    next.promise = _recurringRun.catch(() => {}).then(() => {
      _recurringNext = null;
      return processRecurring(next.source === "rule" ? "rule" : "queued", next.noRequeue);
    });
    _recurringNext = next;
    return next.promise;
  }
  const run = recurringRun(source, noRequeue).finally(() => {
    if (_recurringRun === run) _recurringRun = null;
  });
  _recurringRun = run;
  return run;
}

// The rule Save's re-run could not save its records (spec 1.2 style text).
const RULE_RUN_FAILED =
  "Saved the rule, but couldn't add its records. Your phone's storage may be full.";

async function recurringRun(source, noRequeue) {
  const gen = storeGeneration;
  loadStore();
  const today = ymd(new Date());
  const pending = [];
  const drafts = []; // [{ rec, ruleId, date, snap }] — auto-confirm only
  for (const rule of (store.settings.recurring || [])) {
    if (rule.paused || !rule.cadence) continue;
    const dueDates = computeOccurrences(rule, today);
    if (!dueDates.length) continue;

    if (rule.autoConfirm) {
      const snap = recRuleSnapshot(rule);
      for (const date of dueDates) {
        const rec = buildRecordFromRule(rule, date);
        drafts.push({ rec, ruleId: rule.id, date, snap });
      }
    } else {
      for (const date of dueDates) {
        pending.push({ ruleId: rule.id, dueDate: date, rule });
      }
    }
  }
  // Same tick as the read above: a banner Confirm that commits later removes
  // its entry from this new queue by rule id + date.
  pendingConfirmations = pending;

  if (!drafts.length) return;

  // Phase 2 — parallel FX. Each attachConversion is independent (rateService
  // shares an in-memory + localStorage cache, so duplicate (date, pair)
  // requests collapse).
  await Promise.all(drafts.map(async (d) => {
    try { await attachConversion(d.rec); }
    catch (_e) { d.rec.rateUnavailable = true; }
  }));

  // Phase 3 — commit into the store as it is NOW (any other save during the
  // wait reloaded it). A restore meanwhile: never write into restored data.
  if (storeGeneration !== gen) return;
  loadStore();
  const byRule = new Map();
  for (const d of drafts) {
    const arr = byRule.get(d.ruleId) || [];
    arr.push(d);
    byRule.set(d.ruleId, arr);
  }
  let added = 0;
  let changed = false; // drafts dropped because their rule changed meanwhile
  for (const [ruleId, list] of byRule) {
    const rule = store.settings.recurring.find((r) => r.id === ruleId);
    const dropped = recDraftDropReason(rule, list[0].snap); // gone / paused / changed
    if (dropped) {
      if (dropped === "changed") changed = true;
      continue;
    }
    // Sort by date ascending so applyEndChecks "stops at the cap" lands right.
    list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    for (const d of list) {
      if (rule.paused) break; // applyEndChecks below may have paused mid-rule
      store.records.push(d.rec);
      recAdvanceRule(rule, d.date);
      added++;
    }
  }
  // Storage full: nothing is lost — the store reloads, so the rules keep
  // their old bookmarks and the next run generates the same records again.
  // One banner for the whole run (not one per record); the launch run says
  // "Couldn't save…", a rule Save's re-run says the rule saved but its
  // records didn't. The run carries on (resolves) either way.
  if (added) {
    try {
      commitStore();
    } catch (err) {
      if (!(err instanceof StorageFullError)) throw err;
      showAppToast(source === "rule" ? RULE_RUN_FAILED : err.message);
      return; // no fresh run: it would fail the same way
    }
  }
  // Drafts dropped because their rule changed meanwhile (an edit, a rename):
  // what is still due from the rule as it is now would otherwise wait for
  // the next launch. Queue ONE fresh run behind this one (single flight; not
  // awaited — it starts when this run ends). That run, and any run it is
  // shared with, never re-queues, so a rule that keeps changing can't loop.
  if (changed && !noRequeue) processRecurring("queued", true).catch(() => {});
}

// v102 re-check helpers from recurring.js. Transition guard for a mixed
// service-worker cache: with an older cached recurring.js they are missing
// and the pre-v102 behaviour applies for that one load (commit without the
// re-check, advance as before) instead of throwing.
const recRuleSnapshot = typeof ruleSnapshot === "function" ? ruleSnapshot : (r) => JSON.stringify(r);
const recDraftStillValid = typeof draftStillValid === "function" ? draftStillValid : (r) => !!r;
// Older recurring.js: a dropped draft reads as "gone" (no fresh run queued).
const recDraftDropReason = typeof draftDropReason === "function"
  ? draftDropReason
  : (r, snap) => (recDraftStillValid(r, snap) ? null : "gone");
const recPendingStillDue = typeof pendingStillDue === "function" ? pendingStillDue : (r) => !!r;
const recRecordMatchesRule = typeof recordMatchesRule === "function" ? recordMatchesRule : () => true;
const recAdvanceRule = typeof advanceRule === "function" ? advanceRule : (rule, date) => {
  rule.lastGeneratedDate = date;
  rule.occurrenceCount = (rule.occurrenceCount || 0) + 1;
  applyEndChecks(rule);
};

async function loadRecords() {
  records = await api("/records");
  refresh();
}

/* ---------------- Time range ---------------- */
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) =>
  d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
function startOfWeek(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); // Monday start
  return x;
}
const TYPE_LABEL = {
  today: "Today",
  week: "This Week",
  month: "This Month",
  year: "This Year",
  custom: "Custom range",
};
function rangeBounds() {
  const now = new Date();
  const t = range.type;
  const off = range.offset || 0;

  if (t === "custom") {
    if (range.start && range.end)
      return {
        from: range.start,
        to: range.end,
        label:
          fmtShort(range.start) + " – " + fmtShort(range.end),
      };
    return { from: "0000-01-01", to: "9999-12-31", label: "Custom range" };
  }

  if (t === "today") {
    const d = new Date(now);
    d.setDate(d.getDate() + off);
    const label =
      off === 0
        ? "Today"
        : off === -1
        ? "Yesterday"
        : off === 1
        ? "Tomorrow"
        : d.toLocaleDateString(undefined, {
            weekday: "short",
            month: "short",
            day: "numeric",
            year: "numeric",
          });
    return { from: ymd(d), to: ymd(d), label };
  }

  if (t === "week") {
    const s = startOfWeek(now);
    s.setDate(s.getDate() + off * 7);
    const e = new Date(s);
    e.setDate(s.getDate() + 6);
    const label =
      off === 0
        ? "This Week"
        : off === -1
        ? "Last Week"
        : off === 1
        ? "Next Week"
        : s.toLocaleDateString(undefined, { month: "short", day: "numeric" }) +
          " – " +
          e.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return { from: ymd(s), to: ymd(e), label };
  }

  if (t === "month") {
    const b = new Date(now.getFullYear(), now.getMonth() + off, 1);
    const e = new Date(b.getFullYear(), b.getMonth() + 1, 0);
    const label =
      off === 0
        ? "This Month"
        : b.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    return { from: ymd(b), to: ymd(e), label };
  }

  // year
  const y = now.getFullYear() + off;
  return {
    from: y + "-01-01",
    to: y + "-12-31",
    label: off === 0 ? "This Year" : String(y),
  };
}
function fmtShort(s) {
  return new Date(s + "T00:00:00").toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
function inRange(r) {
  const { from, to } = rangeBounds();
  return r.date >= from && r.date <= to;
}

function updateRangeUI() {
  const { label } = rangeBounds();
  $("#rangeText").textContent = label;
  const isCustom = range.type === "custom";
  $("#rangeNav").classList.toggle("is-custom", isCustom);
  $("#customRange").classList.toggle("hidden", !isCustom);
  $("#fab").classList.toggle("fab-raised", isCustom);
  $("#multiBtn").classList.toggle("fab-raised", isCustom);
  $("#multiBar").classList.toggle("fab-raised", isCustom);
  $$("#rangeMenu button").forEach((b) =>
    b.classList.toggle("active", b.dataset.range === range.type)
  );
}

function setRangeType(type) {
  range.type = type;
  range.offset = 0;
  if (type === "custom" && !range.start) {
    const now = new Date();
    range.start = ymd(new Date(now.getFullYear(), now.getMonth(), 1));
    range.end = ymd(now);
    $("#customStart").value = range.start;
    $("#customEnd").value = range.end;
  }
  refresh();
}
function step(dir) {
  if (range.type === "custom") return;
  range.offset = (range.offset || 0) + dir;
  refresh();
}

$("#rangePrev").addEventListener("click", () => step(-1));
$("#rangeNext").addEventListener("click", () => step(1));
$("#rangeLabelBtn").addEventListener("click", (e) => {
  e.stopPropagation();
  $("#rangeMenu").classList.toggle("hidden");
});
document.addEventListener("click", (e) => {
  if (!e.target.closest("#rangeNav")) $("#rangeMenu").classList.add("hidden");
  if (!e.target.closest("#catPicker"))
    $("#catPickMenu") && $("#catPickMenu").classList.add("hidden");
  if (!e.target.closest("#subPicker"))
    $("#subPickMenu") && $("#subPickMenu").classList.add("hidden");
  if (!e.target.closest("#bulkCatPicker"))
    $("#bulkCatMenu") && $("#bulkCatMenu").classList.add("hidden");
  if (!e.target.closest("#bulkSubPicker"))
    $("#bulkSubMenu") && $("#bulkSubMenu").classList.add("hidden");
  if (
    !e.target.closest("#recFilterMenu") &&
    !e.target.closest("#recFilterBtn")
  )
    $("#recFilterMenu") && $("#recFilterMenu").classList.add("hidden");
  // Tapping anywhere outside the donut clears the selected slice — except the
  // recent-records list, which is filtered BY that selection (tapping a result
  // shouldn't clear the filter it came from), and the donut's centre button and
  // its breakdown pop-up (the slice stays selected behind it, and after closing).
  if (
    selectedSlice &&
    !e.target.closest("#donut") &&
    !e.target.closest("#dashRecordsList") &&
    !e.target.closest("#chartHole") &&
    !e.target.closest("#sumDetailModal")
  ) {
    selectedSlice = null;
    refresh();
  }
});
$$("#rangeMenu button").forEach((b) =>
  b.addEventListener("click", () => {
    $("#rangeMenu").classList.add("hidden");
    setRangeType(b.dataset.range);
  })
);
$("#customApply").addEventListener("click", () => {
  range.start = $("#customStart").value;
  range.end = $("#customEnd").value;
  if (range.start && range.end && range.start > range.end)
    [range.start, range.end] = [range.end, range.start];
  refresh();
});

/* ---------------- Formatting ---------------- */
function fmt(n, cur) {
  const v = Number(n) || 0;
  const s = v.toLocaleString(undefined, {
    minimumFractionDigits: v % 1 ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return cur ? cur + " " + s : s;
}
function primaryCurrency(list) {
  const c = {};
  list.forEach((r) => (c[r.currency] = (c[r.currency] || 0) + 1));
  return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || "USD";
}
// The current default currency (store is re-read by every api()/loadStore()).
function defCur() {
  return (store && store.settings && store.settings.defaultCurrency) || "THB";
}
function baseCur(list) {
  return (settings && settings.defaultCurrency) || primaryCurrency(list);
}
// Totals + charts use the shared counting rule (finance-helpers.js
// amountInDefault): an item not in the default currency, and not converted
// to it, is "not counted" (null) and left out of every sum.
const sum = (l) => {
  const def = defCur();
  return l.reduce((s, r) => {
    const v = amountInDefault(r, def);
    return v === null ? s : s + v;
  }, 0);
};
// Row amount under the same rule: a counted item shows its amount in the
// default currency (+ the original on a sub-line when it was converted); a
// not-counted item shows its ORIGINAL amount + a warning sub-line — never a
// stale converted number. `origCls` is the row's sub-line class.
function rowAmount(item, origCls) {
  const def = defCur();
  const v = amountInDefault(item, def);
  // "not counted · not in USD" — non-breaking spaces leave one break point
  // (after "·"), so the narrow sub-line wraps as "not counted ·" / "not in USD".
  if (v === null)
    return {
      main: fmt(item.amount, item.currency),
      sub: `<div class="${origCls} warn">${escapeHtml(
        "not\u00a0counted\u00a0· not\u00a0in\u00a0" + def)}</div>`,
    };
  return {
    main: fmt(v, def),
    sub: item.currency !== def
      ? `<div class="${origCls}">${fmt(item.amount, item.currency)}</div>`
      : "",
  };
}
// "N records not counted — not in USD. Convert" under a screen's totals;
// hidden at 0. Tapping it (bound once, below) opens Settings → Currencies.
function renderNcWarn(id, n) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.toggle("hidden", !(n > 0));
  if (!(n > 0)) return;
  el.innerHTML =
    escapeHtml(n + (n === 1 ? " record" : " records") +
      " not counted — not in " + defCur() + ".") +
    ' <span class="nc-link">Convert</span>';
}
// Year shown in the top totals = most recent year in the selected range
function selectedYear() {
  return rangeBounds().to.slice(0, 4);
}
// Total for a type across the WHOLE selected year (ignores narrower range)
function yearTotal(type) {
  const y = selectedYear();
  return sum(
    records.filter((r) => r.type === type && r.date.slice(0, 4) === y)
  );
}
// Auto-shrink an element's font-size until its text fits the parent's
// content-box width. Used for big totals (summary cards + donut center) so
// extreme numbers don't blow out the layout. Resets to maxPx on every call
// so the size also grows back when the number gets shorter again.
function fitText(el, maxPx, minPx) {
  if (!el || !el.parentElement) return;
  if (minPx == null) minPx = 10;
  el.style.fontSize = maxPx + "px";
  const available = el.parentElement.clientWidth;
  if (!available) return; // not laid out yet
  let size = maxPx;
  // Step down 1px at a time. Bounded loop (worst case ~maxPx iterations).
  while (el.scrollWidth > available && size > minPx) {
    size -= 1;
    el.style.fontSize = size + "px";
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}
function formatDate(s) {
  return new Date(s + "T00:00:00").toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/* ---------------- Refresh orchestration ---------------- */
function refresh() {
  updateRangeUI();
  updateDockTheme();
  savePrefs();
  const visible = records.filter(inRange);
  renderDashboard(visible);
  renderBulk(visible);
  if (currentView === "summary") renderSummary();
  consumeFlash("records");
}

/* ---------------- New / edited row flash (v102) ----------------
   A save that adds or edits rows calls setFlash(ids, kind, scope, personIds)
   just before its re-render: the record submit (POST "new", PUT "edit") and
   banner Confirm / Confirm all ("new") before loadRecords → refresh();
   Add Debt (single or both split halves, "new") and a debt edit ("edit")
   before rerenderActiveDebtView(). That first render consumes and clears it
   (consumeFlash), found or not, so a later refresh() — a range, type or
   slice change — never replays it. Only the list on the screen being looked
   at plays (flashTarget, finance-helpers.js); a row that isn't in it (other
   type, out of range, filtered, past the dashboard's 10) plays nothing. */
let pendingFlash = null;
function setFlash(ids, kind, scope, personIds) {
  pendingFlash = typeof flashRequest === "function" // older cached helpers: none
    ? flashRequest(ids, kind, scope, personIds) : null;
}
function consumeFlash(scope) {
  const f = pendingFlash;
  pendingFlash = null;
  if (!f || typeof flashTarget !== "function") return;
  const t = flashTarget(f, { scope, view: currentView, mode: currentMode });
  // After the frame's layout: code right after the render (renderConfirmBanner
  // after a Confirm) may still move the list.
  if (t) requestAnimationFrame(() => playFlash(t));
}
const FLASH_SCROLL_WAIT = 0.35; // s: a smooth scroll runs before the row plays
function playFlash(t) {
  const list = document.getElementById(t.list);
  if (!list || !list.getClientRects().length) return; // its screen is hidden
  const want = new Set(t.ids);
  const attr = t.key === "personId" ? "personId" : "id";
  const els = [...list.querySelectorAll(t.key === "personId" ? "[data-person-id]" : "[data-id]")]
    .filter((el) => want.has(el.dataset[attr]));
  if (!els.length) return;
  const reduce = !!(window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const cls = flashClass(t.kind, reduce);
  // Off-screen: bring the topmost row into view first. The visible band is
  // the viewport less the row's scroll margins (styles.css: the top bar +
  // the sticky day label above, the dock/FAB below). Measured at full height,
  // before the class collapses a new row (its top edge doesn't move as it
  // opens, so it ends where the scroll put it).
  const first = els[0];
  const cs = getComputedStyle(first);
  const band = {
    top: parseFloat(cs.scrollMarginTop) || 0,
    bottom: window.innerHeight - (parseFloat(cs.scrollMarginBottom) || 0),
  };
  let wait = 0;
  if (flashNeedsScroll(first.getBoundingClientRect(), band)) {
    first.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
    if (!reduce) wait = FLASH_SCROLL_WAIT;
  }
  els.forEach((el) => {
    // The glow animates the row's own box-shadow (aero and the card-accent
    // stripe own ::before/::after), so the row's resting shadow rides along.
    const shadow = getComputedStyle(el).boxShadow;
    el.style.setProperty("--flash-base", shadow && shadow !== "none" ? shadow : "0 0 #0000");
    el.style.setProperty("--flash-h", el.offsetHeight + "px"); // the slide's end height
    el.style.setProperty("--flash-delay", wait + "s");
    const done = (e) => {
      if (e.target !== el) return; // a child's animation, bubbled
      // .rec-flash-new runs two animations: wait for the glow (the last).
      if (e.type === "animationend" && e.animationName !== "recFlashGlow") return;
      el.classList.remove(cls);
      el.removeEventListener("animationend", done);
      el.removeEventListener("animationcancel", done);
    };
    el.addEventListener("animationend", done);
    // Cancelled (its screen hidden mid-play): drop the class, or showing the
    // screen again would replay it.
    el.addEventListener("animationcancel", done);
    el.classList.add(cls);
  });
}

/* ---------------- Summary page (MuniTrakr) ----------------
   Spent (expenses) vs invested (investments) per month of one year, or per
   year. summarizeTotals (finance-helpers.js) counts each record through
   amountInDefault, so not-counted records are left out (and flagged). */
const SUM_MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const SUM_MONTHS_FULL = ["January","February","March","April","May","June","July",
  "August","September","October","November","December"];
// Shrink an element's font until its text fits its OWN box (the element
// must clip: overflow hidden + nowrap). Resets to maxPx first.
function fitInside(el, maxPx, minPx) {
  let size = maxPx;
  el.style.fontSize = size + "px";
  if (!el.clientWidth) return; // not laid out yet
  while (el.scrollWidth > el.clientWidth && size > minPx) {
    size -= 1;
    el.style.fontSize = size + "px";
  }
}
function renderSummary() {
  if (typeof summarizeTotals !== "function") return; // older cached helpers
  const def = defCur();
  const now = new Date();
  const curYear = now.getFullYear();
  const curMonth = now.getMonth() + 1;
  const t = summarizeTotals(records, def, curYear);
  const months = summaryMode !== "years";
  // firstYear can be later than this year (every counted record future-dated),
  // so the shown year is clamped into the range — years[curYear] may not exist.
  const year = Math.min(Math.max(summaryYear == null ? curYear : summaryYear, t.firstYear), t.lastYear);
  summaryShownYear = year;

  $$("#sumSeg button").forEach((b) => {
    const on = b.dataset.sumMode === (months ? "months" : "years");
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", String(on));
  });
  $("#sumYearSel").classList.toggle("hidden", !months);
  $("#sumYear").textContent = year;
  $("#sumYearPrev").disabled = year <= t.firstYear;
  $("#sumYearNext").disabled = year >= t.lastYear;

  let rows, spentTot, investTot, avg;
  if (months) {
    const y = t.years[year];
    rows = y.months.map((m, i) => ({
      label: SUM_MONTHS[i], spent: m.spent, invested: m.invested,
      cur: year === curYear && i === curMonth - 1,
      name: SUM_MONTHS_FULL[i], y: year, m: i,
    }));
    spentTot = y.spent;
    investTot = y.invested;
    avg = "Average per month: " +
      fmt(summaryAverage(y.spent, year, curYear, curMonth), def) + " spent";
  } else {
    rows = [];
    for (let y = t.firstYear; y <= t.lastYear; y++)
      rows.push({ label: String(y), spent: t.years[y].spent,
        invested: t.years[y].invested, cur: y === curYear,
        name: String(y), y, m: null });
    const cents = (x) => Math.round(x * 100) / 100;
    spentTot = cents(rows.reduce((s, r) => s + r.spent, 0));
    investTot = cents(rows.reduce((s, r) => s + r.invested, 0));
    avg = "Average per year: " + fmt(yearsAverage(rows.map((r) => r.spent)), def) + " spent";
  }

  const lbl = months ? String(year) : "All years";
  $("#sumTotSpentLbl").textContent = lbl + " spent";
  $("#sumTotInvestLbl").textContent = lbl + " invested";
  $("#sumTotSpent").textContent = fmt(spentTot, def);
  $("#sumTotInvest").textContent = fmt(investTot, def);
  renderNcWarn("sumNcWarn", countNotCounted(records, def));
  $("#sumHdLabel").textContent = months ? "Month" : "Year";

  // Bars: value / the largest single spent-or-invested value in the table.
  const max = Math.max(0, ...rows.map((r) => Math.max(r.spent, r.invested)));
  const width = (v) => (max > 0 && v > 0 ? (100 * v) / max : 0);
  // A non-zero number is a button that opens that period's breakdown
  // (openSumDetail, via the delegated #sumRows listener); a "–" cell is inert.
  const cell = (v, side, r) => {
    const inner = `<i style="width:${width(v)}%"></i>` +
      `<span class="${v ? (side === "sp" ? "amt-out" : "amt-in") : "sum-zero"}">${
        v ? fmt(v) : "–"}</span>`;
    if (!v) return `<div class="sum-c sum-${side}">${inner}</div>`;
    const label = `${r.name} ${side === "sp" ? "spent" : "invested"} ${fmt(v, def)}, show categories`;
    return `<button type="button" class="sum-c sum-${side} sum-tap" ` +
      `data-type="${side === "sp" ? "expense" : "investment"}" data-y="${r.y}" ` +
      `data-m="${r.m == null ? "" : r.m}" aria-label="${escapeHtml(label)}">${inner}</button>`;
  };
  $("#sumRows").innerHTML = rows.map((r) =>
    `<div class="sum-r${r.cur ? " cur" : ""}${!r.spent && !r.invested ? " zero" : ""}">` +
    `<span>${r.label}</span>${cell(r.spent, "sp", r)}${cell(r.invested, "iv", r)}</div>`).join("");

  const avgEl = $("#sumAvg");
  avgEl.textContent = avg;
  avgEl.classList.toggle("hidden", !records.length);

  fitInside($("#sumTotSpent"), 19, 11);
  fitInside($("#sumTotInvest"), 19, 11);
  $$("#sumRows .sum-c span").forEach((s) => fitInside(s, 14, 9));
}

/* ---------------- Dashboard ---------------- */
// (the Summary page's total cards are read-only — not type switches)
$$(".summary-card:not(.sum-card)").forEach((card) =>
  card.addEventListener("click", () => {
    activeType = card.dataset.type;
    drillCategory = null;
    selectedSlice = null;
    refresh();
  })
);

/* Main category colour on record cards (Settings → Theme, settings.cardAccent).
   Which decorations a card gets is cardAccentParts (finance-helpers.js); an
   older cached finance-helpers.js without it means none (the cards as Off). */
const NO_CARD_ACCENT = { stripe: false, badge: false, ring: false, namePill: false, subTint: false };
function recAccentParts(r) {
  if (typeof cardAccentParts !== "function") return NO_CARD_ACCENT;
  return cardAccentParts(settings.cardAccent, r.subcategory);
}
// The card-level part (the stripe down the left edge) goes on the .rec element
// itself, so both call sites of recordCardHTML() call this too. Off: untouched.
function decorateRecCard(el, r) {
  if (!recAccentParts(r).stripe) return;
  el.classList.add("acc-stripe");
  el.style.setProperty("--acc-m", catColor(r.type, r.category));
}

// opts.grouped (a row inside a day card): no date line — the day label carries
// the date — and the ↻ badge goes under the amount instead. Not grouped: v98's
// card exactly (date + inline ↻).
function recordCardHTML(r, opts) {
  opts = opts || {};
  const sign = r.type === "investment" ? "+" : "-";
  const cls = r.type === "investment" ? "amt-in" : "amt-out";
  // A record with a sub-category shows the sub's icon on the sub's colour.
  const color = r.subcategory
    ? subColor(r.type, r.category, r.subcategory)
    : catColor(r.type, r.category);
  const icon = r.subcategory
    ? subIcon(r.type, r.category, r.subcategory)
    : catIcon(r.type, r.category);
  const amt = rowAmount(r, "rec-orig");
  // Card accent (none of it in Off mode — the markup is then exactly as before):
  // ring around the tile / badge on its corner in the main colour, the
  // category name in a main-colour pill, the sub name in the sub's colour.
  const acc = recAccentParts(r);
  const main = escapeHtml(catColor(r.type, r.category));
  const icoCls = acc.ring ? " acc-ring" : acc.badge ? " acc-badge" : "";
  const icoVar = acc.ring || acc.badge ? `;--acc-m:${main}` : "";
  const badge = acc.badge
    ? `<span class="rec-badge" style="background:${main}">${iconSvg(
        catIcon(r.type, r.category), "rec-badge-svg")}</span>`
    : "";
  const catName = acc.namePill
    ? `<span class="rec-pill" style="--acc-m:${main}">${escapeHtml(r.category)}</span>`
    : escapeHtml(r.category);
  const subCls = acc.subTint ? " acc-subtint" : "";
  const subVar = acc.subTint
    ? ` style="--acc-s:${escapeHtml(subColor(r.type, r.category, r.subcategory))}"`
    : "";
  const rule = r.ruleId
    ? `<span class="rec-rule-badge" title="Generated from a recurring rule">↻</span>`
    : "";
  return `
    <div class="rec-ico${icoCls}" style="background:${color}${icoVar}">
      ${iconSvg(icon, "rec-ico-svg")}${badge}
    </div>
    <div class="rec-body">
      <div class="rec-cat${acc.namePill ? " acc-pillrow" : ""}">${catName}</div>
      ${
        r.subcategory
          ? `<div class="rec-sub${subCls}"${subVar}>${escapeHtml(r.subcategory)}</div>`
          : ""
      }
      ${r.notes ? `<div class="rec-notes">${escapeHtml(r.notes)}</div>` : ""}
    </div>
    <div class="rec-right">
      <div class="rec-amt ${cls}">${sign}${amt.main}</div>
      ${amt.sub}
      ${
        opts.grouped
          ? (rule ? `<div class="rec-rule">${rule}</div>` : "")
          : `<div class="rec-date">${formatDate(r.date)}${rule ? " " + rule : ""}</div>`
      }
    </div>`;
}

// Day groups (Records list + dashboard Recent): one label + one card per
// calendar day. An older cached finance-helpers.js lacks the helpers: the
// lists then stay flat, one card per record with its date.
function dayGroupHelpersOk() {
  return typeof groupByDay === "function" && typeof dayLabelPrefix === "function";
}
function dayLabel(date) {
  const long = new Date(date + "T00:00:00").toLocaleDateString(undefined, {
    weekday: "short",
  }) + " " + formatDate(date);
  const prefix = dayLabelPrefix(date, todayStr());
  return prefix ? prefix + " · " + long : long;
}
// buildRow(r) returns the row's .rec element, built as for the flat list.
function appendDayGroups(wrap, list, buildRow) {
  groupByDay(list).forEach((g) => {
    const day = document.createElement("div");
    day.className = "rec-day";
    const lbl = document.createElement("div");
    lbl.className = "rec-day-lbl";
    lbl.textContent = dayLabel(g.date);
    const card = document.createElement("div");
    card.className = "rec-day-card";
    g.items.forEach((r) => card.appendChild(buildRow(r)));
    day.appendChild(lbl);
    day.appendChild(card);
    wrap.appendChild(day);
  });
  observeDayLabels();
}
// .pinned on a .rec-day-lbl while it is stuck under the top bar (aero /
// yoimiya draw it as a pill then). syncTopbarHeight (re)builds the observer
// with the root's top inset = bar height + 1px, so a stuck label (top == bar
// bottom) is clipped by exactly 1px; a label clipped at the viewport bottom
// (scrolling in) or scrolled fully out (ratio 0) is not pinned.
let dayLblObserver = null;
let dayLblBarH = null;
function onDayLabels(entries) {
  entries.forEach((e) => {
    const ratio = e.intersectionRatio;
    e.target.classList.toggle("pinned", ratio > 0 && ratio < 1 && !!e.rootBounds &&
      e.boundingClientRect.top <= e.rootBounds.top + 1);
  });
}
function observeDayLabels() {
  if (!dayLblObserver) return;
  dayLblObserver.disconnect();
  document.querySelectorAll(".rec-day-lbl").forEach((l) => dayLblObserver.observe(l));
}

function bindRuleBadge(el, r) {
  if (!r || !r.ruleId) return;
  const badge = el.querySelector(".rec-rule-badge");
  if (!badge) return;
  badge.addEventListener("click", (e) => {
    e.stopPropagation();
    const rule = (store.settings.recurring || []).find((x) => x.id === r.ruleId);
    if (!rule) { alert("Rule no longer exists."); return; }
    showView("settings");
    setTimeout(() => {
      const block = $$("#view-settings .settings-block").find(
        (b) => b.querySelector(".block-title")?.textContent.trim() === "Recurring"
      );
      if (block) block.classList.remove("collapsed");
      openRuleEditor(rule.id);
    }, 50);
  });
}

function renderDashboard(list) {
  const expenses = list.filter((r) => r.type === "expense");
  const invest = list.filter((r) => r.type === "investment");
  const cur = baseCur(list);

  const yr = selectedYear();
  $("#sumExpense").textContent = fmt(yearTotal("expense"));
  $("#sumInvest").textContent = fmt(yearTotal("investment"));
  $("#cardExpense .muted").textContent = yr + " Expenses" + (cur ? " · " + cur : "");
  $("#cardInvest .muted").textContent = yr + " Investments" + (cur ? " · " + cur : "");
  $("#cardExpense").classList.toggle("active", activeType === "expense");
  $("#cardInvest").classList.toggle("active", activeType === "investment");
  fitText($("#sumExpense"), 22, 11);
  fitText($("#sumInvest"), 22, 11);
  renderNcWarn("dashNcWarn", countNotCounted(records, defCur()));

  const typed = activeType === "expense" ? expenses : invest;
  const label = activeType === "expense" ? "Expense" : "Investment";

  // Chart groups skip not-counted records (amountInDefault null).
  const def = defCur();
  // Leave the drill when its category has no COUNTED record left (else an
  // empty sub-category chart).
  if (drillCategory && !typed.some((r) => r.category === drillCategory && amountInDefault(r, def) !== null))
    drillCategory = null;
  let groups = {};
  if (!drillCategory) {
    typed.forEach((r) => {
      const v = amountInDefault(r, def);
      if (v !== null) groups[r.category] = (groups[r.category] || 0) + v;
    });
    $("#chartTitle").textContent = label + "s by Category";
    $("#chartSub").textContent = "Tap a category, tap again to drill in · tap the total for details";
    $("#chartBack").classList.add("hidden");
  } else {
    typed
      .filter((r) => r.category === drillCategory)
      .forEach((r) => {
        const v = amountInDefault(r, def);
        if (v === null) return;
        const k = r.subcategory || NO_SUB_LABEL;
        groups[k] = (groups[k] || 0) + v;
      });
    $("#chartTitle").textContent = drillCategory;
    $("#chartSub").textContent = "Sub-category breakdown · tap the total for details";
    $("#chartBack").classList.remove("hidden");
  }

  const labels = Object.keys(groups).sort((a, b) => groups[b] - groups[a]);
  const values = labels.map((l) => groups[l]);
  const total = values.reduce((s, v) => s + v, 0);
  const colors = labels.map((l) =>
    drillCategory
      ? subColor(activeType, drillCategory, l)
      : catColor(activeType, l)
  );

  $("#dashEmpty").classList.add("hidden");

  if (selectedSlice && !labels.includes(selectedSlice)) selectedSlice = null;

  const drillable = {};
  if (!drillCategory)
    typed.forEach((r) => {
      if (r.subcategory) drillable[r.category] = true;
    });
  lastDrillable = drillable;

  if (selectedSlice) {
    const si = labels.indexOf(selectedSlice);
    const sv = values[si];
    const pct = total ? Math.round((sv / total) * 100) : 0;
    $("#chartCenterLabel").textContent = selectedSlice;
    $("#chartTotal").textContent = fmt(sv, cur);
    $("#chartPct").textContent = pct + "%";
  } else {
    $("#chartCenterLabel").textContent = "Total";
    $("#chartTotal").textContent = fmt(total, cur);
    $("#chartPct").textContent = "";
  }
  fitText($("#chartTotal"), 21, 9);

  drawChart(
    labels,
    values,
    colors,
    selectedSlice ? labels.indexOf(selectedSlice) : -1
  );

  // Recent records below the chart — follows the chart selection:
  // category tap (selectedSlice) or drill (drillCategory) filters by category;
  // a sub-slice tap inside the drill narrows to that sub-category (the
  // NO_SUB_LABEL slice matches records with an empty subcategory).
  let listFiltered = typed;
  let listTitle = "Recent " + label + " Records";
  if (drillCategory) {
    listFiltered = typed.filter((r) => r.category === drillCategory);
    listTitle = "Recent: " + drillCategory;
    if (selectedSlice) {
      listFiltered = listFiltered.filter(
        (r) => (r.subcategory || NO_SUB_LABEL) === selectedSlice
      );
      listTitle = "Recent: " + selectedSlice;
    }
  } else if (selectedSlice) {
    listFiltered = typed.filter((r) => r.category === selectedSlice);
    listTitle = "Recent: " + selectedSlice;
  }
  // The same selection is what the centre number sums (its counted records),
  // so the centre-tap pop-up groups listFiltered. Empty chart, or an older
  // cached finance-helpers.js without categoryBreakdown: no centre tap.
  centreRecords = listFiltered;
  const hole = document.getElementById("chartHole"); // older cached index.html: none
  if (hole)
    hole.classList.toggle("hidden", labels.length === 0 || typeof categoryBreakdown !== "function");
  const recent = listFiltered.slice(0, 10);
  $("#dashListTitle").textContent = listTitle;
  $("#dashRecordCount").textContent =
    listFiltered.length > 10 ? "10 of " + listFiltered.length : listFiltered.length;
  const wrap = $("#dashRecordsList");
  $("#dashRecordsEmpty").classList.toggle("hidden", listFiltered.length > 0);
  wrap.innerHTML = "";
  const grouped = dayGroupHelpersOk();
  const buildRow = (r) => {
    const el = document.createElement("div");
    el.className = "rec";
    el.dataset.id = r.id; // the row flash finds it (playFlash)
    decorateRecCard(el, r);
    el.innerHTML = recordCardHTML(r, { grouped });
    el.addEventListener("click", () => openModal(r));
    bindRuleBadge(el, r);
    return el;
  };
  if (grouped) appendDayGroups(wrap, recent, buildRow);
  else recent.forEach((r) => wrap.appendChild(buildRow(r)));
}

let detachRAF = null;
const DETACH_PX = 18;
// Smoothly detach the selected arc OUTWARD without resizing the ring.
// (We animate each arc element's own offset, so Chart never shrinks the
// radius to "make room" — that was the cause of the chart getting smaller.)
function animateDetach(selIdx) {
  if (detachRAF) cancelAnimationFrame(detachRAF);
  if (!chart) return;
  const meta = chart.getDatasetMeta(0);
  const arcs = (meta && meta.data) || [];
  if (!arcs.length) return;
  const start = arcs.map((a) => a.options.offset || 0);
  const goal = arcs.map((_, i) => (i === selIdx ? DETACH_PX : 0));
  const t0 = performance.now();
  const DUR = 260;
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  function frame(now) {
    const t = Math.min(1, (now - t0) / DUR);
    const k = ease(t);
    arcs.forEach((a, i) => {
      a.options.offset = start[i] + (goal[i] - start[i]) * k;
    });
    chart.draw();
    if (t < 1) detachRAF = requestAnimationFrame(frame);
    else detachRAF = null;
  }
  detachRAF = requestAnimationFrame(frame);
}

function drawChart(labels, values, colors, selIdx) {
  const empty = labels.length === 0;
  const emptyColor =
    (getComputedStyle(document.documentElement).getPropertyValue("--ring-empty") || "")
      .trim() || "#3a4258";
  const bg = empty
    ? [emptyColor]
    : colors.map((c, i) => (selIdx < 0 || i === selIdx ? c : c + "55"));
  const sig = JSON.stringify({ labels, values, empty });

  // soft glow around the donut while a slice is selected
  const wrap = $(".chart-wrap");
  if (wrap) wrap.classList.toggle("glow", !empty && selIdx >= 0);

  // Same data, only selection changed: recolor instantly (no intro spin),
  // then animate just the detach.
  if (chart && chart.$sig === sig) {
    const ds = chart.data.datasets[0];
    ds.backgroundColor = bg;
    chart.$labels = labels;
    chart.update("none");
    animateDetach(empty ? -1 : selIdx);
    return;
  }

  if (chart) chart.destroy();
  chart = new Chart($("#donut"), {
    type: "doughnut",
    data: {
      labels: empty ? [""] : labels,
      datasets: [
        {
          data: empty ? [1] : values,
          backgroundColor: bg,
          borderColor: "#161a24",
          borderWidth: empty ? 0 : 2, // thin, uniform — no thick black outline
          offset: 0, // never set at dataset level (prevents ring shrink)
          hoverOffset: 0, // no desktop-only hover wobble
        },
      ],
    },
    options: {
      cutout: "66%",
      // constant inner padding => ring drawn smaller so the detached
      // slice + glow always stay inside the canvas (no clipping)
      layout: { padding: 26 },
      animation: { duration: 280 },
      plugins: {
        legend: { display: false },
        tooltip: { enabled: false },
      },
      onClick: (_e, els) => {
        if (chart.$empty || !els.length) return;
        sliceTap(chart.$labels[els[0].index]);
      },
    },
  });
  chart.$sig = sig;
  chart.$labels = labels;
  chart.$empty = empty;
  if (!empty && selIdx >= 0) animateDetach(selIdx);
}

// First tap selects (shows amount + %); second tap on the same slice drills in.
function sliceTap(lbl) {
  if (drillCategory) {
    selectedSlice = selectedSlice === lbl ? null : lbl;
    refresh();
    return;
  }
  if (selectedSlice !== lbl) {
    selectedSlice = lbl;
    refresh();
    return;
  }
  if (lastDrillable[lbl]) {
    drillCategory = lbl;
    selectedSlice = null;
  } else {
    selectedSlice = null;
  }
  refresh();
}
$("#chartBack").addEventListener("click", () => {
  drillCategory = null;
  selectedSlice = null;
  refresh();
});
// Centre tap (new in v90): the breakdown pop-up of the records behind the
// centre number (centreRecords) — the chart's state is left as it is. The
// button covers only the donut's hole, so slice taps still reach the canvas.
document.getElementById("chartHole")?.addEventListener("click", () => {
  if (typeof categoryBreakdown !== "function") return; // older cached helpers
  openBreakdown(rangeBounds().label, activeType, categoryBreakdown(centreRecords, defCur()));
});

/* ---------------- Records page + multi-select ---------------- */
let multiSelect = false;
let lastTyped = []; // records currently shown on the Records page
// Records page filter: a Set of recFilterKey keys (a bare name = the whole
// category). Rebuilt by recFilterToggle, so it is reassigned, not mutated.
let recFilter = new Set();
let recFilterOpen = new Set(); // categories whose sub rows show in the menu
let recQuery = ""; // notes search text (the bar under the title)
// An older cached finance-helpers.js lacks the filter helpers: the page then
// keeps the category-only filter and hides the search bar.
function recFilterHelpersOk() {
  return typeof recFilterKey === "function" && typeof recFilterRows === "function" &&
    typeof recFilterToggle === "function" && typeof recFilterMatch === "function";
}

function renderBulk(list) {
  const expenses = list.filter((r) => r.type === "expense");
  const invest = list.filter((r) => r.type === "investment");
  const cur = baseCur(list);
  const yr = selectedYear();
  $("#totExp").textContent = fmt(yearTotal("expense"));
  $("#totInv").textContent = fmt(yearTotal("investment"));
  $("#recCardExpense .muted").textContent = yr + " Expenses" + (cur ? " · " + cur : "");
  $("#recCardInvest .muted").textContent = yr + " Investments" + (cur ? " · " + cur : "");
  fitText($("#totExp"), 22, 11);
  fitText($("#totInv"), 22, 11);
  renderNcWarn("recNcWarn", countNotCounted(records, defCur()));
  $("#recCardExpense").classList.toggle("active", activeType === "expense");
  $("#recCardInvest").classList.toggle("active", activeType === "investment");

  let typed = activeType === "expense" ? expenses : invest;
  const helpersOk = recFilterHelpersOk();
  if (helpersOk) typed = typed.filter((r) => recFilterMatch(r, recFilter, recQuery));
  else if (recFilter.size) typed = typed.filter((r) => recFilter.has(r.category));
  lastTyped = typed;
  $("#bulkListTitle").textContent =
    (activeType === "expense" ? "Expense" : "Investment") + " Records";
  $("#bulkRecordCount").textContent = typed.length;
  $("#recFilterBtn").classList.toggle("on", recFilter.size > 0);
  const searchBar = document.getElementById("recSearchBar");
  if (searchBar) searchBar.classList.toggle("hidden", !helpersOk);
  const searchClear = document.getElementById("recSearchClear");
  if (searchClear) searchClear.classList.toggle("hidden", recQuery === "");

  const wrap = $("#bulkList");
  wrap.classList.toggle("select-mode", multiSelect);
  const narrowed = recFilter.size > 0 || (helpersOk && recQuery.trim() !== "");
  $("#bulkEmpty").textContent = narrowed ? "No records match." : "No records in this range.";
  $("#bulkEmpty").classList.toggle("hidden", typed.length > 0);
  wrap.innerHTML = "";
  const visibleIds = new Set(typed.map((r) => r.id));
  [...selected].forEach((id) => !visibleIds.has(id) && selected.delete(id));

  const grouped = dayGroupHelpersOk();
  const buildRow = (r) => {
    const el = document.createElement("div");
    el.className = "rec" + (multiSelect && selected.has(r.id) ? " selected" : "");
    el.dataset.id = r.id; // the row flash finds it (playFlash)
    decorateRecCard(el, r);
    if (multiSelect) {
      const chk = document.createElement("input");
      chk.type = "checkbox";
      chk.className = "rec-check";
      chk.checked = selected.has(r.id);
      chk.tabIndex = -1;
      el.appendChild(chk);
    }
    const inner = document.createElement("div");
    inner.style.cssText =
      "display:flex;gap:12px;flex:1;min-width:0;align-items:flex-start";
    inner.innerHTML = recordCardHTML(r, { grouped });
    el.appendChild(inner);
    bindRuleBadge(inner, r);
    el.addEventListener("click", () => {
      if (multiSelect) {
        if (selected.has(r.id)) selected.delete(r.id);
        else selected.add(r.id);
        el.classList.toggle("selected", selected.has(r.id));
        const c = el.querySelector(".rec-check");
        if (c) c.checked = selected.has(r.id);
        updateSelUI();
      } else {
        openModal(r);
      }
    });
    return el;
  };
  if (grouped) appendDayGroups(wrap, typed, buildRow);
  else typed.forEach((r) => wrap.appendChild(buildRow(r)));
  updateSelUI();
}
function updateSelUI() {
  const n = selected.size;
  const sc = $("#selCount");
  sc.textContent = n + " selected";
  sc.classList.toggle("hidden", !multiSelect);
  $("#msCat").disabled = n === 0;
  $("#msType").disabled = n === 0;
  $("#msDelete").disabled = n === 0;
  const allSel = lastTyped.length > 0 && n === lastTyped.length;
  $("#msAll").classList.toggle("on", allSel);
}

function updateFabs() {
  const onRecords = currentView === "records";
  const onDebtRecords = currentView === "debt-records";
  // Hide the main + FAB on Settings (and its category Edit page), or while ANY
  // multi-select mode is active.
  $("#fab").classList.toggle("hidden",
    currentView === "settings" || currentView === "catedit" || multiSelect || debtMultiSelect);
  // MuniTrakr multi
  $("#multiBtn").classList.toggle("hidden", !onRecords || multiSelect);
  $("#multiBar").classList.toggle("hidden", !(onRecords && multiSelect));
  // DebtTrakr multi — shared by All Debt Records and a person's history
  const onPersonHistory = currentView === "person-history";
  const dbtMultiBtn = document.getElementById("dbtMultiBtn");
  const phShareBtn = document.getElementById("phShareBtn");
  const dbtMultiBar = document.getElementById("dbtMultiBar");
  if (dbtMultiBtn) dbtMultiBtn.classList.toggle("hidden", !onDebtRecords || debtMultiSelect);
  if (phShareBtn) phShareBtn.classList.toggle("hidden",
    !onPersonHistory || debtMultiSelect || !lastPhRows.length);
  if (dbtMultiBar) dbtMultiBar.classList.toggle("hidden",
    !((onDebtRecords || onPersonHistory) && debtMultiSelect));
}
function enterMulti() {
  multiSelect = true;
  selected.clear();
  renderBulk(records.filter(inRange));
  updateFabs();
}
function exitMulti() {
  multiSelect = false;
  selected.clear();
  renderBulk(records.filter(inRange));
  updateFabs();
}
$("#multiBtn").addEventListener("click", enterMulti);
$("#msCancel").addEventListener("click", exitMulti);
$("#msAll").addEventListener("click", () => {
  const allSel = lastTyped.length > 0 && selected.size === lastTyped.length;
  selected.clear();
  if (!allSel) lastTyped.forEach((r) => selected.add(r.id));
  renderBulk(records.filter(inRange));
});
$("#msDelete").addEventListener("click", async () => {
  if (!selected.size) return;
  if (!confirm("Delete " + selected.size + " record(s)? This can't be undone."))
    return;
  // Storage full: nothing was deleted — banner, and the selection stays.
  try {
    await api("/records/bulk", "POST", {
      action: "delete",
      ids: [...selected],
    });
  } catch (err) {
    if (showSaveError(err)) return;
    throw err;
  }
  exitMulti();
  await loadRecords();
});
$("#msType").addEventListener("click", async () => {
  if (!selected.size) return;
  const ids = [...selected];
  const sel = records.filter((r) => ids.includes(r.id));
  const allExp = sel.every((r) => r.type === "expense");
  try {
    await api("/records/bulk", "POST", {
      action: "update",
      ids,
      type: allExp ? "investment" : "expense",
    });
  } catch (err) {
    if (showSaveError(err)) return;
    throw err;
  }
  exitMulti();
  await loadRecords();
});
$$("#recCardExpense, #recCardInvest").forEach((card) =>
  card.addEventListener("click", () => {
    activeType = card.dataset.type;
    selected.clear();
    recFilter = new Set(); // categories differ per type (the search text stays)
    recFilterOpen.clear();
    $("#recFilterMenu").classList.add("hidden");
    drillCategory = null;
    selectedSlice = null;
    refresh();
  })
);

/* ---- Records page: filter by category / sub-category ---- */
// One row per category; a category with sub rows (recFilterRows) gets an arrow
// that shows them indented under it. Rows are addressed by index (data-ci /
// data-si) — filter keys contain a NUL, which can't live in an attribute.
// `opening`: the menu is about to open, so partly-ticked categories expand.
function buildFilterMenu(opening) {
  const menu = $("#recFilterMenu");
  const keepScroll = menu.scrollTop; // a rebuild after a tap stays where it was
  const cats = settings[activeType] || [];
  const helpersOk = recFilterHelpersOk();
  const rows = helpersOk
    ? recFilterRows(cats, records.filter((r) => r.type === activeType && inRange(r)), recFilter)
    : cats.map((c) => ({ name: c.name, state: recFilter.has(c.name) ? "on" : "off", subs: [] }));
  if (opening)
    rows.forEach((row) => {
      if (row.state === "part" && row.subs.length) recFilterOpen.add(row.name);
    });
  const nameHTML = (s) => `<span class="filter-nm">${escapeHtml(s)}</span>`;
  menu.innerHTML =
    rows
      .map((row, ci) => {
        const c = cats[ci];
        const open = row.subs.length > 0 && recFilterOpen.has(row.name);
        let html = `<div class="filter-row"><button type="button" class="filter-opt" data-ci="${ci}"><input type="checkbox" ${
          row.state === "on" ? "checked" : ""
        } /><span class="pick-ico" style="background:${c.color}">${iconSvg(
          c.icon || "tag"
        )}</span>${nameHTML(row.name)}</button>`;
        if (row.subs.length)
          html += `<button type="button" class="filter-exp${open ? " open" : ""}" data-ci="${ci}" aria-expanded="${open}" aria-label="Sub-categories of ${escapeHtml(
            row.name
          )}"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></button>`;
        html += `</div>`;
        if (open)
          html +=
            `<div class="filter-subs">` +
            row.subs
              .map((s, si) => {
                let tile;
                let label = s.name;
                if (s.kind === "sub") tile = subTileHTML(c, c.subs[si]);
                else if (s.kind === "none") {
                  tile = `<span class="pick-ico" style="background:#3a4152">${iconSvg("tag")}</span>`;
                  label = NO_SUB_LABEL;
                } else
                  tile = `<span class="pick-ico" style="background:${subColor(
                    activeType, row.name, s.name
                  )}">${iconSvg(subIcon(activeType, row.name, s.name))}</span>`;
                return `<button type="button" class="filter-opt${
                  s.kind === "none" ? " nosub" : ""
                }" data-ci="${ci}" data-si="${si}"><input type="checkbox" ${
                  s.on ? "checked" : ""
                } />${tile}${nameHTML(label)}</button>`;
              })
              .join("") +
            `</div>`;
        return html;
      })
      .join("") +
    `<button type="button" class="filter-clear" id="recFilterClear">Clear filters</button>`;
  // "Some of it" shows as the checkbox's dash; only settable from script.
  rows.forEach((row, ci) => {
    if (row.state !== "part") return;
    const box = menu.querySelector(`.filter-row .filter-opt[data-ci="${ci}"] input`);
    if (box) box.indeterminate = true;
  });
  const retick = () => {
    buildFilterMenu();
    renderBulk(records.filter(inRange));
  };
  menu.querySelectorAll(".filter-opt").forEach((b) =>
    b.addEventListener("click", (e) => {
      e.stopPropagation(); // keep the dropdown open while picking
      const row = rows[+b.dataset.ci];
      const sub = b.dataset.si == null ? null : row.subs[+b.dataset.si];
      if (helpersOk) recFilter = recFilterToggle(recFilter, row, sub ? sub.key : null);
      else if (recFilter.has(row.name)) recFilter.delete(row.name); // old helpers: categories only
      else recFilter.add(row.name);
      retick();
    })
  );
  menu.querySelectorAll(".filter-exp").forEach((b) =>
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const n = rows[+b.dataset.ci].name;
      const expanding = !recFilterOpen.has(n);
      if (expanding) recFilterOpen.add(n);
      else recFilterOpen.delete(n);
      buildFilterMenu();
      if (expanding) revealFilterSubs(menu, b.dataset.ci);
    })
  );
  menu.querySelector("#recFilterClear").addEventListener("click", (e) => {
    e.stopPropagation();
    recFilter = new Set(); // ticks only — the search text and open rows stay
    retick();
  });
  menu.scrollTop = keepScroll;
}
// After an expand tap: scroll the MENU (never the page) just enough to show
// the category's new sub rows — as many as fit without pushing the category
// row itself out of the top.
function revealFilterSubs(menu, ci) {
  const exp = menu.querySelector(`.filter-exp[data-ci="${ci}"]`);
  const row = exp && exp.closest(".filter-row");
  const block = row && row.nextElementSibling;
  if (!block || !block.classList.contains("filter-subs")) return;
  const top = menu.getBoundingClientRect().top + menu.clientTop;
  const bottom = top + menu.clientHeight;
  const over = block.getBoundingClientRect().bottom + 6 - bottom; // 6 = menu padding
  if (over <= 0) return;
  const room = row.getBoundingClientRect().top - top;
  menu.scrollTop += Math.max(0, Math.min(over, room));
}
$("#recFilterBtn").addEventListener("click", (e) => {
  e.stopPropagation();
  const m = $("#recFilterMenu");
  const open = m.classList.contains("hidden");
  if (open) buildFilterMenu(true);
  m.classList.toggle("hidden");
  if (open) m.scrollTop = 0; // a fresh open starts at the top
});

// Notes search bar (always shown under the title). An older cached
// index.html has no bar: recQuery then stays "" and nothing else changes.
const recSearchInput = document.getElementById("recSearch");
const recSearchClearBtn = document.getElementById("recSearchClear");
if (recSearchInput) {
  recSearchInput.value = ""; // never restored across reloads
  recSearchInput.addEventListener("input", () => {
    recQuery = recSearchInput.value;
    renderBulk(records.filter(inRange));
  });
  recSearchInput.addEventListener("keydown", (e) => {
    if (e.isComposing) return; // Enter is confirming an IME word, not submitting
    if (e.key === "Enter") {
      e.preventDefault();
      recSearchInput.blur(); // dismiss the keyboard
    }
  });
}
if (recSearchClearBtn) {
  // The tap must not move focus: then the input still has it only when the
  // keyboard was up, and only then is it refocused (a dismissed keyboard
  // stays down).
  recSearchClearBtn.addEventListener("mousedown", (e) => e.preventDefault());
  recSearchClearBtn.addEventListener("click", (e) => {
    e.preventDefault();
    recQuery = "";
    if (recSearchInput) {
      const hadFocus = document.activeElement === recSearchInput;
      recSearchInput.value = "";
      if (hadFocus) recSearchInput.focus();
    }
    renderBulk(records.filter(inRange));
  });
}
// Bulk modal uses the active type's categories (records in the Records
// tab are filtered to the active Expense/Investment type).
function buildBulkCatMenu() {
  const menu = $("#bulkCatMenu");
  menu.innerHTML = (settings[activeType] || [])
    .map(
      (c) =>
        `<button type="button" class="picker-opt" data-name="${escapeHtml(
          c.name
        )}"><span class="pick-ico" style="background:${c.color}">${iconSvg(
          c.icon || "tag"
        )}</span><span>${escapeHtml(c.name)}</span></button>`
    )
    .join("");
  menu.querySelectorAll(".picker-opt").forEach((b) =>
    b.addEventListener("click", () => {
      bulkSetCategory(b.dataset.name);
      menu.classList.add("hidden");
    })
  );
}
function bulkSetCategory(name) {
  $("#bulkCat").value = name || "";
  const c = name ? findCat(activeType, name) : null;
  const val = $("#bulkCatVal");
  if (c) {
    val.classList.remove("placeholder");
    val.innerHTML =
      `<span class="pick-ico" style="background:${c.color}">${iconSvg(
        c.icon || "tag"
      )}</span><span>${escapeHtml(c.name)}</span>`;
  } else {
    val.classList.add("placeholder");
    val.textContent = "Select a category";
  }
  bulkSetSub("");
  buildBulkSubMenu(name);
}
function buildBulkSubMenu(catName) {
  const c = catName ? findCat(activeType, catName) : null;
  const subs = c ? c.subs : [];
  const field = $("#bulkSubField");
  const menu = $("#bulkSubMenu");
  if (!subs.length) {
    field.classList.add("hidden");
    menu.innerHTML = "";
    return;
  }
  field.classList.remove("hidden");
  menu.innerHTML =
    `<button type="button" class="picker-opt" data-name="">
       <span class="pick-dot" style="background:#3a4152"></span><span>None</span>
     </button>` +
    subs
      .map(
        (s) =>
          `<button type="button" class="picker-opt" data-name="${escapeHtml(
            s.name
          )}">${subTileHTML(c, s)}<span>${escapeHtml(s.name)}</span></button>`
      )
      .join("");
  menu.querySelectorAll(".picker-opt").forEach((b) =>
    b.addEventListener("click", () => {
      bulkSetSub(b.dataset.name);
      menu.classList.add("hidden");
    })
  );
}
function bulkSetSub(name) {
  $("#bulkSub").value = name || "";
  const c = name ? findCat(activeType, $("#bulkCat").value) : null;
  const s = c && c.subs.find((x) => x.name === name);
  const val = $("#bulkSubVal");
  if (s)
    val.innerHTML = `${subTileHTML(c, s)}<span>${escapeHtml(s.name)}</span>`;
  else val.textContent = "None";
}
$("#bulkCatBtn").addEventListener("click", (e) => {
  e.stopPropagation();
  $("#bulkSubMenu").classList.add("hidden");
  $("#bulkCatMenu").classList.toggle("hidden");
});
$("#bulkSubBtn").addEventListener("click", (e) => {
  e.stopPropagation();
  $("#bulkCatMenu").classList.add("hidden");
  $("#bulkSubMenu").classList.toggle("hidden");
});
$("#msCat").addEventListener("click", () => {
  if (!selected.size) return;
  $("#bulkCat").value = "";
  $("#bulkSub").value = "";
  $("#bulkModalError").textContent = "";
  $("#bulkCatMenu").classList.add("hidden");
  $("#bulkSubMenu").classList.add("hidden");
  buildBulkCatMenu();
  bulkSetCategory("");
  $("#bulkModal").classList.remove("hidden");
  syncModalLock();
});
$("#bulkModalClose").addEventListener("click", () => {
  $("#bulkModal").classList.add("hidden");
  syncModalLock();
});
$("#bulkModal").addEventListener("click", (e) => {
  if (e.target.id === "bulkModal") {
    $("#bulkModal").classList.add("hidden");
    syncModalLock();
  }
});
$("#bulkApply").addEventListener("click", async () => {
  const category = $("#bulkCat").value.trim();
  const subcategory = $("#bulkSub").value.trim();
  if (!category)
    return ($("#bulkModalError").textContent = "Select a category");
  // Storage full: the banner shows over the sheet, which stays open.
  try {
    await api("/records/bulk", "POST", {
      action: "update",
      ids: [...selected],
      category,
      subcategory,
    });
  } catch (err) {
    if (showSaveError(err)) return;
    throw err;
  }
  $("#bulkModal").classList.add("hidden");
  syncModalLock();
  exitMulti();
  await loadRecords();
});

/* ---------------- View switching ---------------- */
function showView(v) {
  // Mode-compatibility gate — a persisted view from the wrong mode (e.g.
  // iOS PWA closed while on "person-history" then reopened in finance mode,
  // since mode is intentionally not persisted) must auto-redirect to the
  // dashboard, otherwise the wrong-mode view renders empty.
  const DEBT_ONLY = new Set(["person-history", "debt-records"]);
  const FINANCE_ONLY = new Set(["records", "summary", "catedit"]);
  if (DEBT_ONLY.has(v) && currentMode !== "debt") v = "dashboard";
  else if (FINANCE_ONLY.has(v) && currentMode !== "finance") v = "dashboard";
  // The category Edit page only exists with a draft (openCatEdit); an older
  // cached index.html has no such view at all.
  const catEditView = document.getElementById("view-catedit");
  if (v === "catedit" && (!catEdit || !catEditView)) v = "dashboard";
  if (v !== "catedit") catEdit = null; // leaving the Edit page drops its draft

  if (v !== "records" && multiSelect) {
    multiSelect = false;
    selected.clear();
  }
  // DebtTrakr select mode runs on two screens — never carry it off the one it started on.
  if (debtMultiSelect && v !== currentView) {
    debtMultiSelect = false;
    debtSelected.clear();
  }
  currentView = v;
  const onDebtMode = currentMode === "debt";
  document.getElementById("view-dashboard").classList.toggle("hidden", !(v === "dashboard" && !onDebtMode));
  document.getElementById("view-debt-dashboard").classList.toggle("hidden", !(v === "dashboard" && onDebtMode));
  document.getElementById("view-records").classList.toggle("hidden", v !== "records");
  document.getElementById("view-settings").classList.toggle("hidden", v !== "settings");
  document.getElementById("view-summary").classList.toggle("hidden", v !== "summary");
  if (catEditView) catEditView.classList.toggle("hidden", v !== "catedit");
  const phView = document.getElementById("view-person-history");
  if (phView) phView.classList.toggle("hidden", v !== "person-history");
  const dbtRecView = document.getElementById("view-debt-records");
  if (dbtRecView) dbtRecView.classList.toggle("hidden", v !== "debt-records");
  if (v !== "settings")
    document.querySelectorAll("#view-settings .settings-block").forEach((b) =>
      b.classList.add("collapsed")
    );
  const dockHidden =
    v === "settings" || v === "catedit" || v === "summary" || v === "person-history" ||
    v === "debt-records" || onDebtMode;
  document.getElementById("rangeDock").classList.toggle("hidden", dockHidden);
  // No dock → nothing to clear; let the floating buttons sit lower.
  document.body.classList.toggle("no-dock", dockHidden);
  document.getElementById("recFilterMenu").classList.add("hidden");
  const dbtFilterMenu = document.getElementById("dbtRecFilterMenu");
  if (dbtFilterMenu) dbtFilterMenu.classList.add("hidden");
  if (v === "settings") {
    document.querySelectorAll("#view-settings .settings-block").forEach((block) => {
      const m = block.dataset.mode || "any";
      block.style.display = (m === "any" || m === currentMode) ? "" : "none";
    });
    if (currentMode === "finance") renderRecurringSection();
    if (currentMode === "debt") renderPeopleSection();
  }
  if (v === "dashboard") {
    if (onDebtMode) renderDebtDashboard();
    else renderConfirmBanner();
  }
  if (v === "person-history") renderPersonHistory(_currentHistoryPersonId);
  if (v === "debt-records") renderDebtRecords();
  if (v === "summary") renderSummary();
  updateFabs();
  updateSettingsBtn();
  updateDockTheme();
  savePrefs();
}
const GEAR_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/></svg>';
const BACK_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>';
// Settings, Summary and the category Edit page: the gear is a back arrow and
// the other floating buttons (chart, cloud) are hidden.
const onBackPage = () =>
  currentView === "settings" || currentView === "summary" || currentView === "catedit";
function updateSettingsBtn() {
  const back = onBackPage();
  const btn = $("#settingsBtn");
  $("#settingsIco").innerHTML = back ? BACK_SVG : GEAR_SVG;
  btn.classList.toggle("is-back", back);
  btn.setAttribute(
    "aria-label",
    back ? "Back" : "Settings"
  );
  // Summary (chart) button: MuniTrakr only, never on Settings (or its category
  // Edit page) nor on the Summary page itself (only the back arrow there).
  const sb = $("#summaryBtn");
  if (sb) sb.classList.toggle("hidden", currentMode !== "finance" || back);
  renderSyncBtn(); // cloud button: same pages, placed by the chart button
}
function updateDockTheme() {
  // accent (purple = Expenses, blue = Investments) applies app-wide
  $("#app").classList.toggle("t-invest", activeType === "investment");
  $("#app").classList.toggle("t-expense", activeType !== "investment");
}
const THEMES = ["default", "aero", "yoimiya"];
function applyTheme(name) {
  const t = THEMES.includes(name) ? name : "default";
  THEMES.forEach((x) => {
    const on = x === t;
    document.body.classList.toggle("theme-" + x, on);
    document.documentElement.classList.toggle("theme-" + x, on);
  });
  if (t === "yoimiya") Fireworks.start();
  else Fireworks.stop();
}
function applyHeaderIcon() {
  const a = document.getElementById("headerIcon");
  if (a) a.src = headerIconHref(settings, currentMode === "debt" ? "debt" : "finance");
}
// iOS reads the home-screen icon from <link rel="apple-touch-icon"> only at
// the moment of Share -> Add to Home Screen, so this swaps in a FRESH link
// element (not an href edit) for the user's pick, at startup and on change.
function applyHomeIcon() {
  document.head
    .querySelectorAll('link[rel="apple-touch-icon"]')
    .forEach((el) => el.remove());
  const link = document.createElement("link");
  link.rel = "apple-touch-icon";
  link.href = homeIconHref(settings);
  document.head.appendChild(link);
}
// Resize an uploaded image to a small square data-URL (keeps localStorage tiny).
// size defaults to 160px; fill (e.g. "#ffffff") paints behind transparent areas.
function fileToIconDataURL(file, cb, size, fill) {
  const fr = new FileReader();
  fr.onload = () => {
    const img = new Image();
    img.onload = () => {
      const S = size || 160;
      const c = document.createElement("canvas");
      c.width = c.height = S;
      const g = c.getContext("2d");
      if (fill) {
        g.fillStyle = fill;
        g.fillRect(0, 0, S, S);
      }
      const m = Math.min(img.width, img.height);
      g.drawImage(
        img,
        (img.width - m) / 2,
        (img.height - m) / 2,
        m,
        m,
        0,
        0,
        S,
        S
      );
      cb(c.toDataURL("image/png"));
    };
    img.onerror = () => cb(null);
    img.src = fr.result;
  };
  fr.onerror = () => cb(null);
  fr.readAsDataURL(file);
}
async function persistSettings() {
  try {
    settings = await api("/settings", "PUT", buildSettingsPayload());
    syncDraftsFromSettings();
  } catch {}
}
// Shared failure message for the icon-picker uploads.
function _showIconReadError(msg) {
  if (msg) { msg.style.color = ""; msg.textContent = "Couldn't read that image."; }
}
function _isStandalone() {
  return (
    navigator.standalone === true ||
    (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches)
  );
}

/* ---- Icon pickers (Settings → Theme): home-screen icon + both header icons ----
   One component serves all three: each entry names its wrapper, the settings
   keys it edits (choice + uploaded picture), its message line, the upload
   size/fill and what to re-apply after a change. */
const ICON_PICKERS = [
  {
    wrap: "iconPickHome", title: "Home-screen icon", msg: "homeIconMsg",
    choiceKey: "homeIcon", picKey: "homeIconCustom",
    size: 180, fill: "#ffffff", apply: () => applyHomeIcon(), home: true,
  },
  {
    wrap: "iconPickFinance", title: "MuniTrakr header icon", msg: "hiFinanceMsg",
    choiceKey: "headerIconFinanceChoice", picKey: "headerIconFinance",
    size: 160, fill: null, apply: () => applyHeaderIcon(),
  },
  {
    wrap: "iconPickDebt", title: "DebtTrakr header icon", msg: "hiDebtMsg",
    choiceKey: "headerIconDebtChoice", picKey: "headerIconDebt",
    size: 160, fill: null, apply: () => applyHeaderIcon(),
  },
];
const ICON_CHOICE_LABELS = { wallet: "Wallet", yoimiya: "Yoimiya", custom: "your picture" };
function _iconPicture(p) {
  const u = settings && settings[p.picKey];
  return typeof u === "string" && u.startsWith("data:image/") ? u : null;
}
// The tile really in effect: a "custom" pick without a stored picture falls
// back to the wallet, the same way iconHref() does.
function _iconPickerChoice(p) {
  return effectiveIconChoice(settings && settings[p.choiceKey], settings && settings[p.picKey]);
}
function renderIconPickers() {
  const standalone = _isStandalone();
  ICON_PICKERS.forEach((p) => {
    const wrap = document.getElementById(p.wrap);
    if (!wrap) return;
    const sel = _iconPickerChoice(p);
    wrap.querySelectorAll(".iconpick-tile").forEach((b) => {
      const on = b.dataset.icon === sel;
      b.classList.toggle("selected", on);
      b.setAttribute("aria-checked", on ? "true" : "false");
    });
    const pic = _iconPicture(p);
    const img = wrap.querySelector(".iconpick-pic");
    const plus = wrap.querySelector(".iconpick-plus");
    if (img) {
      if (pic) img.src = pic;
      else img.removeAttribute("src");
      img.hidden = !pic;
    }
    if (plus) plus.hidden = !!pic;
    if (!p.home) return;
    // In the installed app the home-screen icon is already fixed, so its tiles
    // are hidden — only the label, the hint and the message line stay.
    wrap.hidden = standalone;
    const hint = $("#homeIconHint");
    if (hint) {
      hint.textContent = standalone
        ? "Your Home Screen icon is already set. To change it: back up (Backup & Restore below), remove the app from your Home Screen, open the site in Safari, pick an icon here, add it again, then restore your backup in the new copy — it starts empty."
        : "Pick this before Safari → Share → Add to Home Screen. Once added, the icon can't change. To switch later, back up first (Backup & Restore below) — a re-added app starts empty — then remove it, pick again here in Safari, add it again, and restore your backup.";
    }
  });
}
// persistSettings() swallows a failed save (api() throws StorageFullError
// when storage is full), so read the saved copy back to confirm the pick (and
// picture) really landed.
function _iconChoiceSaved(p, choice, pic) {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    const saved = s && s.settings;
    if (!saved || saved[p.choiceKey] !== choice) return false;
    return choice !== "custom" || saved[p.picKey] === pic;
  } catch {
    return false;
  }
}
async function _setIconChoice(p, choice) {
  settings[p.choiceKey] = choice;
  const pic = settings[p.picKey];
  p.apply();
  renderIconPickers();
  await persistSettings();
  const msg = document.getElementById(p.msg);
  if (!_iconChoiceSaved(p, choice, pic)) {
    if (msg) {
      msg.style.color = "";
      msg.textContent =
        "Couldn't save your choice — storage may be full. It's used for now but won't be remembered.";
    }
    return;
  }
  if (msg) {
    msg.style.color = "var(--in)";
    msg.textContent = p.title + " set to " + ICON_CHOICE_LABELS[choice] + ".";
  }
}
ICON_PICKERS.forEach((p) => {
  const wrap = document.getElementById(p.wrap);
  if (!wrap) return;
  const inEl = wrap.querySelector(".iconpick-input");
  wrap.querySelectorAll(".iconpick-tile").forEach((b) => {
    b.addEventListener("click", () => {
      const choice = b.dataset.icon;
      // "Your picture": no picture yet → pick one; already selected → replace it.
      if (choice === "custom" && (!_iconPicture(p) || _iconPickerChoice(p) === "custom")) {
        if (inEl) inEl.click();
        return;
      }
      _setIconChoice(p, choice);
    });
  });
  if (inEl) {
    inEl.addEventListener("change", (e) => {
      const f = e.target.files[0];
      e.target.value = "";
      if (!f) return;
      const msg = document.getElementById(p.msg);
      if (msg) msg.textContent = "";
      fileToIconDataURL(
        f,
        async (url) => {
          if (!url) {
            _showIconReadError(msg);
            return;
          }
          settings[p.picKey] = url;
          await _setIconChoice(p, "custom");
        },
        p.size,
        p.fill
      );
    });
  }
});

/* ---- Card accent picker (Settings → Theme): main category colour on records ----
   Four radio tiles (#accentPick); a tap applies at once like the theme: it
   saves through PUT /settings and re-renders the lists. If the save fails
   (api() throws — StorageFullError when storage is full — or the read-back
   shows it didn't land) the whole in-memory settings go back to the copy from
   before the tap (like persistCategories) — not only the choice: the payload
   also carried unsaved page edits (currency list, FX markup, share language)
   that must not linger in `settings` — and #accentMsg says so.
   With an older cached finance-helpers.js the tiles show Off and do nothing. */
function cardAccentHelpersOk() {
  return typeof normalizeCardAccent === "function" && typeof cardAccentParts === "function";
}
function renderAccentPicker() {
  const wrap = document.getElementById("accentPick"); // older cached index.html: none
  if (!wrap) return;
  const cur = cardAccentHelpersOk() ? normalizeCardAccent(settings.cardAccent) : "none";
  wrap.querySelectorAll(".accpick-tile").forEach((b) => {
    const on = b.dataset.accent === cur;
    b.classList.toggle("selected", on);
    b.setAttribute("aria-checked", on ? "true" : "false");
  });
}
function _cardAccentSaved(mode) {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    return !!(s && s.settings && s.settings.cardAccent === mode);
  } catch {
    return false;
  }
}
async function setCardAccent(mode) {
  const msg = document.getElementById("accentMsg");
  if (msg) msg.textContent = "";
  const prevSettings = settings;
  const prev = settings.cardAccent;
  settings.cardAccent = mode;
  renderAccentPicker();
  let ok = false;
  try {
    settings = await api("/settings", "PUT", buildSettingsPayload());
    ok = _cardAccentSaved(mode);
  } catch {
    ok = false;
  }
  if (ok) {
    syncDraftsFromSettings();
  } else {
    // Back to the settings from before the tap. The drafts were never synced
    // from the failed payload, so they (and the Settings inputs) still hold
    // the saved values plus the user's own unsaved typing, as before the tap.
    settings = prevSettings;
    settings.cardAccent = prev;
    loadStore(); // drop the unsaved in-memory store change
    renderAccentPicker();
    if (msg) msg.textContent = "Couldn't save your choice — storage may be full.";
  }
  refresh();
}
(() => {
  const wrap = document.getElementById("accentPick");
  if (!wrap) return;
  wrap.querySelectorAll(".accpick-tile").forEach((b) => {
    b.addEventListener("click", () => {
      if (!cardAccentHelpersOk()) return;
      const mode = normalizeCardAccent(b.dataset.accent);
      if (mode === normalizeCardAccent(settings.cardAccent)) return;
      setCardAccent(mode);
    });
  });
})();

/* ---- Fireworks backdrop (Yoimiya) — 3–6 random bursts at a time ---- */
const Fireworks = (() => {
  const cv = document.getElementById("fxCanvas");
  const ctx = cv && cv.getContext("2d");
  const COLORS = [
    "#ff7a18", "#ffae3b", "#ffd166", "#ff4d3d",
    "#ff2e63", "#fff1c9", "#ff9a3d",
  ];
  let raf = 0,
    running = false,
    rockets = [],
    parts = [],
    last = 0,
    nextLaunch = 0,
    W = 0,
    H = 0,
    DPR = 1;

  function resize() {
    if (!cv) return;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    cv.width = W * DPR;
    cv.height = H * DPR;
    cv.style.width = W + "px";
    cv.style.height = H + "px";
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  const rnd = (a, b) => a + Math.random() * (b - a);

  function launch() {
    const x = rnd(W * 0.12, W * 0.88);
    rockets.push({
      x,
      y: H + 8,
      tx: x + rnd(-40, 40),
      ty: rnd(H * 0.10, H * 0.72), // random burst height — low to high
      vy: rnd(-11, -9),            // enough lift to reach the high ones
      col: COLORS[(Math.random() * COLORS.length) | 0],
    });
  }
  function explode(x, y, col) {
    const n = 46 + ((Math.random() * 36) | 0);
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n + rnd(-0.08, 0.08);
      const sp = rnd(1.2, 3.9);
      parts.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 1,
        decay: rnd(0.009, 0.019),
        col: Math.random() < 0.18 ? "#fff1c9" : col,
        r: rnd(1.4, 2.6),
      });
    }
  }
  function frame(t) {
    if (!running) return;
    if (!last) last = t;
    last = t;
    // active bursts = rockets + lingering explosions; keep 3–6 going
    if (t > nextLaunch) {
      const active = rockets.length + (parts.length > 60 ? 2 : 0);
      const target = 3 + ((Math.random() * 4) | 0); // 3..6
      if (active < target) launch();
      nextLaunch = t + rnd(340, 880);
    }
    // no trail — clear fully each frame; glow comes from shadowBlur
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = "lighter";

    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.vy += 0.055; // lower gravity so it climbs higher before bursting
      r.x += (r.tx - r.x) * 0.02;
      r.y += r.vy;
      ctx.shadowColor = r.col;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.fillStyle = r.col;
      ctx.arc(r.x, r.y, 2.4, 0, 7);
      ctx.fill();
      if (r.y <= r.ty || r.vy >= 0) {
        explode(r.x, r.y, r.col);
        rockets.splice(i, 1);
      }
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.vx *= 0.985;
      p.vy = p.vy * 0.985 + 0.034;
      p.x += p.vx;
      p.y += p.vy;
      p.life -= p.decay;
      if (p.life <= 0) {
        parts.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = Math.max(p.life, 0);
      ctx.shadowColor = p.col;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.fillStyle = p.col;
      ctx.arc(p.x, p.y, p.r, 0, 7);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    raf = requestAnimationFrame(frame);
  }
  function start() {
    if (!ctx || running) return;
    running = true;
    resize();
    window.addEventListener("resize", resize);
    last = 0;
    nextLaunch = 0;
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    rockets = [];
    parts = [];
    window.removeEventListener("resize", resize);
    if (ctx) ctx.clearRect(0, 0, cv.width, cv.height);
  }
  document.addEventListener("visibilitychange", () => {
    if (!running) return;
    if (document.hidden) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    } else {
      last = 0;
      raf = requestAnimationFrame(frame);
    }
  });
  return { start, stop };
})();
$("#setTheme") &&
  $("#setTheme").addEventListener("change", async (e) => {
    const t = e.target.value;
    const prev = settings.theme || "default";
    settings.theme = t;
    applyTheme(t);
    try {
      settings = await api("/settings", "PUT", buildSettingsPayload());
      syncDraftsFromSettings();
    } catch (err) {
      // Storage full: back to the saved theme (the banner says nothing
      // changed); any other failure keeps the old quiet behaviour.
      if (showSaveError(err)) {
        settings.theme = prev;
        applyTheme(prev);
        e.target.value = prev;
      }
    }
    refresh();
  });
$("#viewAllBtn").addEventListener("click", () => showView("records"));
$("#recBack").addEventListener("click", () => showView("dashboard"));
let prevView = "dashboard";
function enterSettings() {
  prevView = currentView;
  openSettings();
  showView("settings");
}
$("#settingsBtn").addEventListener("click", () => {
  if (currentView === "settings") {
    showView(prevView === "settings" ? "dashboard" : prevView);
  } else if (currentView === "catedit") {
    leaveCatEdit();
  } else if (currentView === "summary") {
    leaveSummary();
  } else {
    enterSettings();
  }
});
// Summary page: the chart button opens it (remembering where from); the chart
// button is hidden on the page, and the back arrow returns there.
function enterSummary() {
  summaryPrev = currentView;
  summaryYear = null; // open on the current year
  showView("summary");
}
function leaveSummary() {
  showView(summaryPrev === "summary" || summaryPrev === "settings" ? "dashboard" : summaryPrev);
}
// New in v87: guarded so a newer app.js on an older cached index.html still boots.
const summaryBtnEl = $("#summaryBtn");
if (summaryBtnEl) summaryBtnEl.addEventListener("click", () => {
  if (currentView !== "summary") enterSummary();
});
$$("#sumSeg button").forEach((b) =>
  b.addEventListener("click", () => {
    summaryMode = b.dataset.sumMode;
    savePrefs();
    renderSummary();
  })
);
const sumYearPrevEl = $("#sumYearPrev");
if (sumYearPrevEl) sumYearPrevEl.addEventListener("click", () => {
  summaryYear = summaryShownYear - 1;
  renderSummary();
});
const sumYearNextEl = $("#sumYearNext");
if (sumYearNextEl) sumYearNextEl.addEventListener("click", () => {
  summaryYear = summaryShownYear + 1;
  renderSummary();
});
// Breakdown pop-up (#sumDetailModal, new in v89; shared since v90): a
// categoryBreakdown result (finance-helpers.js) → its categories (largest
// first, with their share of the total) and, under each, its sub-categories,
// titled `title`. type = "expense" (Spent) or "investment" (Invested). Opened by
// the Summary page's numbers (openSumDetail) and the dashboard donut's centre.
function openBreakdown(title, type, b) {
  const m = document.getElementById("sumDetailModal");
  const list = document.getElementById("sumDetailList");
  if (!m || !list || !b) return;
  const def = defCur();
  const spent = type === "expense";
  $("#sumDetailTitle").textContent = title;
  const tot = $("#sumDetailTotal");
  tot.className = "sd-total " + (spent ? "amt-out" : "amt-in");
  tot.innerHTML = `<span>${spent ? "Spent" : "Invested"}</span><strong>${escapeHtml(fmt(b.total, def))}</strong>`;
  const tile = (icon, color, small) =>
    `<span class="pick-ico${small ? " sd-ico-s" : " sd-ico"}" style="background:${escapeHtml(color)}">${
      iconSvg(icon)}</span>`;
  list.innerHTML = b.categories.map((c) =>
    `<div class="sd-cat"><div class="sd-row">${tile(catIcon(type, c.name), catColor(type, c.name))}` +
    `<div class="sd-name"><b>${c.name ? escapeHtml(c.name) : "(no category)"}</b><small>${c.pct}%</small></div>` +
    `<span class="sd-amt">${escapeHtml(fmt(c.amount))}</span></div>` +
    c.subs.map((s) => {
      // "" = this category's records with no sub-category (category's icon + colour)
      const ico = s.name ? subIcon(type, c.name, s.name) : catIcon(type, c.name);
      const col = s.name ? subColor(type, c.name, s.name) : catColor(type, c.name);
      return `<div class="sd-sub">${tile(ico, col, true)}` +
        `<span class="sd-name">${s.name ? escapeHtml(s.name) : "No sub-category"}</span>` +
        `<span class="sd-amt">${escapeHtml(fmt(s.amount))}</span></div>`;
    }).join("") + `</div>`).join("");
  m.classList.remove("hidden");
  list.scrollTop = 0; // after un-hiding: a hidden list ignores (and keeps) its scroll position
  document.body.classList.add("modal-open");
}
// Summary page: a tapped spent / invested number → that period's breakdown.
// summaryBreakdown counts through amountInDefault like summarizeTotals, so the
// pop-up total equals the tapped number. month = 0-11, or null for a whole
// year (Years view).
function openSumDetail(type, year, month) {
  if (typeof summaryBreakdown !== "function") return;
  openBreakdown(month == null ? String(year) : SUM_MONTHS_FULL[month] + " " + year, type,
    summaryBreakdown(records, defCur(), { type, year, month }));
}
function closeSumDetail() {
  const m = document.getElementById("sumDetailModal");
  if (m) m.classList.add("hidden");
  if (!document.querySelector(".modal-overlay:not(.hidden)"))
    document.body.classList.remove("modal-open");
}
const sumRowsEl = $("#sumRows");
if (sumRowsEl) sumRowsEl.addEventListener("click", (e) => {
  const b = e.target.closest("button.sum-tap");
  if (!b) return;
  openSumDetail(b.dataset.type, Number(b.dataset.y), b.dataset.m === "" ? null : Number(b.dataset.m));
});
document.getElementById("sumDetailClose")?.addEventListener("click", closeSumDetail);
document.getElementById("sumDetailModal")?.addEventListener("click", (e) => {
  if (e.target.id === "sumDetailModal") closeSumDetail();
});
// Not-counted warning (all six screens) → Settings, Currencies block
// expanded and scrolled into view. The back button returns to the screen.
$$(".nc-warn").forEach((w) =>
  w.addEventListener("click", () => {
    if (currentView !== "settings") enterSettings();
    const block = document.getElementById("currencyBlock");
    if (!block) return;
    block.classList.remove("collapsed");
    block.scrollIntoView({ block: "start" });
  })
);

/* ---------------- Record modal (select-only pickers) ---------------- */
function buildCatMenu() {
  const menu = $("#catPickMenu");
  const cats = settings[modalType] || [];
  menu.innerHTML = cats
    .map(
      (c) =>
        `<button type="button" class="picker-opt" data-name="${escapeHtml(c.name)}">
          <span class="pick-ico" style="background:${c.color}">${iconSvg(
          c.icon || "tag"
        )}</span><span>${escapeHtml(c.name)}</span>
        </button>`
    )
    .join("");
  menu.querySelectorAll(".picker-opt").forEach((b) =>
    b.addEventListener("click", () => {
      setCategory(b.dataset.name);
      menu.classList.add("hidden");
    })
  );
}
// kept name so existing call sites keep working
function populateDatalists() {
  buildCatMenu();
}

// Quick-pick row: the 10 most recently added (category, sub-category) picks
// of the current type (recentPicks, finance-helpers.js); long labels are
// squeezed to fit (squeezeFreqLabels, below). A main-type chip is
// the category icon on the category colour; a sub-type chip is the category's
// icon (or its own, if set) on the sub-category's own colour, labelled with the sub name.
// A sub-type chip's tile can also carry the main category's colour, like the
// record cards (settings.cardAccent, freqAccentParts below).
function buildFreqCats() {
  const field = $("#freqField");
  const wrap = $("#freqCats");
  const picks =
    typeof recentPicks === "function" // older cached helpers: no row
      ? recentPicks(records, modalType, settings[modalType] || [])
      : [];
  if (!picks.length) {
    field.classList.add("hidden");
    wrap.innerHTML = "";
    return;
  }
  field.classList.remove("hidden");
  wrap.innerHTML = picks
    .map((p) => {
      const color = p.sub
        ? subColor(modalType, p.category, p.sub)
        : catColor(modalType, p.category);
      // Main category colour on a sub-type chip's tile: a stripe down its left
      // edge, a ring around it or a badge on its corner. Off, and every
      // main-type chip: no class, style or element is added (the v97 markup).
      const acc = freqAccentParts(p);
      const accCls = acc.stripe
        ? " acc-stripe"
        : acc.ring
          ? " acc-ring"
          : acc.badge
            ? " acc-badge"
            : "";
      const accVar = accCls
        ? `;--acc-m:${escapeHtml(catColor(modalType, p.category))}`
        : "";
      // `hidden` until styles.css shows it (.freq-badge's display:flex), so an
      // older cached styles.css draws no badge rather than a second icon.
      const badge = acc.badge
        ? `<span class="freq-badge" hidden>${iconSvg(
            catIcon(modalType, p.category), "freq-badge-svg")}</span>`
        : "";
      return `<button type="button" class="freq-chip" data-cat="${escapeHtml(
        p.category
      )}" data-sub="${escapeHtml(p.sub)}"${
        p.sub
          ? ` aria-label="${escapeHtml(p.category + ", " + p.sub)}"`
          : ""
      }><span class="freq-ic${accCls}" style="background:${color}${accVar}">${iconSvg(
        p.sub
          ? subIcon(modalType, p.category, p.sub)
          : catIcon(modalType, p.category)
      )}${badge}</span><span class="freq-lbl">${escapeHtml(p.sub || p.category)}</span></button>`;
    })
    .join("");
  wrap.querySelectorAll(".freq-chip").forEach((b) =>
    b.addEventListener("click", () => {
      setCategory(b.dataset.cat); // also clears the sub
      if (b.dataset.sub) setSub(b.dataset.sub);
    })
  );
  squeezeFreqLabels(wrap);
  wrap.scrollLeft = 0; // newest picks in view
}

// Which main-colour decorations a "Recently added" chip gets: the cards' rule
// (cardAccentParts) for a sub-type chip, of which chips use stripe, badge and
// ring (not namePill / subTint). A main-type chip is already on the main
// colour, so it gets none; so does every chip when an older cached
// finance-helpers.js has no cardAccentParts (the chips as Off).
function freqAccentParts(p) {
  if (!p.sub || typeof cardAccentParts !== "function") return NO_CARD_ACCENT;
  return cardAccentParts(settings.cardAccent, true);
}

// Narrowest a "Recently added" label may be squeezed (84% of its natural width).
const FREQ_LBL_MIN_SCALE = 0.84;
// Added to the widest word before it is compared with the label width, so
// sub-pixel rounding can never orphan a last letter on the second line.
const FREQ_LBL_SLACK_PX = 0.5;

// A label whose widest single word is wider than the label (its CSS max-width,
// 62px) is squeezed horizontally just enough for that word to fit on one
// line, never below FREQ_LBL_MIN_SCALE (labelSqueeze, finance-helpers.js); the
// text height is unchanged. The label is widened by 1/scale, given equal
// negative side margins so the chip stays as wide as before, and scaled with
// scaleX about its centre. Each word is measured in the DOM, by one reused
// off-screen span on <body> (so it works while the modal is display:none)
// carrying the label's computed font, i.e. by the same text engine that lays
// the label out; the span is always removed again.
function squeezeFreqLabels(wrap) {
  // older cached helpers (no labelSqueeze / labelWords): no squeeze
  if (typeof labelSqueeze !== "function" || typeof labelWords !== "function") return;
  const ruler = document.createElement("span");
  ruler.style.cssText =
    "position:absolute;visibility:hidden;white-space:nowrap;left:-9999px;top:0;pointer-events:none";
  document.body.appendChild(ruler);
  try {
    wrap.querySelectorAll(".freq-lbl").forEach((lbl) => {
      const cs = getComputedStyle(lbl);
      const maxPx = parseFloat(cs.maxWidth);
      ruler.style.fontFamily = cs.fontFamily;
      ruler.style.fontSize = cs.fontSize;
      ruler.style.fontWeight = cs.fontWeight;
      ruler.style.fontStyle = cs.fontStyle;
      ruler.style.letterSpacing = cs.letterSpacing;
      let widest = 0;
      labelWords(lbl.textContent).forEach((word) => {
        ruler.textContent = word;
        widest = Math.max(widest, ruler.getBoundingClientRect().width);
      });
      if (widest > 0) widest += FREQ_LBL_SLACK_PX;
      const k = labelSqueeze(widest, maxPx, FREQ_LBL_MIN_SCALE);
      if (k >= 1) return;
      lbl.style.maxWidth = "none";
      lbl.style.width = (maxPx / k).toFixed(2) + "px";
      lbl.style.margin = "0 " + (-(maxPx / k - maxPx) / 2).toFixed(2) + "px";
      lbl.style.transform = "scaleX(" + k + ")";
      lbl.dataset.squeeze = String(k);
    });
  } finally {
    ruler.remove();
  }
}

function setCategory(name) {
  $("#fCategory").value = name || "";
  const c = name ? findCat(modalType, name) : null;
  const val = $("#catPickVal");
  if (c) {
    val.classList.remove("placeholder");
    val.innerHTML =
      `<span class="pick-ico" style="background:${c.color}">${iconSvg(
        c.icon || "tag"
      )}</span><span>${escapeHtml(c.name)}</span>`;
  } else {
    val.classList.add("placeholder");
    val.textContent = "Select a category";
  }
  setSub("");
  buildSubMenu(name);
}

function buildSubMenu(catName) {
  const c = catName ? findCat(modalType, catName) : null;
  const subs = c ? c.subs : [];
  const field = $("#subField");
  const menu = $("#subPickMenu");
  if (!subs.length) {
    field.classList.add("hidden");
    menu.innerHTML = "";
    return;
  }
  field.classList.remove("hidden");
  menu.innerHTML =
    `<button type="button" class="picker-opt" data-name="">
       <span class="pick-dot" style="background:#3a4152"></span><span>None</span>
     </button>` +
    subs
      .map(
        (s) =>
          `<button type="button" class="picker-opt" data-name="${escapeHtml(
            s.name
          )}">${subTileHTML(c, s)}<span>${escapeHtml(s.name)}</span></button>`
      )
      .join("");
  menu.querySelectorAll(".picker-opt").forEach((b) =>
    b.addEventListener("click", () => {
      setSub(b.dataset.name);
      menu.classList.add("hidden");
    })
  );
}
// kept name so existing call sites keep working
function updateSubList(_type, cat) {
  buildSubMenu(cat);
}

function setSub(name) {
  $("#fSub").value = name || "";
  const c = name ? findCat(modalType, $("#fCategory").value) : null;
  const s = c && c.subs.find((x) => x.name === name);
  const val = $("#subPickVal");
  if (s) {
    val.innerHTML = `${subTileHTML(c, s)}<span>${escapeHtml(s.name)}</span>`;
  } else {
    val.textContent = "None";
  }
}

$("#catPickBtn").addEventListener("click", (e) => {
  e.stopPropagation();
  $("#subPickMenu").classList.add("hidden");
  $("#catPickMenu").classList.toggle("hidden");
});
$("#subPickBtn").addEventListener("click", (e) => {
  e.stopPropagation();
  $("#catPickMenu").classList.add("hidden");
  $("#subPickMenu").classList.toggle("hidden");
});

$$(".type-toggle button").forEach((b) =>
  b.addEventListener("click", () => {
    modalType = b.dataset.type;
    $$(".type-toggle button").forEach((x) =>
      x.classList.toggle("active", x === b)
    );
    buildCatMenu();
    buildFreqCats();
    setCategory("");
    syncSplitSection();
    syncPaidBySection();
  })
);

// Tags feature removed in v45.

/* ---- Currency helpers ---- */
function currencyList() {
  const l = settings.currencies;
  return l && l.length ? l : [settings.defaultCurrency || "THB"];
}
function fillCurrencySelects() {
  const opts = currencyList()
    .map((c) => `<option value="${c}">${c}</option>`)
    .join("");
  if ($("#fCurrency")) $("#fCurrency").innerHTML = opts;
  if ($("#dbtCurrency")) $("#dbtCurrency").innerHTML = opts;
  if ($("#ruleCurrency")) $("#ruleCurrency").innerHTML = opts;
  if ($("#setDefCurrency")) {
    $("#setDefCurrency").innerHTML = opts;
    $("#setDefCurrency").value = settings.defaultCurrency || "THB";
  }
}
// Make sure `code` is one of the select's options. An item keeps its own
// currency even after it's removed from Settings; without this the select
// would read "" and the save would silently change the item's currency.
function withCurrencyOption(sel, code) {
  if (!sel) return;
  const codes = currencyChoices([...sel.options].map((o) => o.value), code);
  if (codes.length !== sel.options.length)
    sel.innerHTML = codes.map((c) => `<option value="${c}">${c}</option>`).join("");
}
// Every ISO currency now auto-converts (Frankfurter or the currency-api
// fallback), so the manual-rate field never needs to pre-open. The field and
// the manualRate plumbing stay for legacy records and as an escape hatch.
function updateManualRateField() {
  $("#manualRateField").classList.add("hidden");
}
$("#fCurrency").addEventListener("change", updateManualRateField);

/* one payload from all settings edits, so saving any section keeps the rest.
   Only the two currency Saves (#saveDefCurrency, #saveCurrencies) pass
   withDefCurrency = true to send the default-currency select's value; every
   other save keeps the saved default, so an unsaved pick in that select can
   never change the default behind the user's back. */
function buildSettingsPayload(withDefCurrency) {
  const p = JSON.parse(JSON.stringify(settingsDraft || settings));
  // Category lists are no longer drafted in Settings (they're saved by
  // persistCategories and by the Add Record new-category flow, which writes
  // `settings` directly), so always send the saved lists — a stale draft
  // would drop a category added since Settings opened.
  ["expense", "investment"].forEach((t) => {
    if (Array.isArray(settings[t])) p[t] = JSON.parse(JSON.stringify(settings[t]));
  });
  p.currencies = (
    curDraft && curDraft.length ? curDraft : settings.currencies || []
  ).slice();
  p.defaultCurrency =
    (withDefCurrency && $("#setDefCurrency") && $("#setDefCurrency").value) ||
    settings.defaultCurrency ||
    "THB";
  p.theme = settings.theme || "default";
  p.debtShareLanguage =
    ($("#setDebtShareLanguage") && $("#setDebtShareLanguage").value) ||
    settings.debtShareLanguage ||
    "en";
  const mk = $("#setFxMarkup") ? parseFloat($("#setFxMarkup").value) : NaN;
  p.fxMarkupPct = Number.isFinite(mk) && mk >= 0
    ? Math.min(mk, 10)
    : (settings.fxMarkupPct || 0);
  p.headerIconFinance =
    settings.headerIconFinance === undefined ? null : settings.headerIconFinance;
  p.headerIconDebt =
    settings.headerIconDebt === undefined ? null : settings.headerIconDebt;
  p.headerIconFinanceChoice =
    settings.headerIconFinanceChoice === undefined
      ? iconChoiceFromPicture(settings.headerIconFinance)
      : settings.headerIconFinanceChoice;
  p.headerIconDebtChoice =
    settings.headerIconDebtChoice === undefined
      ? iconChoiceFromPicture(settings.headerIconDebt)
      : settings.headerIconDebtChoice;
  p.homeIcon = settings.homeIcon === undefined ? "wallet" : settings.homeIcon;
  p.homeIconCustom =
    settings.homeIconCustom === undefined ? null : settings.homeIconCustom;
  // Saved value, never the draft (the picker saves at once, so the draft
  // taken when Settings opened can be behind).
  p.cardAccent = settings.cardAccent;
  return p;
}
function syncDraftsFromSettings() {
  settingsDraft = JSON.parse(JSON.stringify(settings));
  curDraft = (settings.currencies || []).slice();
  // The default-currency select is a draft too: after any save it shows the
  // saved default (a non-currency save never sends an unsaved pick).
  const sel = $("#setDefCurrency");
  if (sel) {
    withCurrencyOption(sel, settings.defaultCurrency || "THB");
    sel.value = settings.defaultCurrency || "THB";
  }
}

/* ---- Generic touch-friendly drag reorder ----
   Reorders `arr` (array of items) to match the on-screen order of rows
   carrying data-idx, then calls render() to repaint with fresh indices.
   Keyboard (v102): ArrowUp / ArrowDown on a focused handle move its row one
   place (reorderStep) through the same `arr` update and render() — so the
   category list saves it with saveCatOrder like a drop — then, once render()
   (or the promise it returns) is done, focus goes to the moved item's handle
   (found by its aria-label "Reorder <name>"; on a failed save the list is
   back in the saved order and it is found there). Further arrow presses on
   the list wait until that render is done. */
const _reorderBusy = new WeakSet(); // containers whose keyboard move is still rendering
function focusMovedHandle(container, rowSel, handleSel, to, label) {
  const hs = [...container.querySelectorAll(handleSel)].filter((x) => {
    const r = x.closest(rowSel);
    return r && r.parentElement === container;
  });
  let t = hs[to];
  if (!t || t.getAttribute("aria-label") !== label)
    t = hs.find((x) => x.getAttribute("aria-label") === label) || hs[to];
  if (t) t.focus();
}
function makeDraggable(container, rowSel, handleSel, arr, render) {
  const rows = () =>
    [...container.children].filter((c) => c.matches && c.matches(rowSel));
  container.querySelectorAll(handleSel).forEach((h) => {
    const row = h.closest(rowSel);
    if (!row || row.parentElement !== container) return;
    h.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (typeof reorderStep !== "function") return; // older cached finance-helpers.js
      e.preventDefault(); // no page scroll
      if (_reorderBusy.has(container)) return;
      const list = rows();
      const from = list.indexOf(row);
      const to = reorderStep(from, list.length, e.key);
      if (to === from) return;
      const label = h.getAttribute("aria-label");
      const order = moveItem(list.map((r) => arr[+r.dataset.idx]), from, to);
      arr.length = 0;
      arr.push(...order);
      _reorderBusy.add(container);
      const done = () => {
        _reorderBusy.delete(container);
        focusMovedHandle(container, rowSel, handleSel, to, label);
      };
      let r;
      try {
        r = render();
      } catch (err) {
        _reorderBusy.delete(container);
        throw err;
      }
      Promise.resolve(r).then(done, done);
    });
    h.style.touchAction = "none";
    h.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      row.classList.add("dragging");
      try { h.setPointerCapture(e.pointerId); } catch {}
      const move = (ev) => {
        const y = ev.clientY;
        const others = rows().filter((r) => r !== row);
        let placed = false;
        for (const r of others) {
          const b = r.getBoundingClientRect();
          if (y < b.top + b.height / 2) {
            container.insertBefore(row, r);
            placed = true;
            break;
          }
        }
        if (!placed) {
          // keep within the rows group (never below trailing buttons
          // like "+ Add sub-category")
          if (others.length) others[others.length - 1].after(row);
          else container.appendChild(row);
        }
      };
      const up = () => {
        document.removeEventListener("pointermove", move);
        document.removeEventListener("pointerup", up);
        row.classList.remove("dragging");
        const order = rows().map((r) => arr[+r.dataset.idx]);
        arr.length = 0;
        arr.push(...order);
        render();
      };
      document.addEventListener("pointermove", move);
      document.addEventListener("pointerup", up);
    });
  });
}

/* ---- Currencies manager (Settings) ---- */
let curDraft = [];
function renderCurManager() {
  const box = $("#curManager");
  if (!box) return;
  box.innerHTML = "";
  curDraft.forEach((code, i) => {
    const isDef = code === settings.defaultCurrency;
    const row = document.createElement("div");
    row.className = "cur-row";
    row.dataset.idx = i;
    row.innerHTML =
      `<button type="button" class="drag-handle cur-drag" aria-label="Reorder ${escapeHtml(code)}">⠿</button>` +
      `<span class="cur-code">${escapeHtml(code)}</span>` +
      `<span class="cur-tag ok">auto-convert</span>` +
      `<button type="button" class="cat-del cur-del" aria-label="Remove ${escapeHtml(code)}"${
        isDef ? " disabled title='Default currency'" : ""
      }>✕</button>`;
    if (!isDef)
      row.querySelector(".cur-del").addEventListener("click", () => {
        curDraft.splice(i, 1);
        renderCurManager();
      });
    box.appendChild(row);
  });
  makeDraggable(box, ".cur-row", ".cur-drag", curDraft, renderCurManager);
}
$("#addCurBtn").addEventListener("click", () => {
  $("#curMsg").textContent = "";
  const code = $("#newCurCode").value.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code) || !isRealCurrency(code)) {
    $("#curMsg").style.color = "";
    $("#curMsg").textContent = "“" + code + "” is not a valid currency code.";
    return;
  }
  if (curDraft.includes(code)) {
    $("#curMsg").style.color = "";
    $("#curMsg").textContent = code + " is already in your list.";
    return;
  }
  curDraft.push(code);
  $("#newCurCode").value = "";
  renderCurManager();
  $("#curMsg").style.color = "var(--in)";
  $("#curMsg").textContent = code + " added (auto-converts).";
});
$("#saveCurrencies").addEventListener("click", async () => {
  $("#curMsg").textContent = "";
  loadStore();
  const prevDef = defCur(); // this Save also carries the default-currency select
  try {
    settings = await api("/settings", "PUT", buildSettingsPayload(true));
    syncDraftsFromSettings();
    fillCurrencySelects();
    renderCurManager();
    renderCatList();
    refresh();
    $("#curMsg").style.color = "var(--in)";
    $("#curMsg").textContent = "Currencies saved.";
    afterCurrencySave(prevDef);
  } catch (err) {
    if (showSaveError(err)) return; // storage full: the top banner, no "saved"
    $("#curMsg").style.color = "";
    $("#curMsg").textContent = err.message;
  }
});

// `prefill` (optional) opens the modal in Add mode with its fields copied —
// used by Duplicate; it never carries a date, id, or ruleId, so the copy
// starts today, unsaved, and unlinked.
function openModal(record, prefill) {
  const src = record || prefill;
  _recordSession++;
  editingId = record ? record.id : null;
  modalType = src ? src.type : activeType;
  pendingNew = null;
  _colourDetourAt = 0;
  $("#newColorPanel").classList.add("hidden");
  $("#saveBtnLabel").textContent = "Save";
  $("#modalTitle").textContent = record ? "Edit Record" : "Add New Record";
  // During a banner Edit & Confirm the draft is record-shaped but was never
  // saved (its id was stripped in editPending) — there is nothing to delete
  // or duplicate, so both buttons stay hidden even though record is truthy.
  $("#deleteBtn").classList.toggle("hidden", !record || !!window.__pendingOnSaved);
  $("#duplicateBtn").classList.toggle("hidden", !record || !!window.__pendingOnSaved);
  $("#modalError").textContent = "";
  $$(".type-toggle button").forEach((x) =>
    x.classList.toggle("active", x.dataset.type === modalType)
  );
  $("#fDate").value = record ? record.date : ymd(new Date());
  $("#fAmount").value = src ? src.amount : "";
  fillCurrencySelects();
  withCurrencyOption($("#fCurrency"), src && src.currency);
  $("#fCurrency").value = src
    ? src.currency
    : settings.defaultCurrency || "THB";
  $("#fManualRate").value = record && record.manualRate ? record.rate : "";
  updateManualRateField();
  $("#fNotes").value = src ? src.notes : "";
  $("#catPickMenu").classList.add("hidden");
  $("#subPickMenu").classList.add("hidden");
  buildCatMenu();
  buildFreqCats();
  setCategory(src ? src.category : "");
  if (src && src.subcategory) setSub(src.subcategory);
  $("#modal").classList.remove("hidden");
  $("#freqCats").scrollLeft = 0; // buildFreqCats ran while the modal was hidden
  syncModalLock();
  setRecRecurringSection(record);
  splitPeople = [];
  splitMine = null;
  splitLastEdited = null;
  splitPayerId = null;
  const splitToggleEl = document.getElementById("splitToggle");
  if (splitToggleEl) splitToggleEl.checked = false;
  const splitFormEl = document.getElementById("splitNewPersonForm");
  if (splitFormEl) splitFormEl.classList.add("hidden");
  paidByPersonId = null;
  const paidByToggleEl = document.getElementById("paidByToggle");
  if (paidByToggleEl) paidByToggleEl.checked = false;
  const paidByFormEl = document.getElementById("paidByNewPersonForm");
  if (paidByFormEl) paidByFormEl.classList.add("hidden");
  syncSplitSection();
  syncPaidBySection();
}
function closeModal() {
  $("#modal").classList.add("hidden");
  _recordSession++;
  editingId = null;
  pendingNew = null;
  _colourDetourAt = 0;
  // An abandoned banner-edit must not leave the callback armed — otherwise
  // the NEXT unrelated save would wrongly advance the rule and stamp its
  // ruleId. Harmless here when the submit path already consumed it.
  window.__pendingOnSaved = null;
  syncModalLock();
}
// Lock page scroll while any modal sheet is open (stops iOS scroll-chaining
// from moving the page behind the modal).
function syncModalLock() {
  const open =
    !$("#modal").classList.contains("hidden") ||
    !$("#bulkModal").classList.contains("hidden");
  document.body.classList.toggle("modal-open", open);
}

/* ---- Sheet accessibility (v102) ----
   One place for every sheet (`.modal-overlay > .modal[role=dialog]`): a
   MutationObserver watches each overlay's `hidden` class, so all the open /
   close functions (openModal, openRuleEditor, askFloodgate, closeOverlay …)
   are covered without changes, whatever path un-hides or hides a sheet.
   - Open: focus moves to the sheet's `.modal` itself (tabindex="-1"), never
     to an input, so the iPhone keyboard doesn't pop up. The opener
     (sheetOpenerNow: the focused control, else the control tapped / clicked
     within the last second) is remembered per overlay.
   - Close: focus goes back to the opener if it is still on screen (and, with
     a sheet still open, inside that sheet); an opener inside a sheet that
     has closed too passes on to that sheet's own opener; otherwise to the
     topmost open sheet's card, or nowhere. After a tap (not the keyboard)
     focus never goes back into a text field (keyboard pop-up) and the
     restored control gets `.a11y-quiet` (no focus ring).
   - Tab / Shift+Tab cycle through the topmost open sheet's enabled, visible
     controls only (focusTrapStep); focus that lands outside it is pulled
     back (except into the #appToast banner, which is never a trap).
   - Escape clicks the topmost sheet's `[data-sheet-close]` control (its ✕),
     so it runs exactly that control's handler with its guards; a disabled one
     (busy) ignores it. The drive check (#driveCheckModal, a forced choice
     whose Cancel disconnects Drive) has none, so Escape does nothing there.
   Stacked sheets (colour sheet over the record editor, floodgate over the
   rule editor …): "topmost" = topSheetIndex — highest z-index, then the
   later in the page. The pure parts live in finance-helpers.js. */
const SHEET_FOCUSABLE =
  'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';
const _sheetOpen = new Set(); // overlays this section has seen open
const _sheetOpener = new WeakMap(); // overlay → the element that opened it (kept after close)
let _a11yPress = null; // { el, t }: the last tapped / clicked element
let _a11yKeyNav = false; // true after Tab / Escape / an arrow key, false after a pointer press
let _a11yTabShift = false; // direction of the last Tab, for focus that escapes the trap
function sheetTop() {
  const all = [...document.querySelectorAll(".modal-overlay")];
  const list = all.map((o) => ({
    open: !o.classList.contains("hidden"),
    z: parseInt(getComputedStyle(o).zIndex, 10) || 0,
  }));
  const i = typeof topSheetIndex === "function"
    ? topSheetIndex(list)
    : list.map((s) => s.open).lastIndexOf(true);
  return i < 0 ? null : all[i];
}
function sheetCard(overlay) {
  return overlay ? overlay.querySelector(".modal") || overlay : null;
}
function sheetVisible(el) {
  return !!(el && el.isConnected && el.getClientRects().length &&
    getComputedStyle(el).visibility !== "hidden" && !el.closest("[inert]"));
}
// The sheet's Tab stops, in page order: enabled, visible, not tabindex=-1.
function sheetFocusables(overlay) {
  return [...sheetCard(overlay).querySelectorAll(SHEET_FOCUSABLE)].filter(
    (el) => !el.disabled && el.tabIndex >= 0 && sheetVisible(el)
  );
}
function a11yTextEntry(el) {
  return typeof isTextEntry === "function" &&
    isTextEntry(el.tagName, el.getAttribute("type"), el.isContentEditable);
}
// Focus without scrolling the page; after a tap, without a ring.
function a11yFocus(el) {
  if (!_a11yKeyNav && el.tabIndex >= 0) {
    el.classList.add("a11y-quiet");
    el.addEventListener("blur", () => el.classList.remove("a11y-quiet"), { once: true });
  }
  el.focus({ preventScroll: true });
}
// The focused control when there is one (keyboard, or a browser that focuses
// a clicked button); otherwise — nothing focused, a sheet card, or a text
// field still holding focus under a tapped button (iPhone Safari doesn't
// focus tapped buttons) — the control pressed within the last second.
function sheetOpenerNow() {
  const a = document.activeElement;
  const real = a && a !== document.body && !a.matches(".modal") && !a11yTextEntry(a);
  if (real) return a;
  const p = _a11yPress;
  if (p && Date.now() - p.t < 1000) {
    const c = p.el.closest(SHEET_FOCUSABLE);
    if (c && sheetVisible(c)) return c;
  }
  return a && a !== document.body ? a : null;
}
// Where focus goes when `closed` has closed and `top` (or null) is showing.
function sheetReturnTarget(closed, top) {
  let t = _sheetOpener.get(closed);
  const seen = new Set();
  while (t && !seen.has(t)) {
    seen.add(t);
    if (sheetVisible(t) && (!top || top.contains(t))) {
      if (!_a11yKeyNav && a11yTextEntry(t)) break; // no keyboard pop-up after a tap
      return t;
    }
    // Its sheet closed too (e.g. the split confirm and the debt editor):
    // follow that sheet's own opener.
    const holder = t.closest(".modal-overlay");
    t = holder && holder !== closed && holder.classList.contains("hidden")
      ? _sheetOpener.get(holder) : null;
  }
  return top ? sheetCard(top) : null;
}
function syncSheetFocus() {
  let opened = false;
  let closed = null;
  document.querySelectorAll(".modal-overlay").forEach((o) => {
    const isOpen = !o.classList.contains("hidden");
    if (isOpen && !_sheetOpen.has(o)) {
      _sheetOpen.add(o);
      _sheetOpener.set(o, sheetOpenerNow());
      opened = true;
    } else if (!isOpen && _sheetOpen.has(o)) {
      _sheetOpen.delete(o);
      closed = o;
    }
  });
  const top = sheetTop();
  if (closed && !opened) {
    const t = sheetReturnTarget(closed, top);
    if (t) a11yFocus(t);
  }
  // A new sheet, or the open one lost focus (re-opened in place — Duplicate
  // hides the focused button …): focus its card.
  const a = document.activeElement;
  if (top && !(a && top.contains(a) && sheetVisible(a))) {
    const card = sheetCard(top);
    if (!card.hasAttribute("tabindex")) card.tabIndex = -1; // older cached index.html
    card.focus({ preventScroll: true });
  }
}
if (typeof MutationObserver === "function") {
  const sheetObserver = new MutationObserver(syncSheetFocus);
  document.querySelectorAll(".modal-overlay").forEach((o) => {
    if (!o.classList.contains("hidden")) _sheetOpen.add(o);
    sheetObserver.observe(o, { attributes: true, attributeFilter: ["class"] });
  });
}
document.addEventListener("pointerdown", (e) => {
  _a11yKeyNav = false;
  _a11yPress = { el: e.target, t: Date.now() };
}, true);
document.addEventListener("click", (e) => {
  // A keyboard Enter / Space also arrives as a click on its control.
  if (e.target && e.target.nodeType === 1) _a11yPress = { el: e.target, t: Date.now() };
}, true);
document.addEventListener("keydown", (e) => {
  if (e.key === "Tab" || e.key === "Escape" || e.key.startsWith("Arrow")) {
    _a11yKeyNav = true;
    const q = document.activeElement;
    if (q && q.classList) q.classList.remove("a11y-quiet");
  }
  const top = sheetTop();
  if (!top) return;
  if (e.key === "Escape") {
    if (e.isComposing || e.defaultPrevented) return;
    e.preventDefault();
    const b = top.querySelector("[data-sheet-close]");
    if (b && !b.disabled) b.click();
    _a11yPress = null; // that click was ours, not a press that opens the next sheet
  } else if (e.key === "Tab" && !e.altKey && !e.ctrlKey && !e.metaKey) {
    if (typeof focusTrapStep !== "function") return;
    e.preventDefault();
    _a11yTabShift = e.shiftKey;
    const list = sheetFocusables(top);
    const i = focusTrapStep(list.length, list.indexOf(document.activeElement), e.shiftKey);
    (i < 0 ? sheetCard(top) : list[i]).focus();
  }
});
document.addEventListener("focusin", (e) => {
  const top = sheetTop();
  const t = e.target;
  if (!top || !t || t === document.body || top.contains(t)) return;
  if (t.closest && t.closest("#appToast")) return; // a banner, not a trap
  // Keyboard: the first (last, after Shift+Tab) control; otherwise the card,
  // so it never lands in a text field by itself.
  const list = _a11yKeyNav ? sheetFocusables(top) : [];
  (list.length ? list[_a11yTabShift ? list.length - 1 : 0] : sheetCard(top))
    .focus({ preventScroll: true });
});

document.getElementById("fab").addEventListener("click", () => {
  if (currentMode === "debt") {
    if (currentView === "person-history" && _currentHistoryPersonId) {
      openDebtModal(null);
      setDebtPerson(_currentHistoryPersonId);
    } else {
      openDebtModal(null);
    }
  } else {
    openModal(null);
  }
});
// While a record save runs (runSave on #saveBtn) the editor can't be closed
// or left: the ✕ (and with it Escape, which skips a disabled
// [data-sheet-close]), Duplicate and Delete are disabled; a backdrop tap and
// the "Edit rule" link do nothing. syncRecordEditorBusy runs when the save
// starts and again when it settles (the record submit handler).
function recordSaveBusy() {
  return saveRunning($("#saveBtn"));
}
function syncRecordEditorBusy() {
  const busy = recordSaveBusy();
  for (const id of ["modalClose", "duplicateBtn", "deleteBtn"]) {
    const b = document.getElementById(id);
    if (b) b.disabled = busy;
  }
}
$("#modalClose").addEventListener("click", () => {
  if (!recordSaveBusy()) closeModal();
});
$("#modal").addEventListener("click", (e) => {
  if (e.target.id === "modal" && !recordSaveBusy()) closeModal();
});

function showColorPanel(items) {
  const box = $("#newColorList");
  box.innerHTML = "";
  items.forEach((it, i) => {
    const row = document.createElement("div");
    row.className = "nc-row";
    const color = FALLBACK[i % FALLBACK.length];
    // The swatch button holds the chosen colour in data-color (the save path
    // reads it); tapping it opens the colour sheet.
    row.innerHTML = `
      <button type="button" class="color-swatch nc-swatch" data-color="${color}"
        style="background:${color}" aria-label="Choose colour for ${escapeHtml(it.name)}"></button>
      <span class="nc-label">${escapeHtml(it.name)}</span>
      <span class="nc-tag">${it.kind === "cat" ? "Category" : "Sub of " + escapeHtml(it.category)}</span>`;
    const sw = row.querySelector(".nc-swatch");
    sw.addEventListener("click", () => {
      openColorSheet(sw.dataset.color, (next) => {
        sw.dataset.color = next;
        sw.style.background = next;
      });
    });
    box.appendChild(row);
  });
  $("#newColorPanel").classList.remove("hidden");
  $("#saveBtnLabel").textContent = "Confirm & Save";
}

/* ---------------- Split the bill (Add Record modal) ---------------- */
// Every share field (mine included) is either typed (number) or blank (null).
// State mirrors exactly what's visible — save reads state, never the DOM, so
// number-input badInput quirks ("250." reads as "") can't desync anything.
let splitPeople = []; // [{ personId, amount: number|null }] — null = blank
let splitMine = null; // my share; null = blank
let splitLastEdited = null; // "me" | personId — which side 2-person solve mirrors
// Who paid the split bill: null = you (the default), else a participant's
// personId. Resets to you on a fresh modal open, when the split is
// force-hidden (recurring / paid-by on) and when the payer is removed from the
// split; survives toggling the split off and on, like splitPeople.
let splitPayerId = null;
const SPLIT_PAID_TAG = '<span class="split-paid-tag">paid</span>'; // on the payer's share row
let paidByPersonId = null; // person who fronted the money (paid-by-someone-else)

function splitTotalAmount() {
  return parseFloat($("#fAmount").value) || 0;
}
function splitMyShare() {
  return splitMine == null ? 0 : Math.round(Number(splitMine) * 100) / 100;
}

// 2-person mode only: the side the user did NOT just edit mirrors
// total − edited side. DOM-direct (no re-render) so the focused input keeps
// its caret; blank edited side leaves the counterpart untouched.
function solve2p() {
  if (splitPeople.length !== 1 || !splitLastEdited) return;
  const total = splitTotalAmount();
  if (!(total > 0)) return;
  if (splitLastEdited === "me") {
    if (splitMine == null) return;
    splitPeople[0].amount = Math.round((total - splitMine) * 100) / 100;
    const el = document.querySelector('#splitRows .split-row[data-pid] .split-amt');
    if (el) el.value = splitPeople[0].amount.toFixed(2);
  } else {
    if (splitPeople[0].amount == null) return;
    splitMine = Math.round((total - splitPeople[0].amount) * 100) / 100;
    const el = document.getElementById("splitMyAmt");
    if (el) {
      el.value = splitMine.toFixed(2);
      el.classList.toggle("neg", splitMine < 0);
    }
  }
}

// Show/hide/enable the whole section based on: add-vs-edit, record type,
// recurring-toggle state (mutually exclusive), and whether a total is entered.
function syncSplitSection() {
  const section = document.getElementById("splitSection");
  const toggle = document.getElementById("splitToggle");
  const body = document.getElementById("splitBody");
  const hint = document.getElementById("splitHint");
  if (!section || !toggle || !body) return;
  const recOn = !!document.getElementById("recRecurringToggle")?.checked;
  const paidByOn = !!document.getElementById("paidByToggle")?.checked;
  const allowed = !editingId && modalType === "expense" && !recOn && !paidByOn;
  section.classList.toggle("hidden", !allowed);
  if (!allowed && toggle.checked) {
    toggle.checked = false;
    splitPeople = [];
    splitMine = null;
    splitLastEdited = null;
  }
  // Force-hidden (recurring or paid-by on, Edit, investment): the payer goes
  // back to you even when the split was already toggled off.
  if (!allowed) splitPayerId = null;
  // A total is required to START a split, but an already-on split must survive
  // a transiently-empty amount: a number input mid-edit ("1000.", backspaced
  // to retype) reports value "", and wiping here would silently discard every
  // share the user typed. An empty total at save time is caught visibly by the
  // "Enter a valid amount" check.
  const hasAmount = splitTotalAmount() > 0;
  toggle.disabled = !hasAmount && !toggle.checked;
  if (hint) hint.classList.toggle("hidden", hasAmount || toggle.checked);
  body.classList.toggle("hidden", !toggle.checked);
  // Mutual exclusion: hide the recurring section while split (or paidBy) is on.
  // Also hidden during a banner confirm-edit (window.__pendingOnSaved armed):
  // checking it would create a duplicate rule from the rule's own occurrence,
  // and State B's chip would just be noise here.
  const recSection = document.getElementById("recRecurringSection");
  if (recSection) recSection.classList.toggle("hidden", toggle.checked || paidByOn || !!window.__pendingOnSaved);
  if (toggle.checked) {
    renderSplitRows();
  } else {
    // Clear the rendered rows when off. Participants and their amounts stay in
    // state (re-checking the toggle restores them); only my own share resets.
    const rows = document.getElementById("splitRows");
    if (rows) rows.innerHTML = "";
    splitMine = null;
    splitLastEdited = null;
  }
}

// Show/hide/enable the paid-by section based on: add-vs-edit, record type,
// and mutual exclusion with split + recurring. No dependence on the amount
// field — deliberately unaffected by a transiently-empty #fAmount (v77 rule:
// never infer intent from a blank number input).
function syncPaidBySection() {
  const section = document.getElementById("paidBySection");
  const toggle = document.getElementById("paidByToggle");
  const body = document.getElementById("paidByBody");
  if (!section || !toggle || !body) return;
  const recOn = !!document.getElementById("recRecurringToggle")?.checked;
  const splitOn = !!document.getElementById("splitToggle")?.checked;
  const allowed = !editingId && modalType === "expense" && !recOn && !splitOn;
  section.classList.toggle("hidden", !allowed);
  if (!allowed && toggle.checked) {
    toggle.checked = false;
    paidByPersonId = null;
    const form = document.getElementById("paidByNewPersonForm");
    if (form) form.classList.add("hidden");
    const menu = document.getElementById("paidByPersonMenu");
    if (menu) menu.classList.add("hidden");
  }
  body.classList.toggle("hidden", !toggle.checked);
  // Refresh the selected-person button from state — but only while the
  // section is actually visible and on; matches split's cost profile
  // (renderSplitRows only pays loadStore when its toggle is checked), and
  // this now runs on every #fAmount keystroke so it must stay cheap while
  // hidden/off.
  if (allowed && toggle.checked) {
    loadStore();
    const peopleById = {};
    for (const p of (store.settings.people || [])) peopleById[p.id] = p;
    if (paidByPersonId && !peopleById[paidByPersonId]) paidByPersonId = null;
    const btn = document.getElementById("paidByPersonBtn");
    if (btn) {
      const p = paidByPersonId ? peopleById[paidByPersonId] : null;
      if (p) {
        btn.innerHTML =
          '<span class="pick-ico" style="background:' + p.color + '">' + personIconSvg(p.icon || "person") + '</span>' +
          '<span>' + escapeHtml(p.name) + '</span>';
      } else {
        btn.textContent = "Choose person";
      }
    }
  }
}

function renderSplitRows() {
  const box = document.getElementById("splitRows");
  if (!box) return;
  loadStore();
  const peopleById = {};
  for (const p of (store.settings.people || [])) peopleById[p.id] = p;
  // Drop participants whose person was deleted (e.g. from another tab) — an
  // invisible row would otherwise block save with an unexplainable error.
  splitPeople = splitPeople.filter((r) => peopleById[r.personId]);
  const myName = (store.profile && store.profile.displayName) || "Me";
  renderSplitPayer(peopleById, myName); // first: it may reset splitPayerId
  const mineNeg = splitMine != null && splitMine < 0;
  let html =
    '<div class="split-row split-row-me">' +
      '<span class="pick-ico" style="background:var(--accent)">' + personIconSvg("person") + '</span>' +
      '<span class="split-name">' + escapeHtml(myName) + ' <span class="split-you">(you)</span></span>' +
      '<input type="number" class="split-amt split-amt-me' + (mineNeg ? " neg" : "") + '" id="splitMyAmt" inputmode="decimal" step="0.01" placeholder="0.00" value="' + (splitMine == null ? "" : Number(splitMine).toFixed(2)) + '" />' +
    '</div>';
  for (const row of splitPeople) {
    const p = peopleById[row.personId];
    html +=
      '<div class="split-row" data-pid="' + p.id + '">' +
        '<span class="pick-ico" style="background:' + p.color + '">' + personIconSvg(p.icon || "person") + '</span>' +
        '<span class="split-name split-name-p"><span class="split-name-txt">' + escapeHtml(p.name) + '</span>' +
          (row.personId === splitPayerId ? SPLIT_PAID_TAG : "") + '</span>' +
        '<input type="number" class="split-amt" inputmode="decimal" step="0.01" min="0" placeholder="0.00" value="' + (row.amount != null ? Number(row.amount).toFixed(2) : "") + '" />' +
        '<button type="button" class="split-remove" aria-label="Remove">✕</button>' +
      '</div>';
  }
  box.innerHTML = html;
  box.querySelectorAll(".split-row[data-pid]").forEach((rowEl) => {
    const pid = rowEl.dataset.pid;
    // Partial update on input (no re-render — keeps the input focused).
    rowEl.querySelector(".split-amt").addEventListener("input", (e) => {
      const rec = splitPeople.find((r) => r.personId === pid);
      if (!rec) return;
      const v = parseFloat(e.target.value);
      rec.amount = Number.isFinite(v) ? v : null;
      splitLastEdited = pid;
      solve2p();
    });
    rowEl.querySelector(".split-remove").addEventListener("click", () => {
      splitPeople = splitPeople.filter((r) => r.personId !== pid);
      if (splitLastEdited === pid) splitLastEdited = null;
      if (splitPayerId === pid) splitPayerId = null; // payer left the split → you paid
      renderSplitRows();
    });
  });
  const myInput = box.querySelector("#splitMyAmt");
  if (myInput) {
    myInput.addEventListener("input", () => {
      const v = parseFloat(myInput.value);
      splitMine = Number.isFinite(v) ? v : null;
      splitLastEdited = "me";
      myInput.classList.toggle("neg", splitMine != null && splitMine < 0);
      solve2p();
    });
  }
  // Auto button: only meaningful with 3+ participants (2-person solves live).
  const autoBtn = document.getElementById("splitAutoBtn");
  if (autoBtn) autoBtn.classList.toggle("hidden", splitPeople.length < 2);
}

// The "Paid by" chip row (#splitPayer): you first, then each participant in
// the split's order — shown only once at least one participant is added (a
// lone "you" chip would be noise); with none the payer is you. A tap updates
// state and the DOM directly (chips + the share rows' "paid" tag) — no
// re-render. Stale-file guards: an older cached index.html (no row) or
// debts.js (no planSplitDebts) keeps the payer as you, and the row stays
// hidden when the helper is missing (it is hidden in the markup by default).
function renderSplitPayer(peopleById, myName) {
  const row = document.getElementById("splitPayer");
  const chips = document.getElementById("splitPayerChips");
  const usable = !!(row && chips) && typeof planSplitDebts === "function";
  const show = usable && splitPeople.length > 0;
  if (row) row.classList.toggle("hidden", !show);
  if (!show || !splitPeople.some((r) => r.personId === splitPayerId)) splitPayerId = null;
  if (!show) {
    if (chips) chips.innerHTML = "";
    return;
  }
  const chip = (key, color, iconId, name) =>
    '<button type="button" role="radio" class="split-payer-chip" data-payer="' + escapeHtml(key) + '">' +
      '<span class="pick-ico" style="background:' + color + '">' + personIconSvg(iconId) + '</span>' +
      '<span class="split-payer-name">' + escapeHtml(name) + '</span>' +
    '</button>';
  chips.innerHTML =
    chip("", "var(--accent)", "person", myName) +
    splitPeople.map((r) => {
      const p = peopleById[r.personId];
      return chip(p.id, p.color, p.icon || "person", p.name);
    }).join("");
  chips.querySelectorAll(".split-payer-chip").forEach((b) => {
    b.addEventListener("click", () => {
      splitPayerId = b.dataset.payer || null;
      syncSplitPayerMarks();
    });
  });
  syncSplitPayerMarks();
}

// Mirror splitPayerId onto the chips (selected + aria-checked) and the share
// rows' "paid" tag (only on a participant's row — never on yours).
function syncSplitPayerMarks() {
  document.querySelectorAll("#splitPayerChips .split-payer-chip").forEach((b) => {
    const on = (b.dataset.payer || null) === splitPayerId;
    b.classList.toggle("selected", on);
    b.setAttribute("aria-checked", on ? "true" : "false");
  });
  document.querySelectorAll("#splitRows .split-row[data-pid]").forEach((rowEl) => {
    const name = rowEl.querySelector(".split-name");
    if (!name) return;
    const tag = name.querySelector(".split-paid-tag");
    const want = rowEl.dataset.pid === splitPayerId;
    if (want && !tag) name.insertAdjacentHTML("beforeend", SPLIT_PAID_TAG);
    else if (!want && tag) tag.remove();
  });
}

// Bring the bottom of the form (where the split section lives) into view.
function scrollSplitIntoView() {
  const form = document.getElementById("recordForm");
  if (form) form.scrollTo({ top: form.scrollHeight, behavior: "smooth" });
}

// "+ Add person" menu: DebtTrakr people not yet added, plus "+ New person".
function buildSplitPersonMenu() {
  const menu = document.getElementById("splitPersonMenu");
  if (!menu) return;
  loadStore();
  const taken = new Set(splitPeople.map((r) => r.personId));
  const avail = (store.settings.people || []).filter((p) => !taken.has(p.id));
  menu.innerHTML =
    avail.map((p) =>
      '<button type="button" class="picker-opt" data-pid="' + p.id + '">' +
        '<span class="pick-ico" style="background:' + p.color + '">' + personIconSvg(p.icon || "person") + '</span>' +
        '<span>' + escapeHtml(p.name) + '</span>' +
      '</button>'
    ).join("") +
    '<button type="button" class="picker-opt" data-new="1">+ New person</button>';
  menu.querySelectorAll(".picker-opt").forEach((b) => {
    b.addEventListener("click", () => {
      menu.classList.add("hidden");
      if (b.dataset.new) {
        document.getElementById("splitNewPersonForm").classList.remove("hidden");
        document.getElementById("splitNewPersonName").focus();
        // The inline form opens at the bottom of the form — scroll it clear of
        // the sticky Save bar (focus() alone leaves it underneath).
        scrollSplitIntoView();
        return;
      }
      splitPeople.push({ personId: b.dataset.pid, amount: null });
      renderSplitRows();
      scrollSplitIntoView();
    });
  });
}

(function wireSplitSection() {
  const toggle = document.getElementById("splitToggle");
  if (!toggle) return;
  toggle.addEventListener("change", () => {
    syncSplitSection();
    syncPaidBySection();
    // The section expands near the bottom of the form — bring it into view.
    if (toggle.checked) scrollSplitIntoView();
  });
  $("#fAmount").addEventListener("input", () => {
    solve2p(); // 2-person mode: re-mirror the counterpart to the new total
    syncSplitSection();
    syncPaidBySection();
  });
  // Mutual exclusion (other direction): recurring ON hides split.
  const recToggle = document.getElementById("recRecurringToggle");
  if (recToggle) recToggle.addEventListener("change", () => { syncSplitSection(); syncPaidBySection(); });

  // "+ Add person" menu open/close
  const addBtn = document.getElementById("splitAddPersonBtn");
  const menu = document.getElementById("splitPersonMenu");
  addBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    buildSplitPersonMenu();
    menu.classList.toggle("hidden");
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#splitPersonPicker")) menu.classList.add("hidden");
  });

  // Split evenly: total / (me + others), remainder cent to me (index 0).
  document.getElementById("splitEvenBtn").addEventListener("click", () => {
    const err = $("#modalError");
    const total = splitTotalAmount();
    if (!(total > 0)) {
      err.textContent = "Enter the total amount first";
      return;
    }
    if (splitPeople.length === 0) {
      err.textContent = "Add at least one person to split with";
      return;
    }
    err.textContent = "";
    const shares = evenShares(total, splitPeople.length + 1);
    splitMine = shares[0];
    splitPeople.forEach((r, i) => { r.amount = shares[i + 1]; });
    splitLastEdited = null;
    renderSplitRows();
  });

  // Auto: split the REMAINING amount evenly across the blank fields only.
  document.getElementById("splitAutoBtn").addEventListener("click", () => {
    const err = $("#modalError");
    const total = splitTotalAmount();
    if (!(total > 0)) {
      err.textContent = "Enter the total amount first";
      return;
    }
    if (splitPeople.length < 2) return; // unreachable — the button is hidden below 3 participants
    const blanks = [];
    if (splitMine == null) blanks.push("me");
    for (const r of splitPeople) if (r.amount == null) blanks.push(r.personId);
    if (!blanks.length) {
      err.textContent = "All shares are filled — clear one to use Auto.";
      return;
    }
    const filled = [];
    if (splitMine != null) filled.push(splitMine);
    for (const r of splitPeople) if (r.amount != null) filled.push(r.amount);
    if (filled.some((v) => v < 0)) {
      err.textContent = "A share is negative — fix it before using Auto.";
      return;
    }
    const shares = fillBlanks(total, filled, blanks.length);
    if (!shares.length) {
      err.textContent = "Nothing left to split — the filled shares already reach the total.";
      return;
    }
    if (shares.some((s) => !(s > 0))) {
      err.textContent = "Not enough left to give everyone a share.";
      return;
    }
    err.textContent = "";
    blanks.forEach((key, i) => {
      if (key === "me") splitMine = shares[i];
      else {
        const rec = splitPeople.find((r) => r.personId === key);
        if (rec) rec.amount = shares[i];
      }
    });
    splitLastEdited = null;
    renderSplitRows();
  });

  // Inline new-person mini-form (same pattern as the Add Debt modal).
  const form = document.getElementById("splitNewPersonForm");
  document.getElementById("splitNewPersonCancel").addEventListener("click", () => {
    form.classList.add("hidden");
  });
  // Enter in the name field saves the person — not the whole record form.
  document.getElementById("splitNewPersonName").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      document.getElementById("splitNewPersonSave").click();
    }
  });
  document.getElementById("splitNewPersonSave").addEventListener("click", () => {
    const name = document.getElementById("splitNewPersonName").value.trim();
    if (!name) return;
    const color = document.getElementById("splitNewPersonColor").value || "#7c5cff";
    loadStore();
    const newId = "p_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
    store.settings.people.push({ id: newId, name, color, icon: "person" });
    if (!commitOrShow()) return; // storage full: banner, form stays as typed
    document.getElementById("splitNewPersonName").value = "";
    form.classList.add("hidden");
    splitPeople.push({ personId: newId, amount: null });
    renderSplitRows();
    scrollSplitIntoView();
  });
})();

(function wirePaidBySection() {
  const toggle = document.getElementById("paidByToggle");
  if (!toggle) return;
  toggle.addEventListener("change", () => {
    syncSplitSection();
    syncPaidBySection();
    // The section sits near the bottom of the form — bring it into view.
    if (toggle.checked) scrollSplitIntoView();
  });

  // Person picker menu open/close (single-select, no taken-filter — one
  // payer at a time, unlike split's multi-participant picker).
  const btn = document.getElementById("paidByPersonBtn");
  const menu = document.getElementById("paidByPersonMenu");
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    buildPaidByPersonMenu();
    menu.classList.toggle("hidden");
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#paidByPersonPicker")) menu.classList.add("hidden");
  });

  // Inline new-person mini-form (same pattern as split's).
  const form = document.getElementById("paidByNewPersonForm");
  document.getElementById("paidByNewPersonCancel").addEventListener("click", () => {
    form.classList.add("hidden");
  });
  // Enter in the name field saves the person — not the whole record form.
  document.getElementById("paidByNewPersonName").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      document.getElementById("paidByNewPersonSave").click();
    }
  });
  document.getElementById("paidByNewPersonSave").addEventListener("click", () => {
    const name = document.getElementById("paidByNewPersonName").value.trim();
    if (!name) return;
    const color = document.getElementById("paidByNewPersonColor").value || "#7c5cff";
    loadStore();
    const newId = "p_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
    store.settings.people.push({ id: newId, name, color, icon: "person" });
    if (!commitOrShow()) return; // storage full: banner, form stays as typed
    document.getElementById("paidByNewPersonName").value = "";
    form.classList.add("hidden");
    paidByPersonId = newId;
    syncPaidBySection();
  });
})();

// "Choose person" menu: all DebtTrakr people (single-select), plus "+ New person".
function buildPaidByPersonMenu() {
  const menu = document.getElementById("paidByPersonMenu");
  if (!menu) return;
  loadStore();
  const people = store.settings.people || [];
  menu.innerHTML =
    people.map((p) =>
      '<button type="button" class="picker-opt" data-pid="' + p.id + '">' +
        '<span class="pick-ico" style="background:' + p.color + '">' + personIconSvg(p.icon || "person") + '</span>' +
        '<span>' + escapeHtml(p.name) + '</span>' +
      '</button>'
    ).join("") +
    '<button type="button" class="picker-opt" data-new="1">+ New person</button>';
  menu.querySelectorAll(".picker-opt").forEach((b) => {
    b.addEventListener("click", () => {
      menu.classList.add("hidden");
      if (b.dataset.new) {
        document.getElementById("paidByNewPersonForm").classList.remove("hidden");
        document.getElementById("paidByNewPersonName").focus();
        return;
      }
      paidByPersonId = b.dataset.pid;
      syncPaidBySection();
    });
  });
}

// Shared by "Paid by someone else" and a split bill paid by a participant:
// both record that I owe `personId` money, netted against their balance.
//
// Pre-flight. Foreign-currency netting needs a rate BEFORE anything saves:
// planSplit's halves are minted in the default
// currency, so converting late (or never) would store wrong money with no
// rateUnavailable flag left to repair it. No-netting saves stay allowed
// offline — a plain borrow keeps its original currency and the flag, same as
// the Add Debt modal. Returns the visible error message, or "" to go ahead.
async function paidByPreflightError(personId, payload) {
  loadStore();
  const pbDefaultCurrency = store.settings.defaultCurrency || "THB";
  if (payload.currency === pbDefaultCurrency) return "";
  const probe = { amount: payload.amount, currency: payload.currency, date: payload.date };
  let probeFailed = false;
  try { await attachConversion(probe); } catch (_e) { probeFailed = true; }
  // Converts, but to 0.00 in the default currency: nothing worth a debt.
  const tooSmall = probeFailed ? "" : moneyTooSmallError(probe, pbDefaultCurrency);
  if (tooSmall) return tooSmall;
  if (probeFailed || probe.convertedAmount == null || probe.rateUnavailable) {
    const sentinel = "__paidby_probe__";
    const debtsForCalc = (store.debts || []).concat([{
      id: sentinel, personId, date: payload.date,
      amount: 0, currency: payload.currency,
      createdAt: Date.now() + 1000000,
    }]);
    if (balanceBefore(debtsForCalc, sentinel, undefined, pbDefaultCurrency) > 0)
      return "No exchange rate right now — can't deduct from what they owe you. Use " +
        pbDefaultCurrency + " or try again online.";
  }
  return "";
}

// The save: `entered` = { personId, date, amount, currency, notes } (I owe
// personId `amount`). Converts first, then plans via planPaidBy against the
// balance as of the entered date and pushes the record(s) in ONE commitStore()
// — same atomicity convention as split-bill lends. Storage full throws
// StorageFullError (nothing written) to the record submit.
async function savePaidByDebts(entered) {
  try { await attachConversion(entered); } catch (_e) { entered.rateUnavailable = true; }
  loadStore();
  // paidByPreflightError blocked this before the record saved; this only
  // catches a rate that arrived between the two conversions — never store
  // a debt worth 0.00. The record has landed by now, so the record submit's
  // banner shows this message, saying so (spec 1.3's pattern).
  const tooSmall = moneyTooSmallError(entered, store.settings.defaultCurrency || "THB");
  if (tooSmall) throw new Error("Saved the record, but couldn't save the debts. " + tooSmall);
  // Sentinel construction mirrors the Add Debt ADD branch — a backdated
  // expense's balance is computed as of its own date, not "now".
  const sentinel = "__paidby_sentinel__";
  const debtsForCalc = (store.debts || []).concat([Object.assign({}, entered, {
    id: sentinel,
    createdAt: Date.now() + 1000000, // ensures sentinel sorts last
  })]);
  const balanceBeforeSigned = balanceBefore(debtsForCalc, sentinel, undefined, store.settings.defaultCurrency || "THB");
  const { records } = planPaidBy(
    entered, balanceBeforeSigned, store.settings.defaultCurrency || "THB");
  const base = Date.now();
  records.forEach((r, i) => {
    r.id = "debt_" + (base + i).toString(36) + "_" + Math.random().toString(36).slice(2, 6);
    r.createdAt = base + i;
    r.updatedAt = base + i;
    store.debts.push(r);
  });
  commitStore();
}

// The record submit (Save, Enter in a field, and "Confirm & Save" after the
// colour detour) runs through runSave: a second tap while a save runs is
// ignored and the button reads "Saving…". After the detour opens the colour
// panel, Save also ignores taps for 600 ms, so a quick double tap can't save
// with the default colours; the next tap on "Confirm & Save" continues.
const COLOUR_DETOUR_HOLD_MS = 600;
$("#recordForm").addEventListener("submit", (e) => {
  e.preventDefault();
  if (Date.now() - _colourDetourAt < COLOUR_DETOUR_HOLD_MS) return;
  const run = runSave($("#saveBtn"), submitRecordForm);
  // The banner ignores taps (drawn disabled) while this save runs: an Edit &
  // Confirm closed mid-save must not race a banner Confirm of the same row.
  // The editor itself can't be closed or left meanwhile (syncRecordEditorBusy).
  syncBannerBusy();
  syncRecordEditorBusy();
  run.finally(() => {
    syncBannerBusy();
    syncRecordEditorBusy();
  });
});
// Bill-approved banners for a record that saved when a later step didn't
// (spec 1.3): the editor closes (a second Save would add the record again),
// and the banner names the first step that failed.
const RECORD_STEP_FAILED = {
  debts: "Saved the record, but couldn't save the debts. Your phone's storage may be full.",
  rule: "Saved the record, but couldn't make it recurring. Your phone's storage may be full.",
  link: "Saved the record, but couldn't link it to its recurring rule. Your phone's storage may be full.",
};
async function submitRecordForm() {
  $("#modalError").textContent = "";
  // Edit & Confirm from the dashboard banner: taken now, before any await —
  // closing the editor mid-save disarms the global (closeModal), and a saved
  // record must still get its link. Disarmed below once the record lands.
  const onSaved = window.__pendingOnSaved;
  // The editor as it is now, before any await. From the first await on, the
  // editor this save started from could be gone (closed, or another record
  // opened); the lock (syncRecordEditorBusy) prevents that, this is the second
  // line of defence. Everything below reads only these copies, and after an
  // await it closes the editor or writes #modalError only while the same
  // editor session is still open (live()); otherwise a message goes to the top
  // banner (#appToast) and the newer editor is left alone.
  const session = _recordSession;
  const live = () => session === _recordSession && !$("#modal").classList.contains("hidden");
  const fail = (text) => {
    if (live()) $("#modalError").textContent = text;
    else showAppToast(text);
  };
  const editId = editingId;
  const recType = modalType;
  const newCats = pendingNew; // set by the colour detour's first pass
  const newColors = $$("#newColorList .nc-row .nc-swatch").map((b) => b.dataset.color);
  const splitChecked = !!document.getElementById("splitToggle")?.checked;
  const paidByChecked = !!document.getElementById("paidByToggle")?.checked;
  const paidById = paidByPersonId;
  const recurringOn = !!document.getElementById("recRecurringToggle")?.checked;
  const ruleForm = recurringOn ? readRecRuleForm() : null;
  const recWrap = document.getElementById("recRecurringDetails");
  const isRecreate = !!recWrap && recWrap.dataset.recreateForRuleless === "1";
  const payload = {
    category: $("#fCategory").value.trim(),
    subcategory: $("#fSub").value.trim(),
    date: $("#fDate").value,
    amount: parseFloat($("#fAmount").value),
    currency: $("#fCurrency").value,
    notes: $("#fNotes").value.trim(),
    type: recType,
  };
  if (!payload.category) return fail("Category is required");
  if (!payload.date) return fail("Date is required");
  // Money is cents-precision: rounded first, then checked (>= 0, at most
  // 999,999,999,999.99).
  const amountCheck = moneyCheckAmount(payload.amount);
  if (amountCheck.error === "too-large") return fail(AMOUNT_TOO_LARGE);
  if (amountCheck.error) return fail("Enter a valid amount");
  payload.amount = amountCheck.amount;
  if (!payload.currency) return fail("Choose a currency");

  // Recurring sub-form bounds — novalidate means JS must enforce what native did.
  if (recurringOn) {
    const cadenceBtn = document.querySelector("#recCadence button.seg-on");
    const cadenceKind = (cadenceBtn && cadenceBtn.dataset.v) || "daily";
    if (cadenceKind === "monthly" || cadenceKind === "yearly") {
      const el = document.getElementById(cadenceKind === "monthly" ? "recDayOfMonth" : "recYearDay");
      const d = Number(el.value);
      if (!Number.isInteger(d) || d < 1 || d > 31)
        return fail("Recurring day must be a whole number from 1 to 31");
    }
    const endBtn = document.querySelector("#recEnd button.seg-on");
    if (endBtn && endBtn.dataset.v === "count") {
      const n = Number(document.getElementById("recEndCount").value);
      if (!Number.isInteger(n) || n < 1)
        return fail("Occurrences must be a whole number of at least 1");
    }
  }

  // ----- Split the bill (Add flow only) -----
  const splitOn = !editId && recType === "expense" && splitChecked;
  let splitPlan = null;
  if (splitOn) {
    if (splitPeople.length === 0)
      return fail("Add at least one person to split with");
    // Validate the value that will actually be stored — a typed 0.004 rounds
    // to 0.00 and must not create a zero-amount debt.
    for (const r of splitPeople) {
      if (!(Math.round(Number(r.amount) * 100) > 0))
        return fail("Every person's share must round to at least 0.01");
    }
    const mine = splitMyShare(); // blank = 0 (paying nothing yourself is fine)
    if (mine < 0)
      return fail("Shares exceed the total amount");
    // Who paid: null = you. A participant payer only counts while they're in
    // the split, and only when debts.js has planSplitDebts (stale-cache guard).
    const payerId = typeof planSplitDebts === "function" &&
      splitPeople.some((r) => r.personId === splitPayerId) ? splitPayerId : null;
    loadStore();
    const peopleById = {};
    for (const p of (store.settings.people || [])) peopleById[p.id] = p;
    const myName = (store.profile && store.profile.displayName) || "Me";
    const parts = splitPeople.map((r) => ({
      personId: r.personId,
      name: (peopleById[r.personId] || {}).name || "?",
      amount: Math.round(Number(r.amount) * 100) / 100,
    }));
    // Cent-exact check on the values that will actually be stored (parts are
    // rounded above; a typed 83.333 must not pass validation yet store 83.33).
    const partCents = parts.reduce((s, p) => s + Math.round(p.amount * 100), 0);
    const diffCents = Math.round(payload.amount * 100) - Math.round(mine * 100) - partCents;
    if (diffCents !== 0)
      return fail("Shares must add up to the total (off by " + fmt(Math.abs(diffCents) / 100, payload.currency) + ")");
    // Someone else paid and you took no share: there is nothing of yours to
    // record (no expense, nothing owed) — unlike paying it all for others.
    // Checked after the sum, so a blank own share that leaves the shares short
    // gets the "off by" message instead.
    if (payerId && !(Math.round(mine * 100) > 0))
      return fail("Your share is 0 — nothing to record");
    const payerPart = payerId ? parts.find((p) => p.personId === payerId) : null;
    const breakdown =
      "Split bill — total " + fmt(payload.amount, payload.currency) + ": " +
      [myName + " " + fmt(mine, "")]
        .concat(parts.map((p) => p.name + " " + fmt(p.amount, "")))
        .join(" · ") +
      (payerPart ? " · paid by " + payerPart.name : "");
    // Which debts the split makes — the rule lives in debts.js. Without it
    // (older cached debts.js) payerId is null here: one lend per participant.
    splitPlan = typeof planSplitDebts === "function"
      ? planSplitDebts({ payerId, mine, parts })
      : { lends: parts.map((p) => ({ personId: p.personId, amount: p.amount })) };
    payload.amount = mine; // expense records the user's share only
    // Middle dot, not a newline — the note reads as one line everywhere it's
    // shown (records list, debt rows, share card).
    payload.notes = (payload.notes ? payload.notes + " · " : "") + breakdown;
    if (splitPlan.owe) {
      // Same foreign-currency pre-flight as "Paid by someone else".
      const preflightErr = await paidByPreflightError(splitPlan.owe.personId, payload);
      if (preflightErr) return fail(preflightErr);
    }
  }

  // ----- Paid by someone else (Add flow only) -----
  const paidByOn = !editId && recType === "expense" && paidByChecked;
  if (paidByOn) {
    if (!(payload.amount > 0))
      return fail("Enter an amount greater than 0 to record who paid");
    loadStore();
    if (!(store.settings.people || []).some((p) => p.id === paidById))
      return fail("Choose who paid for you");
    const preflightErr = await paidByPreflightError(paidById, payload);
    if (preflightErr) return fail(preflightErr);
  }

  // Split paid by me: one "lend" debt per participant (independent records —
  // no links). Every lend is converted BEFORE anything is saved — and before
  // the colour detour, like the paid-by pre-flight above — so a share that
  // converts to 0.00 in the default currency stops the save with nothing
  // written ("This amount is too small to convert to THB."). The detour's
  // "Confirm & Save" runs this again (rates are cached). A failed conversion
  // still saves the lend as rate-unavailable.
  let newLends = null;
  if (splitPlan && splitPlan.lends) {
    newLends = [];
    for (const part of splitPlan.lends) {
      const d = {
        type: "lend",
        personId: part.personId,
        date: payload.date,
        amount: part.amount,
        currency: payload.currency,
        // Same notes as the expense: user's notes first, then the breakdown.
        notes: payload.notes,
      };
      try { await attachConversion(d); } catch (_e) { d.rateUnavailable = true; }
      newLends.push(d);
    }
    loadStore();
    const lendDefault = store.settings.defaultCurrency || "THB";
    for (const d of newLends) {
      const tooSmall = moneyTooSmallError(d, lendDefault);
      if (tooSmall) return fail(tooSmall);
    }
  }

  // step 1: detect new category/sub and ask for colours
  if (!newCats) {
    const news = detectNew(payload.type, payload.category, payload.subcategory);
    if (news.length) {
      // The editor is gone: there is no panel to ask in, and nothing has been
      // saved — stop quietly, as if it had been closed before Save.
      if (!live()) return;
      pendingNew = news;
      showColorPanel(news);
      _colourDetourAt = Date.now(); // Save ignores taps for 600 ms from here
      return;
    }
  }
  // step 2: persist new settings (if any) then save the record. Nothing has
  // landed until the record does (a new category alone is harmless): on a
  // failure the editor stays open as typed with the message in #modalError
  // (in the top banner if this editor is gone), and Save works again.
  let savedRecord = null;
  try {
    if (newCats) {
      // A refused save must not leave the new category in memory (a second
      // Save would add its sub twice): back to the copy from before.
      const settingsBefore = JSON.parse(JSON.stringify(settings));
      applyNewToSettings(newCats, newColors);
      try {
        settings = await api("/settings", "PUT", settings);
      } catch (err) {
        settings = settingsBefore;
        throw err;
      }
      if (live()) pendingNew = null;
    }
    if (editId) savedRecord = await api("/records/" + editId, "PUT", payload);
    else savedRecord = await api("/records", "POST", payload);
  } catch (err) {
    if (!showSaveError(err, live() ? $("#modalError") : null)) fail(err.message);
    return;
  }
  if (window.__pendingOnSaved === onSaved) window.__pendingOnSaved = null;

  // step 3: the record landed. From here the editor always closes — left
  // open, a second Save would add the record again — and nothing is rolled
  // back. The remaining steps run in order (debts, rule, banner link) and
  // stop at the first failure; the top banner names that step.
  let failed = null; // { step, err } of the first step that threw
  const step = async (name, fn) => {
    if (failed) return; // an earlier step failed: skip the rest
    try { await fn(); } catch (err) { failed = { step: name, err }; }
  };
  await step("debts", async () => {
    // Split paid by a participant: I owe the payer my share, netted against
    // their balance exactly like "Paid by someone else"; nothing for the others.
    if (splitPlan && splitPlan.owe) {
      await savePaidByDebts({
        personId: splitPlan.owe.personId,
        date: payload.date,
        amount: splitPlan.owe.amount,
        currency: payload.currency,
        notes: payload.notes, // same note as the expense
      });
    }
    // Split paid by me: the lends converted above, all persisted in ONE
    // commitStore() so a partial split can't be left behind.
    if (newLends) {
      loadStore();
      const base = Date.now();
      newLends.forEach((d, i) => {
        d.id = "debt_" + (base + i).toString(36) + "_" + Math.random().toString(36).slice(2, 6);
        d.createdAt = base + i;
        d.updatedAt = base + i;
        store.debts.push(d);
      });
      commitStore();
    }
    // Paid by someone else: net a debt against the payer, silently, batched
    // in one commitStore() — same atomicity convention as split-bill debts.
    if (paidByOn) {
      const myName = (store.profile && store.profile.displayName) || "Me";
      const autoTag = "Paid for " + myName + " — " + payload.category + " " +
        fmt(payload.amount, payload.currency);
      const entered = {
        personId: paidById,
        date: payload.date,
        amount: payload.amount,
        currency: payload.currency,
        notes: payload.notes ? payload.notes + " · " + autoTag : autoTag,
      };
      await savePaidByDebts(entered);
    }
  });
  await step("rule", async () => {
    // "Make this recurring" — create a rule from the saved record.
    // Allowed when:
    //   (a) the record has no ruleId yet, OR
    //   (b) this save is an explicit recreate from a deleted-rule orphan
    //       (the State C button sets data-recreate-for-ruleless on the toggle wrap).
    //   (Toggle, recreate flag and sub-form: the snapshot taken at the top.)
    if (recurringOn && savedRecord && (!savedRecord.ruleId || isRecreate)) {
      await createRuleFromAddRecord(savedRecord, isRecreate, ruleForm);
    }
  });
  // Pending-confirmation callback (Edit & Confirm from the dashboard banner):
  // stamps the rule's id on the saved record and advances the rule. Skipped
  // (already disarmed) when an earlier step failed.
  if (onSaved && savedRecord) await step("link", () => onSaved(savedRecord));
  const flashKind = editId ? "edit" : "new";
  // Only this save's own editor: a newer one is left open.
  if (live()) closeModal();
  // The record landed, so it animates even when a later step failed.
  if (savedRecord) setFlash([savedRecord.id], flashKind, "records");
  await loadRecords();
  if (failed) {
    // Storage full: the approved text for that step. Any other error: its own
    // message (what the editor line used to show), in the banner since the
    // editor is closed.
    showAppToast(failed.err instanceof StorageFullError
      ? RECORD_STEP_FAILED[failed.step]
      : (failed.err && failed.err.message) || String(failed.err));
  }
}
$("#deleteBtn").addEventListener("click", async () => {
  if (!editingId || recordSaveBusy() || !confirm("Delete this record?")) return;
  try {
    await api("/records/" + editingId, "DELETE");
    closeModal();
    await loadRecords();
  } catch (err) {
    // Storage full: nothing deleted — the top banner, the editor stays open.
    if (!showSaveError(err)) $("#modalError").textContent = err.message;
  }
});
// Duplicate: reopen the form as a fresh Add pre-filled with what's on screen
// — nothing is saved and the original stays exactly as it was. The date
// resets to today: a copy on the original's date was rarely wanted and
// tedious to fix afterwards. The auto-generated split-bill breakdown is
// stripped from the copied notes (it's tied to the original save's debts,
// not this unsaved copy). Between close and reopen we force a reflow so
// the modal's slideUp animation replays — the copy visibly pops in instead
// of silently swapping content in an already-open-looking modal.
$("#duplicateBtn").addEventListener("click", () => {
  if (!editingId || recordSaveBusy()) return;
  const prefill = {
    type: modalType,
    category: $("#fCategory").value.trim(),
    subcategory: $("#fSub").value.trim(),
    amount: $("#fAmount").value,
    currency: $("#fCurrency").value,
    notes: stripSplitBreakdown($("#fNotes").value),
  };
  closeModal();
  void $("#modal").offsetWidth; // flush the hidden state so .modal's slideUp replays — the copy visibly pops in
  openModal(null, prefill);
  $("#recordForm").scrollTop = 0; // land on the fields, not the action row
});

/* ---------------- Settings view ---------------- */
function openSettings() {
  $("#defCurrencyMsg").textContent = "";
  if ($("#catListMsg")) $("#catListMsg").textContent = "";
  $("#backupMsg") && ($("#backupMsg").textContent = "");
  $("#curMsg").textContent = "";
  $("#convertMsg").textContent = "";
  renderConvertNotice();
  fillCurrencySelects();
  $("#setDefCurrency").value = settings.defaultCurrency || "THB";
  if ($("#setUserName")) {
    $("#setUserName").value = (store.profile && store.profile.displayName) || "Me";
    if ($("#userNameMsg")) $("#userNameMsg").textContent = "";
  }
  if ($("#setDebtShareLanguage")) {
    $("#setDebtShareLanguage").value = settings.debtShareLanguage || "en";
    if ($("#debtShareLanguageMsg")) $("#debtShareLanguageMsg").textContent = "";
  }
  if ($("#setFxMarkup")) {
    $("#setFxMarkup").value = settings.fxMarkupPct || 0;
    if ($("#fxMarkupMsg")) $("#fxMarkupMsg").textContent = "";
  }
  if ($("#setTheme")) $("#setTheme").value = settings.theme || "default";
  ICON_PICKERS.forEach((p) => {
    const m = document.getElementById(p.msg);
    if (m) m.textContent = "";
  });
  applyHeaderIcon();
  renderIconPickers();
  if ($("#accentMsg")) $("#accentMsg").textContent = "";
  renderAccentPicker();
  settingsDraft = JSON.parse(JSON.stringify(settings));
  curDraft = (settings.currencies || []).slice();
  catTypeTab = "expense";
  $$("#catTypeSeg button").forEach((b) =>
    b.classList.toggle("active", b.dataset.t === "expense")
  );
  renderCatList();
  renderCurManager();
  driveOnSettingsOpen(); // Google Drive part: config check, claim, connect check
}

/* ---- Backup / Restore (data lives only on this device) ---- */
function backupFileName() {
  return "munitrakr-backup-" + new Date().toISOString().slice(0, 10) + ".json";
}
function backupBlob() {
  loadStore();
  return new Blob([JSON.stringify(store, null, 2)], {
    type: "application/json",
  });
}
function downloadBackup() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(backupBlob());
  a.download = backupFileName();
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  $("#backupMsg").style.color = "var(--in)";
  $("#backupMsg").textContent = "Backup downloaded.";
}
// One-tap share → iOS share sheet (Google Drive, Files, iCloud, email…)
$("#shareBackupBtn").addEventListener("click", async () => {
  const msg = $("#backupMsg");
  msg.style.color = "";
  const name = backupFileName();
  try {
    const file = new File([backupBlob()], name, {
      type: "application/json",
    });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      // files only — adding title/text makes some targets save a 2nd file
      await navigator.share({ files: [file] });
      msg.style.color = "var(--in)";
      msg.textContent = "Backup shared.";
      return;
    }
    // Sharing genuinely unsupported → single download fallback
    downloadBackup();
    msg.textContent =
      "Sharing isn't supported here — downloaded the file instead.";
  } catch (err) {
    // Don't auto-download here (the share may have already delivered the
    // file — downloading again would create a duplicate).
    msg.textContent =
      err && err.name === "AbortError" ? "" : "Backup not shared.";
  }
});
const RESTORE_CONFIRM =
  "Restore will REPLACE all current data on this device with the backup. Continue?";
// Throws "Not a valid backup file" unless `data` (parsed JSON) looks like a backup.
function checkBackupData(data) {
  if (!data || typeof data !== "object" || !Array.isArray(data.records))
    throw new Error("Not a valid backup file");
}
// Replaces this device's data with a parsed backup and reloads: the same
// check and normalisation the file Restore always used. Shared by the file
// Restore and Restore from Drive. Throws on invalid data (nothing written).
// The Drive connection survives a restore.
// msgEl: where "Restored. Reloading…" shows (default #backupMsg).
// Storage refusing the data (full) throws too: the saved data and the
// in-memory store stay as they were, no reload, no Drive flag.
// fin_drive gets one flag when connected: keepBeforeNext (spec §5.6).
function applyBackupData(data, msgEl) {
  checkBackupData(data);
  store = data;
  if (!store.settings) store.settings = defaultSettings();
  if (!store.profile) store.profile = { displayName: "Me" };
  if (!saveStore()) {
    loadStore(); // back to what is saved
    throw new Error("this phone's storage is full.");
  }
  // A recurring run or banner Confirm waiting on a rate must not write into
  // the restored data (they compare this before writing).
  storeGeneration++;
  driveMarkRestored(); // the next backup keeps a copy of today's Drive file first
  const m = msgEl || $("#backupMsg");
  m.style.color = "var(--in)";
  m.textContent = "Restored. Reloading…";
  setTimeout(() => location.reload(), 700);
}
$("#restoreInput").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      checkBackupData(data);
      if (!confirm(RESTORE_CONFIRM)) {
        e.target.value = "";
        return;
      }
      applyBackupData(data);
    } catch (err) {
      $("#backupMsg").style.color = "";
      $("#backupMsg").textContent = "Restore failed: " + err.message;
    }
    e.target.value = "";
  };
  reader.readAsText(file);
});

/* ================================================================
   Google Drive backup — Drive client, Settings section, connect flow,
   connect check, Restore from Drive, rollout gate.
   Spec: docs/superpowers/specs/2026-12-20-google-drive-backup-design.md §5.
   The automatic triggers and the cloud button (Task 4) build on:
     readDrive() / writeDrive(patch) / clearDrive()   fin_drive read / write
     runDriveBackup({ trigger })                       one backup run
     driveChanged() + window "drivechange" event       "state changed" hook
     driveRunning / driveChecking                      run / connect check busy
     markDriveDirty()                                  a change not in Drive yet
   Google credentials live only in fin_drive (refresh token) and in memory
   (access token): never in fin_store, a backup file, the DOM or a URL.
   ================================================================ */
const DRIVE_KEY = "fin_drive"; // connection state — its own key, never inside fin_store
const DRIVE_UNLOCK_KEY = "fin_drive_unlock"; // rollout-gate unlock: { driveUnlocked: true }
const DRIVE_FOLDER_NAME = "MuniTrakr Backups";
const DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";
const DRIVE_API = "https://www.googleapis.com/drive/v3/files";
const DRIVE_UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const DRIVE_PENDING_MAX = 10 * 60 * 1000; // a connect older than this has timed out
const DRIVE_KEEP = 30; // daily files kept in Drive
// Status-line text per lastError.kind (Settings; Task 4's bubble reuses it).
const DRIVE_ERR_TEXT = {
  offline: "Not backed up — no internet. Will retry.",
  revoked: "Google access was removed.",
  drive: "Not backed up — Google Drive didn't accept the backup. Will retry.",
  server: "Not backed up — the backup server didn't answer. Will retry.",
};
// Shorter text for the dialogs (restore, connect check).
const DRIVE_PROBLEM_TEXT = {
  offline: "No internet — try again when you're online.",
  revoked: "Google access was removed.",
  drive: "Google Drive didn't answer as expected — try again.",
  server: "The backup server didn't answer — try again.",
};
const DRIVE_LOGO =
  '<svg viewBox="0 0 87.3 78" aria-hidden="true"><path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da"/><path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0 -1.2 4.5h27.5z" fill="#00ac47"/><path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335"/><path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d"/><path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc"/><path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00"/></svg>';
const DRIVE_UP_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M8 7l4-4 4 4"/><path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/></svg>';

// Stale-cache guard: an older cached finance-helpers.js lacks these → the
// Drive part stays hidden and nothing Drive-related runs.
function driveHelpersOk() {
  return typeof isStoreEmpty === "function" && typeof driveBackupName === "function" &&
    typeof parseDriveBackupName === "function" && typeof keptBackupName === "function" &&
    typeof pickBackupsToDelete === "function" && typeof latestBackup === "function" &&
    typeof shouldAutoBackup === "function" && typeof relativeBackupTime === "function" &&
    typeof syncButtonState === "function" && typeof humanSize === "function";
}

/* fin_drive (JSON in localStorage; corrupt → treated as empty):
     refreshToken   Google refresh token — only while connected
     email          the Google account ("" when Google didn't say); kept after access was removed
     folderId       cached id of the "MuniTrakr Backups" folder
     todayFile      { name, id, folderId } — the daily file this device last wrote
     lastSuccessAt  ms of the last successful backup
     lastError      { at, kind: "offline" | "revoked" | "drive" | "server", message } or null
     dirty          true = changes not in Drive yet
     pending        { connectId, verifier, startedAt } while connecting (≤ 10 min)
     checkPending   true = connected, but the connect check still waits for a choice
     config         last GET /api/drive/config answer { configured, public }
     connectNote    line for the Not connected state ("Connection timed out — try again", "Not connected: …")
     keepBeforeNext true = a restore happened: the next backup first copies today's
                    daily file (if any) to a free "-kept" name (spec §5.6) */
function readDrive() {
  try {
    const d = JSON.parse(localStorage.getItem(DRIVE_KEY) || "null");
    return d && typeof d === "object" && !Array.isArray(d) ? d : {};
  } catch {
    return {};
  }
}
// Merges `patch` into fin_drive (a key set to undefined is removed), then
// tells everyone (driveChanged). Returns the new state.
function writeDrive(patch) {
  const d = Object.assign(readDrive(), patch);
  Object.keys(d).forEach((k) => { if (d[k] === undefined) delete d[k]; });
  try { localStorage.setItem(DRIVE_KEY, JSON.stringify(d)); } catch {}
  driveChanged();
  return d;
}
// Forgets the connection (Disconnect, connect-check Cancel). Keeps only the
// rollout-gate cache, which is not connection state.
function clearDrive() {
  const cfg = readDrive().config;
  try {
    if (cfg) localStorage.setItem(DRIVE_KEY, JSON.stringify({ config: cfg }));
    else localStorage.removeItem(DRIVE_KEY);
  } catch {}
  driveAccess = null;
  driveChanged();
}
function driveUnlocked() {
  try {
    const u = JSON.parse(localStorage.getItem(DRIVE_UNLOCK_KEY) || "null");
    return !!(u && u.driveUnlocked === true);
  } catch {
    return false;
  }
}

let driveRunning = false; // a backup run is in progress (runDriveBackup)
let driveChecking = false; // the connect check is listing Drive
let driveAccess = null; // { token, exp } — Google access token, memory only
let driveTokenReq = null; // the one token request in flight
let driveClaiming = null; // the one claim request in flight
let driveDirtyGen = 0; // bumped by markDriveDirty: a change during a run keeps `dirty`
let driveCheck = null; // { files, folderId } the open connect-check dialog is about
let driveExpiryTimer = 0; // re-renders when a pending connect times out (driveExpirePending)

// The "state changed" hook: every fin_drive write and every run / check
// start and end comes through here. Re-renders the Settings section and
// fires window "drivechange" (Task 4's cloud button listens to it).
function driveChanged() {
  renderDriveSection();
  try { window.dispatchEvent(new Event("drivechange")); } catch {}
}
// A change that isn't in Drive yet (Task 4 calls this from every fin_store
// write; here it is used when a connection finishes with data on the phone).
function markDriveDirty() {
  driveDirtyGen++;
  if (readDrive().dirty !== true) writeDrive({ dirty: true });
}
// A restore was saved (applyBackupData): while connected, the next backup
// keeps a copy of today's daily file before replacing it (spec §5.6).
let driveKeepGen = 0; // bumped by every restore: a restore during a run keeps the flag
function driveMarkRestored() {
  try {
    if (!readDrive().refreshToken) return;
    driveKeepGen++;
    writeDrive({ keepBeforeNext: true });
  } catch {}
}
// The next free "keep forever" name for the day ymd, given the folder's
// files: "munitrakr-backup-YYYY-MM-DD-kept.json", then "-kept-2.json", "-kept-3.json"…
// (never parses as a daily file, so retention never deletes it).
function driveFreeKeptName(files, ymd) {
  const taken = new Set((files || []).map((f) => f.name));
  const base = keptBackupName(ymd);
  let name = base;
  for (let n = 2; taken.has(name); n++) name = base.replace(/\.json$/, "-" + n + ".json");
  return name;
}

function driveErr(kind, status) {
  const e = new Error(kind);
  e.kind = kind;
  if (status) e.status = status;
  return e;
}
const driveErrKind = (e) => (e && DRIVE_ERR_TEXT[e.kind] ? e.kind : "drive");

/* ---- PKCE + random ids (WebCrypto), base64url without padding ---- */
function b64url(bytes) {
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function randomB64url(n) {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return b64url(a);
}
async function pkceChallenge(verifier) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return b64url(new Uint8Array(h));
}

/* ---- Our server (/api/drive/*): JSON POSTs with a timeout ---- */
// Resolves { res, body } (body null when not JSON); rejects only when the
// request itself failed (offline, timeout).
async function driveApiPost(path, payload) {
  const ctl = typeof AbortController === "function" ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), 20000) : 0;
  try {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: ctl ? ctl.signal : undefined,
    });
    let body = null;
    try { body = await res.json(); } catch {}
    return { res, body };
  } finally {
    clearTimeout(timer);
  }
}

/* ---- Access token: memory only, renewed 60 s before it expires ---- */
function driveToken(force) {
  if (!force && driveAccess && Date.now() < driveAccess.exp - 60000)
    return Promise.resolve(driveAccess.token);
  if (!driveTokenReq)
    driveTokenReq = driveTokenFetch().finally(() => { driveTokenReq = null; });
  return driveTokenReq;
}
async function driveTokenFetch() {
  const rt = readDrive().refreshToken;
  if (!rt) throw driveErr("revoked");
  let r;
  try {
    r = await driveApiPost("/api/drive/token", { refreshToken: rt });
  } catch {
    throw driveErr("offline");
  }
  const b = r.body;
  if (b && b.status === "revoked") {
    // Access was removed in the Google account (or unused for 6 months):
    // drop the refresh token, keep the email, stop trying.
    driveAccess = null;
    if (readDrive().refreshToken === rt)
      writeDrive({ refreshToken: undefined, checkPending: undefined,
        lastError: { at: Date.now(), kind: "revoked", message: DRIVE_ERR_TEXT.revoked } });
    throw driveErr("revoked");
  }
  if (!r.res.ok || !b || b.status !== "ok" || typeof b.accessToken !== "string" || !b.accessToken)
    throw driveErr("server");
  const secs = Number(b.expiresIn) > 0 ? Number(b.expiresIn) : 3600;
  driveAccess = { token: b.accessToken, exp: Date.now() + secs * 1000 };
  return driveAccess.token;
}

/* ---- Drive REST v3 (fetch + Bearer) ---- */
const DRIVE_FETCH_MS = 20000; // one Drive call, its answer included
const DRIVE_TRANSFER_MS = 90000; // an upload or a download of a whole backup
// A Drive call with the access token; a 401 fetches a new token once and
// retries. The answer is read in full within opts.timeoutMs (default 20 s):
// a request that stalls (e.g. after iOS suspended the page) is aborted, so a
// run always ends. Resolves { ok, status, json(), text() } (any status);
// rejects with a driveErr — a timeout is "offline" when the phone says it is
// offline, else "drive"; any other network failure is "offline".
async function driveFetch(url, opts, retried) {
  const o = Object.assign({}, opts);
  const ms = o.timeoutMs || DRIVE_FETCH_MS;
  delete o.timeoutMs;
  const token = await driveToken(false);
  const ctl = typeof AbortController === "function" ? new AbortController() : null;
  let timedOut = false;
  const timer = ctl ? setTimeout(() => { timedOut = true; ctl.abort(); }, ms) : 0;
  let res, body;
  try {
    res = await fetch(url, Object.assign({}, o, {
      headers: Object.assign({}, o.headers, { Authorization: "Bearer " + token }),
      signal: ctl ? ctl.signal : undefined,
    }));
    body = await res.text();
  } catch {
    throw driveErr(timedOut && navigator.onLine !== false ? "drive" : "offline");
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 401 && !retried) {
    driveAccess = null;
    return driveFetch(url, opts, true);
  }
  return {
    ok: res.ok,
    status: res.status,
    text: () => Promise.resolve(body),
    json: () => Promise.resolve().then(() => JSON.parse(body)),
  };
}
async function driveJson(url, opts) {
  const res = await driveFetch(url, opts);
  if (!res.ok) throw driveErr("drive", res.status);
  try { return await res.json(); } catch { throw driveErr("drive"); }
}
const driveQ = (s) => String(s).replace(/['\\]/g, "\\$&");
// The backup folder's id: the cached one while it exists and isn't trashed,
// else found by name, else (create) a new one. null when none and !create.
async function driveFolder(create) {
  const d = readDrive();
  if (d.folderId) {
    const res = await driveFetch(DRIVE_API + "/" + encodeURIComponent(d.folderId) + "?fields=id,trashed");
    if (res.ok) {
      let f = null;
      try { f = await res.json(); } catch {}
      if (f && !f.trashed) return d.folderId;
    } else if (res.status !== 404) {
      throw driveErr("drive", res.status);
    }
  }
  const q = "name='" + driveQ(DRIVE_FOLDER_NAME) + "' and mimeType='" + DRIVE_FOLDER_MIME + "' and trashed=false";
  const r = await driveJson(DRIVE_API + "?q=" + encodeURIComponent(q) +
    "&fields=" + encodeURIComponent("files(id,name)") + "&pageSize=10");
  let id = r && Array.isArray(r.files) && r.files[0] && r.files[0].id ? r.files[0].id : null;
  if (!id && create) {
    const f = await driveJson(DRIVE_API + "?fields=id", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: DRIVE_FOLDER_NAME, mimeType: DRIVE_FOLDER_MIME }),
    });
    id = f && f.id ? f.id : null;
    if (!id) throw driveErr("drive");
  }
  // cache only while still connected (a Disconnect may have happened meanwhile)
  if (id !== (d.folderId || null) && readDrive().refreshToken)
    writeDrive({ folderId: id || undefined, todayFile: undefined });
  return id;
}
// Every file in the folder this app can see: [{ id, name, size, modifiedTime }].
async function driveListFolder(folderId) {
  const files = [];
  let page = "";
  do {
    const q = "'" + driveQ(folderId) + "' in parents and trashed=false";
    const r = await driveJson(DRIVE_API + "?q=" + encodeURIComponent(q) +
      "&fields=" + encodeURIComponent("nextPageToken,files(id,name,size,modifiedTime)") +
      "&pageSize=100" + (page ? "&pageToken=" + encodeURIComponent(page) : ""));
    (r && Array.isArray(r.files) ? r.files : []).forEach((f) => {
      if (f && typeof f.id === "string" && typeof f.name === "string") files.push(f);
    });
    page = r && typeof r.nextPageToken === "string" ? r.nextPageToken : "";
  } while (page && files.length < 2000);
  return files;
}
// Writes `content` as today's file `name`: PATCH the existing one (cached id,
// else looked up by name), else create it. Resolves { id, created }.
async function driveUpload(folderId, name, content) {
  const tf = readDrive().todayFile;
  let id = tf && tf.name === name && tf.folderId === folderId ? tf.id : null;
  if (!id) {
    const same = (await driveListFolder(folderId)).find((f) => f.name === name);
    id = same ? same.id : null;
  }
  if (id) {
    const res = await driveFetch(DRIVE_UPLOAD + "/" + encodeURIComponent(id) + "?uploadType=media&fields=id", {
      timeoutMs: DRIVE_TRANSFER_MS,
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: content,
    });
    if (res.ok) {
      if (readDrive().refreshToken) writeDrive({ todayFile: { name, id, folderId } });
      return { id, created: false };
    }
    if (res.status !== 404) throw driveErr("drive", res.status);
    // the file is gone (deleted by hand) → create it again
  }
  const b = "mtk" + randomB64url(18);
  const meta = JSON.stringify({ name, parents: [folderId], mimeType: "application/json" });
  const body =
    "--" + b + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + meta + "\r\n" +
    "--" + b + "\r\nContent-Type: application/json\r\n\r\n" + content + "\r\n" +
    "--" + b + "--";
  const f = await driveJson(DRIVE_UPLOAD + "?uploadType=multipart&fields=id", {
    timeoutMs: DRIVE_TRANSFER_MS,
    method: "POST",
    headers: { "Content-Type": "multipart/related; boundary=" + b },
    body,
  });
  if (!f || !f.id) throw driveErr("drive");
  if (readDrive().refreshToken) writeDrive({ todayFile: { name, id: f.id, folderId } });
  return { id: f.id, created: true };
}
// After a new day's file: keep the newest DRIVE_KEEP daily files. The helper
// ignores names that aren't exactly a daily file, so "-kept" copies stay.
async function driveRetention(folderId) {
  const files = await driveListFolder(folderId);
  for (const f of pickBackupsToDelete(files, DRIVE_KEEP)) {
    const res = await driveFetch(DRIVE_API + "/" + encodeURIComponent(f.id), { method: "DELETE" });
    if (!res.ok && res.status !== 404) throw driveErr("drive", res.status);
  }
}
// A backup file's content, parsed (SyntaxError when it isn't JSON).
async function driveDownload(id) {
  const res = await driveFetch(DRIVE_API + "/" + encodeURIComponent(id) + "?alt=media",
    { timeoutMs: DRIVE_TRANSFER_MS });
  if (!res.ok) throw driveErr("drive", res.status);
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Not a valid backup file");
  }
}

// files.copy of `file` (a daily backup) to the next free kept name in the folder.
async function driveCopyKept(file, files, folderId) {
  const keptName = driveFreeKeptName(files, parseDriveBackupName(file.name));
  const r = await driveJson(DRIVE_API + "/" + encodeURIComponent(file.id) + "/copy?fields=id,name", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: keptName, parents: [folderId] }),
  });
  if (!r || !r.id) throw driveErr("drive");
  return r;
}

/* ---- One backup run ----
   runDriveBackup({ trigger }) uploads the store (compact JSON) as today's
   file, then (new day's file only) applies retention. trigger: "manual"
   (Back up now), "connect" (a connection just finished) or one of Task 4's
   automatic triggers — this function does not gate on it (the scheduler asks
   shouldAutoBackup first). Never uploads an empty store, nothing before the
   connect check's choice, nothing while another run is going.
   Success: lastSuccessAt = now, dirty = false (unless a change came in during
   the run), lastError = null. Failure: lastError = { at, kind, message },
   dirty untouched. Resolves { ok, reason?, created? }. */
async function runDriveBackup({ trigger } = {}) {
  if (!driveHelpersOk()) return { ok: false, reason: "unsupported" };
  const d = readDrive();
  if (!d.refreshToken) return { ok: false, reason: "not-connected" };
  if (d.checkPending) return { ok: false, reason: "check-pending" };
  if (driveRunning) return { ok: false, reason: "running" };
  // The saved store exactly as it is (saveStore writes compact JSON, spec
  // §5.4). Never loadStore() here: that would swap the global `store` under
  // code that is awaiting something (processRecurring / confirmPending wait
  // for FX rates) and their rule updates would land in the old object.
  const content = driveSavedStore();
  if (content === null) return { ok: false, reason: "empty" };
  const gen = driveDirtyGen;
  const keep = d.keepBeforeNext === true; // a restore came before this run
  const keepGen = driveKeepGen;
  driveRunning = true;
  driveChanged();
  let out;
  try {
    if (navigator.onLine === false) throw driveErr("offline");
    const folderId = await driveFolder(true);
    const name = driveBackupName(new Date());
    if (keep) {
      // After a restore: keep today's daily file (if any) as a "-kept" copy
      // before it is replaced. The flag is cleared as soon as the copy exists
      // (not after the upload): a failed upload leaves today's file as it
      // was, already kept, so a retry must not copy it again. A failed copy
      // keeps the flag (the run fails, the next one copies). A restore during
      // this run sets the flag again (driveKeepGen) and is not cleared here.
      const files = await driveListFolder(folderId);
      const today = files.find((f) => f.name === name);
      if (today) await driveCopyKept(today, files, folderId);
      if (driveKeepGen === keepGen && readDrive().refreshToken) writeDrive({ keepBeforeNext: undefined });
    }
    const up = await driveUpload(folderId, name, content);
    if (up.created) {
      // The backup itself landed; a failed clean-up is retried after the next new day's file.
      try { await driveRetention(folderId); } catch {}
    }
    out = { ok: true, created: up.created, trigger };
  } catch (e) {
    out = { ok: false, reason: driveErrKind(e), trigger };
  }
  driveRunning = false;
  if (!readDrive().refreshToken) {
    // disconnected (or access removed) during the run: write nothing back
    driveChanged();
  } else if (out.ok) {
    writeDrive({ lastSuccessAt: Date.now(), lastError: null, dirty: driveDirtyGen !== gen });
  } else {
    writeDrive({ lastError: { at: Date.now(), kind: out.reason, message: DRIVE_ERR_TEXT[out.reason] } });
  }
  driveRunEnded(driveDirtyGen !== gen); // the scheduler: run again if a change came in
  return out;
}

/* ---- Connect flow (spec §5.2, app side) ---- */
// Step 1: make connectId + PKCE pair, remember them, go to our start page in
// THIS page (the server only accepts navigations coming from the app itself:
// Sec-Fetch-Site / Referer — so never a new window, never a no-referrer policy).
async function driveConnect() {
  if (navigator.onLine === false) {
    driveSay("No internet — connect when you're online.", "err");
    return;
  }
  if (!window.crypto || !crypto.subtle || !crypto.getRandomValues) {
    driveSay("This browser can't connect to Google Drive.", "err");
    return;
  }
  let connectId, verifier, challenge;
  try {
    connectId = randomB64url(24); // 32 chars
    verifier = randomB64url(32); // 43 chars
    challenge = await pkceChallenge(verifier);
  } catch {
    driveSay("This browser can't connect to Google Drive.", "err");
    return;
  }
  writeDrive({ pending: { connectId, verifier, startedAt: Date.now() }, connectNote: undefined });
  location.href = "/api/drive/start?state=" + encodeURIComponent(connectId) +
    "&challenge=" + encodeURIComponent(challenge);
}
// Step 4: claim the parked code. One request at a time; a pending connect
// older than 10 min turns into "timed out". fromButton: say why nothing
// happened (Finish connecting) — also when it joins a claim already in flight.
let driveClaimLoud = false;
function driveClaim(fromButton) {
  if (fromButton) driveClaimLoud = true;
  if (!driveClaiming)
    driveClaiming = driveClaimOnce().finally(() => {
      driveClaiming = null;
      driveClaimLoud = false;
    });
  return driveClaiming;
}
async function driveClaimOnce() {
  const loud = () => driveClaimLoud;
  if (!driveHelpersOk()) return;
  const p = readDrive().pending;
  if (!p || typeof p !== "object") return;
  if (!(Date.now() - Number(p.startedAt) <= DRIVE_PENDING_MAX)) {
    writeDrive({ pending: undefined, connectNote: "Connection timed out — try again" });
    return;
  }
  let r;
  try {
    r = await driveApiPost("/api/drive/claim", { connectId: p.connectId, verifier: p.verifier });
  } catch {
    if (loud()) driveSay("Couldn't reach the server — check your internet and try again.", "err");
    return;
  }
  const b = r.body || {};
  // Still the same connect? (A claim that already returned ok cleared
  // `pending`, so a later "denied" for that connectId is ignored here.)
  const cur = readDrive().pending;
  const same = !!(cur && cur.connectId === p.connectId);
  if (b.status === "ok" && typeof b.refreshToken === "string" && b.refreshToken) {
    if (!same) return;
    const secs = Number(b.expiresIn) > 0 ? Number(b.expiresIn) : 3600;
    driveAccess = typeof b.accessToken === "string" && b.accessToken
      ? { token: b.accessToken, exp: Date.now() + secs * 1000 } : null;
    // Step 5: connected, but nothing uploads until the connect check is done.
    writeDrive({
      refreshToken: b.refreshToken,
      email: typeof b.email === "string" ? b.email : "",
      pending: undefined, connectNote: undefined, checkPending: true,
      lastError: null, lastSuccessAt: undefined, dirty: undefined,
      folderId: undefined, todayFile: undefined,
    });
    driveSay("");
    driveConnectCheck();
    return;
  }
  if (b.status === "denied") {
    if (same) writeDrive({ pending: undefined,
      connectNote: "Not connected: " + (typeof b.reason === "string" && b.reason ? b.reason : "Google sign-in failed — try again") });
    return;
  }
  if (b.status === "expired") {
    if (same) writeDrive({ pending: undefined, connectNote: "Connection timed out — try again" });
    return;
  }
  // "waiting" is normal for up to about a minute after coming back (the
  // server's store caches misses); anything else is a server hiccup.
  if (loud())
    driveSay(b.status === "waiting"
      ? "Still waiting for Google — finish signing in there, then come back and tap Finish connecting."
      : "Couldn't finish connecting — try again in a moment.", b.status === "waiting" ? "mute" : "err");
}

/* ---- Connect check (spec §5.5): before anything is uploaded ---- */
async function driveConnectCheck() {
  if (driveChecking || !driveHelpersOk()) return;
  const d = readDrive();
  if (!d.refreshToken || !d.checkPending) return;
  driveChecking = true;
  driveChanged();
  try {
    const folderId = await driveFolder(false);
    const files = folderId ? await driveListFolder(folderId) : [];
    driveChecking = false;
    // Disconnected / cancelled (or finished elsewhere) while listing: stop here.
    const now = readDrive();
    if (!now.refreshToken || !now.checkPending) return;
    if (latestBackup(files)) openDriveCheck(files, folderId);
    else await driveFinishConnect(); // Drive has no backups
  } catch (e) {
    driveChecking = false;
    const kind = driveErrKind(e);
    if (kind !== "revoked" && readDrive().refreshToken)
      writeDrive({ lastError: { at: Date.now(), kind, message: DRIVE_ERR_TEXT[kind] } });
  } finally {
    driveChecking = false;
    driveChanged();
  }
}
// The connection is finished: back up right away unless the phone is empty.
async function driveFinishConnect() {
  const empty = driveStoreEmpty();
  // One write: the check is done and, with data on the phone, "never backed
  // up yet" reads as changes waiting (dirty) — never a moment with neither.
  if (!empty) driveDirtyGen++;
  writeDrive(Object.assign({ checkPending: undefined, lastError: null }, empty ? {} : { dirty: true }));
  if (empty) return;
  await runDriveBackup({ trigger: "connect" });
}
function driveDayLabel(ymdStr) {
  const [y, m, d] = ymdStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][dt.getDay()] + " " + d + " " +
    ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1] + " " + y;
}
function closeOverlay(m) {
  if (m) m.classList.add("hidden");
  if (!document.querySelector(".modal-overlay:not(.hidden)"))
    document.body.classList.remove("modal-open");
}
const driveCheckOpen = () => {
  const m = $("#driveCheckModal");
  return !!(m && !m.classList.contains("hidden"));
};
function openDriveCheck(files, folderId) {
  const m = $("#driveCheckModal");
  if (!m) return;
  driveCheck = { files, folderId };
  const latest = latestBackup(files);
  const empty = driveStoreEmpty();
  $("#driveCheckBody").innerHTML =
    "Your Google Drive has MuniTrakr backups (latest <strong>" +
    escapeHtml(driveDayLabel(parseDriveBackupName(latest.name))) + "</strong>)." +
    (empty ? " This phone is empty."
      : " Upload from this phone keeps a copy of that backup in your Drive first.");
  $("#driveCheckUpload").classList.toggle("hidden", empty);
  driveCheckBusy(false, "");
  m.classList.remove("hidden");
  document.body.classList.add("modal-open");
}
function driveCheckBusy(busy, text, kind) {
  ["#driveCheckRestore", "#driveCheckUpload", "#driveCheckCancel"].forEach((s) => {
    const b = $(s);
    if (b) b.disabled = busy;
  });
  const msg = $("#driveCheckMsg");
  if (msg) {
    msg.style.color = kind === "mute" ? "var(--muted)" : "";
    msg.textContent = text || "";
  }
}
async function driveCheckRestore() {
  const c = driveCheck;
  const latest = c && latestBackup(c.files);
  if (!latest) return;
  if (!driveStoreEmpty() && !confirm(RESTORE_CONFIRM)) return;
  driveCheckBusy(true, "Restoring…", "mute");
  try {
    const data = await driveDownload(latest.id);
    applyBackupData(data, $("#driveCheckMsg")); // throws when invalid / not saved
    writeDrive({ checkPending: undefined, lastError: null }); // only once it is saved
  } catch (e) {
    driveCheckBusy(false, e && e.kind ? DRIVE_PROBLEM_TEXT[driveErrKind(e)] : "Restore failed: " + (e && e.message));
  }
}
async function driveCheckUpload() {
  const c = driveCheck;
  const latest = c && latestBackup(c.files);
  if (!latest) return;
  driveCheckBusy(true, "Keeping a copy of your Drive backup…", "mute");
  try {
    // Kept copy of the newest old backup first, always, so the old device's
    // last state can be restored: today's daily file may be PATCHed next.
    await driveCopyKept(latest, c.files, c.folderId);
  } catch (e) {
    driveCheckBusy(false, DRIVE_PROBLEM_TEXT[driveErrKind(e)]);
    if (!readDrive().refreshToken) closeDriveCheck(); // access removed meanwhile
    return;
  }
  closeDriveCheck();
  await driveFinishConnect();
}
// Cancel = do not connect: revoke and forget, nothing uploaded.
async function driveCheckCancel() {
  driveCheckBusy(true, "", "");
  await driveRevokeAndClear();
  closeDriveCheck();
  driveSay("");
}
function closeDriveCheck() {
  driveCheck = null;
  closeOverlay($("#driveCheckModal"));
}
async function driveRevokeAndClear() {
  const rt = readDrive().refreshToken;
  if (rt) {
    try { await driveApiPost("/api/drive/revoke", { refreshToken: rt }); } catch {}
  }
  clearDrive(); // regardless of the revoke result
}

/* ---- Restore from Drive (spec §5.6) ---- */
let driveRestoreRows = [];
let driveRestoreSeq = 0;
// Daily files and kept copies ("-kept.json", "-kept-2.json", …), newest date
// first; within a day the daily file, then its kept copies newest first.
function driveBackupRows(files) {
  const rows = [];
  files.forEach((f) => {
    let day = parseDriveBackupName(f.name);
    let kept = 0; // 0 = daily file, 1 = "-kept", N = "-kept-N"
    const m = day ? null : /-kept(?:-([1-9]\d*))?\.json$/.exec(f.name);
    if (m) {
      day = parseDriveBackupName(f.name.slice(0, m.index) + ".json");
      kept = day ? (m[1] ? Number(m[1]) : 1) : 0;
    }
    if (day) rows.push({ id: f.id, day, kept, size: Number(f.size) });
  });
  rows.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 :
    !a.kept !== !b.kept ? (a.kept ? 1 : -1) : b.kept - a.kept));
  return rows;
}
function driveRestoreSay(text, kind) {
  const m = $("#driveRestoreMsg");
  if (!m) return;
  m.style.color = kind === "mute" ? "var(--muted)" : "";
  m.textContent = text || "";
}
async function openDriveRestore() {
  const m = $("#driveRestoreModal");
  const list = $("#driveRestoreList");
  if (!m || !list) return;
  const seq = ++driveRestoreSeq;
  driveRestoreRows = [];
  list.innerHTML = '<div class="muted drv-empty">Loading your backups…</div>';
  driveRestoreSay("");
  m.classList.remove("hidden");
  document.body.classList.add("modal-open");
  try {
    const folderId = await driveFolder(false);
    const files = folderId ? await driveListFolder(folderId) : [];
    if (seq !== driveRestoreSeq) return;
    driveRestoreRows = driveBackupRows(files);
    let latestShown = false;
    list.innerHTML = driveRestoreRows.length
      ? driveRestoreRows.map((r, i) => {
        let tag = "";
        if (r.kept) tag = '<i class="drv-tag">KEPT COPY</i>';
        else if (!latestShown) { latestShown = true; tag = '<i class="drv-tag">LATEST</i>'; }
        return `<button type="button" class="drv-pick" data-i="${i}"><b>${escapeHtml(driveDayLabel(r.day))}${tag}</b>` +
          `<span>${Number.isFinite(r.size) ? escapeHtml(humanSize(r.size)) : ""}</span></button>`;
      }).join("") + `<div class="muted drv-more">Daily backups are kept for ${DRIVE_KEEP} days.</div>`
      : '<div class="muted drv-empty">No backups in your Google Drive yet.</div>';
    list.scrollTop = 0;
  } catch (e) {
    if (seq !== driveRestoreSeq) return;
    list.innerHTML = "";
    driveRestoreSay(DRIVE_PROBLEM_TEXT[driveErrKind(e)]);
  }
}
function closeDriveRestore() {
  driveRestoreSeq++;
  closeOverlay($("#driveRestoreModal"));
}
async function driveRestorePick(i) {
  const row = driveRestoreRows[i];
  if (!row || !confirm(RESTORE_CONFIRM)) return;
  const btns = $$("#driveRestoreList .drv-pick");
  btns.forEach((b) => (b.disabled = true));
  driveRestoreSay("Downloading the backup…", "mute");
  try {
    applyBackupData(await driveDownload(row.id), $("#driveRestoreMsg"));
  } catch (e) {
    btns.forEach((b) => (b.disabled = false));
    driveRestoreSay(e && e.kind ? DRIVE_PROBLEM_TEXT[driveErrKind(e)] : "Restore failed: " + (e && e.message));
  }
}

/* ---- Rollout gate (spec §5.9) ---- */
async function driveRefreshConfig() {
  try {
    const res = await fetch("/api/drive/config", { cache: "no-store" });
    if (!res.ok) return;
    const c = await res.json();
    if (!c || typeof c !== "object") return;
    const cfg = { configured: c.configured === true, public: c.public === true };
    const old = readDrive().config;
    if (!old || old.configured !== cfg.configured || old.public !== cfg.public) writeDrive({ config: cfg });
  } catch {} // offline / no server: keep the last answer
}

/* ---- Settings section (spec §5.7) ---- */
// "hidden" | "unconfigured" | "off" (Not connected) | "connecting" | "connected" | "revoked"
function driveMode(d) {
  if (!driveHelpersOk()) return "hidden";
  if (d.refreshToken) return "connected"; // a connection always shows, gate or not
  if (d.pending) return "connecting"; // also a Reconnect after access was removed
  if (typeof d.email === "string" && d.lastError && d.lastError.kind === "revoked") return "revoked";
  const cfg = d.config;
  if (!cfg || !(cfg.public || driveUnlocked())) return "hidden"; // never had an answer → hidden
  return cfg.configured ? "off" : "unconfigured";
}
// The Drive code reads fin_store only through these two, on a local parse —
// never loadStore(), never the global `store` (see runDriveBackup).
function driveStoreEmpty() {
  try { return isStoreEmpty(JSON.parse(localStorage.getItem(STORE_KEY) || "null")); }
  catch { return true; }
}
// The saved fin_store text to upload, or null when it is empty / unreadable.
function driveSavedStore() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    return raw && !isStoreEmpty(JSON.parse(raw)) ? raw : null;
  } catch {
    return null;
  }
}
function driveStatus(d) {
  if (driveRunning) return ["mute", "Backing up…"];
  if (driveChecking) return ["mute", "Checking your Google Drive…"];
  if (d.lastError && DRIVE_ERR_TEXT[d.lastError.kind]) return ["err", DRIVE_ERR_TEXT[d.lastError.kind]];
  if (d.checkPending) return ["mute", "Choose what to do with the backups in your Drive."];
  if (d.lastSuccessAt)
    return ["ok", "✓ Backed up " + relativeBackupTime(d.lastSuccessAt, Date.now(), (dt) => formatDate(ymd(dt)))];
  if (driveStoreEmpty()) return ["mute", "Nothing to back up yet"];
  return ["mute", "Not backed up yet"];
}
// A connect older than 10 min has timed out even when nothing claims it
// (Settings left open, no trigger): the Settings part and the cloud button
// call this before rendering. While a connect is pending, one timer
// re-renders when it runs out (and again 1 s later while a claim is still in
// flight — a claim's own answer wins). True when it just expired the connect;
// that write already re-rendered everything.
function driveExpirePending(d) {
  clearTimeout(driveExpiryTimer);
  driveExpiryTimer = 0;
  const p = d.pending;
  if (!p || typeof p !== "object" || !driveHelpersOk()) return false;
  const age = Date.now() - Number(p.startedAt);
  if (age <= DRIVE_PENDING_MAX || driveClaiming) {
    const wait = age <= DRIVE_PENDING_MAX ? DRIVE_PENDING_MAX - age + 50 : 1000;
    driveExpiryTimer = setTimeout(() => { driveExpiryTimer = 0; driveChanged(); }, wait);
    return false;
  }
  writeDrive({ pending: undefined, connectNote: "Connection timed out — try again" });
  return true;
}
function renderDriveSection() {
  const sec = $("#driveSection");
  const body = $("#driveBody");
  if (!sec || !body) return;
  if (driveExpirePending(readDrive())) return;
  const d = readDrive();
  const mode = driveMode(d);
  const show = mode !== "hidden";
  sec.classList.toggle("hidden", !show);
  const oldIntro = $("#backupIntro");
  const newIntro = $("#driveIntro");
  if (oldIntro && newIntro) {
    oldIntro.classList.toggle("hidden", show);
    newIntro.classList.toggle("hidden", !show);
  }
  if (!show) { body.innerHTML = ""; return; }
  const head = (sub) =>
    `<div class="drv-head"><div class="drv-logo">${DRIVE_LOGO}</div><div class="drv-hd">` +
    `<div class="drv-title">Google Drive</div><div class="drv-acct">${sub}</div></div></div>`;
  const status = (cls, text) => `<div class="drv-status ${cls}">${escapeHtml(text)}</div>`;
  const pitch = "Back up automatically to your own Google Drive.";
  let html = "";
  if (mode === "unconfigured") {
    html = head(escapeHtml("Drive backup isn't set up on this site yet."));
  } else if (mode === "off") {
    html = head(pitch) + (d.connectNote ? status("err", String(d.connectNote)) : "") +
      '<button type="button" class="btn-primary" id="driveConnectBtn">Connect Google Drive</button>';
  } else if (mode === "connecting") {
    html = head(pitch) + status("mute", "Finishing connection…") +
      '<button type="button" class="btn-primary" id="driveFinishBtn">Finish connecting</button>';
  } else if (mode === "revoked") {
    html = head(escapeHtml(d.email || "Not connected")) +
      status("err", d.connectNote ? String(d.connectNote) : DRIVE_ERR_TEXT.revoked) +
      '<button type="button" class="btn-primary" id="driveConnectBtn">Reconnect</button>' +
      '<button type="button" class="btn-secondary drv-wide" id="driveDisconnectBtn">Disconnect</button>';
  } else {
    const [cls, text] = driveStatus(d);
    const busy = driveRunning || driveChecking;
    html = head(escapeHtml(d.email || "Connected")) + status(cls, text) +
      `<button type="button" class="btn-primary" id="driveBackupBtn"${busy ? " disabled" : ""}>${DRIVE_UP_ICON} Back up now</button>` +
      '<div class="drv-row2"><button type="button" class="btn-secondary" id="driveRestoreBtn"' +
      (d.checkPending || busy ? " disabled" : "") + '>Restore from Drive</button>' +
      '<button type="button" class="btn-secondary" id="driveDisconnectBtn">Disconnect</button></div>';
  }
  body.innerHTML = html;
}
// Message line under the Drive part. kind: "err" (red) | "mute" | "ok".
function driveSay(text, kind) {
  const m = $("#driveMsg");
  if (!m) return;
  m.style.color = kind === "ok" ? "var(--in)" : kind === "mute" ? "var(--muted)" : "";
  m.textContent = text || "";
}
async function driveBackupNow() {
  const d = readDrive();
  if (d.checkPending) { driveConnectCheck(); return; }
  if (driveStoreEmpty()) { driveSay("Nothing to back up yet", "mute"); return; }
  driveSay("");
  await runDriveBackup({ trigger: "manual" });
}
async function driveDisconnect() {
  if (!confirm("Disconnect Google Drive? Automatic backups stop on this device. Backups already in your Drive stay there.")) return;
  driveSay("Disconnecting…", "mute");
  await driveRevokeAndClear();
  driveSay("Disconnected. Your backups stay in your Google Drive.", "ok");
}
$("#driveBody")?.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || b.disabled) return;
  if (b.id === "driveConnectBtn") driveConnect();
  else if (b.id === "driveFinishBtn") driveClaim(true);
  else if (b.id === "driveBackupBtn") driveBackupNow();
  else if (b.id === "driveRestoreBtn") openDriveRestore();
  else if (b.id === "driveDisconnectBtn") driveDisconnect();
});
$("#driveCheckRestore")?.addEventListener("click", driveCheckRestore);
$("#driveCheckUpload")?.addEventListener("click", driveCheckUpload);
$("#driveCheckCancel")?.addEventListener("click", driveCheckCancel);
$("#driveRestoreClose")?.addEventListener("click", closeDriveRestore);
$("#driveRestoreCancel")?.addEventListener("click", closeDriveRestore);
$("#driveRestoreModal")?.addEventListener("click", (e) => {
  if (e.target.id === "driveRestoreModal") closeDriveRestore();
});
$("#driveRestoreList")?.addEventListener("click", (e) => {
  const b = e.target.closest(".drv-pick");
  if (b && !b.disabled) driveRestorePick(Number(b.dataset.i));
});

// Claim / resume the connect check: at launch (boot), on visible, when
// Settings opens. Nothing here uploads.
function driveResume() {
  if (!driveHelpersOk()) return;
  const d = readDrive();
  if (d.pending) driveClaim(false);
  else if (d.refreshToken && d.checkPending && !driveCheckOpen()) driveConnectCheck();
}
function driveOnLaunch() {
  renderDriveSection();
  driveResume();
  driveAuto("launch"); // dirty, or the last success is over 24 h old
}
function driveOnSettingsOpen() {
  driveSay("");
  renderDriveSection();
  if (!driveHelpersOk()) return;
  driveRefreshConfig();
  driveResume();
}
document.addEventListener("visibilitychange", () => {
  if (!driveHelpersOk()) return;
  if (document.visibilityState === "hidden") {
    driveAuto("hidden"); // being left: upload now if dirty (best effort)
    return;
  }
  if (document.visibilityState !== "visible") return;
  if (readDrive().pending) driveClaim(false);
  renderDriveSection(); // relative times
  driveAuto("visible");
});

/* ---- Automatic backups (spec §5.5) ----
   Triggers: a fin_store write (dirty + 10 s debounce) → "change";
   visibilitychange hidden / pagehide → "hidden"; launch → "launch";
   visibilitychange visible → "visible"; the online event → "change" (dirty
   only). Every decision goes through shouldAutoBackup; one run at a time —
   a trigger arriving during a run, or a change made during it, runs again
   after it (once its 10 s are up). No other timers, no retry loops. */
const DRIVE_DEBOUNCE_MS = 10000;
let driveDebounce = 0; // the 10 s timer after a change (0 = none)
let driveAgain = false; // a trigger came in while a run was going

// The inputs shouldAutoBackup decides on.
// fin_store is parsed only while connected (an unconnected device pays
// nothing on hide / show / pagehide / online).
function driveAutoInput(trigger) {
  const d = readDrive();
  return {
    connected: !!d.refreshToken,
    online: navigator.onLine !== false,
    empty: d.refreshToken ? driveStoreEmpty() : true,
    running: driveRunning,
    checkPending: !!d.checkPending,
    dirty: d.dirty === true,
    lastSuccessAt: d.lastSuccessAt,
    now: Date.now(),
    trigger,
  };
}
// One scheduler decision. Resolves runDriveBackup's result, or null when no
// run started.
function driveAuto(trigger) {
  try {
    if (!driveHelpersOk()) return Promise.resolve(null);
    if (driveRunning) {
      driveAgain = true;
      return Promise.resolve(null);
    }
    if (!shouldAutoBackup(driveAutoInput(trigger))) return Promise.resolve(null);
  } catch {
    return Promise.resolve(null);
  }
  // This run takes every change so far: a pending debounce has nothing left to do.
  clearTimeout(driveDebounce);
  driveDebounce = 0;
  return runDriveBackup({ trigger });
}
// Called by saveStore (and loadStore's migration write) after fin_store was
// written: changes waiting (persisted), then a run 10 s after the last change.
// Only while connected (a new connection sets its own dirty flag).
function driveStoreWritten() {
  try {
    if (!driveHelpersOk() || !readDrive().refreshToken) return;
    markDriveDirty();
    clearTimeout(driveDebounce);
    driveDebounce = setTimeout(() => {
      driveDebounce = 0;
      driveAuto("change");
    }, DRIVE_DEBOUNCE_MS);
  } catch {}
}
// Called by runDriveBackup when a run ends. changed: a fin_store write came
// in during the run. Runs again now unless that change's 10 s are still
// running (its timer then starts the run).
function driveRunEnded(changed) {
  const again = driveAgain || changed;
  driveAgain = false;
  if (again && !driveDebounce) Promise.resolve().then(() => driveAuto("change"));
}
window.addEventListener("pagehide", () => driveAuto("hidden"));
window.addEventListener("online", () => {
  renderSyncBtn();
  driveAuto("change");
});
window.addEventListener("offline", () => renderSyncBtn());
window.addEventListener("drivechange", () => renderSyncBtn());

/* ---- Cloud button (spec §5.11): status + quick backup ---- */
const SYNC_CLOUD = "M12 18H7a5 5 0 0 1-.7-9.95A6 6 0 0 1 17.7 9a4 4 0 0 1 3.1 2.6";
// state → [symbol path, stroke width, aria-label]
const SYNC_LOOK = {
  ok: ["M14.6 17.4l2.3 2.3 4.6-4.8", "2.3", "Backed up"],
  pending: ["M18 21.5v-7.5M15.1 16.8 18 13.9l2.9 2.9", "2.2", "Back up now"],
  busy: ["M18 21.5v-7.5M15.1 16.8 18 13.9l2.9 2.9", "2.2", "Backing up"],
  offline: ["M14.8 14.8l6 6M20.8 14.8l-6 6", "2.2", "Backup failed — no internet"],
  problem: ["M18 13.8v4.4M18 21.2v.1", "2.4", "Backup problem"],
};
const SYNC_OFFLINE_TEXT = "No internet — will back up when you're online";
let syncShownState = ""; // what the button shows now ("" = hidden)
let syncCssOk = false; // styles.css knows #syncBtn (stale-cache guard)

// "hidden" | "ok" | "pending" | "busy" | "offline" | "problem"
function syncState(d) {
  if (!driveHelpersOk()) return "hidden";
  // Never connected (or disconnected): hidden, without reading fin_store —
  // this runs on every view change.
  const revoked = !d.refreshToken && driveMode(d) === "revoked";
  if (!d.refreshToken && !revoked) return "hidden";
  const err = d.lastError && d.lastError.kind;
  return syncButtonState({
    connected: !!d.refreshToken,
    revoked,
    lastErrorKind: err || null,
    running: driveRunning,
    online: navigator.onLine !== false,
    // changes waiting: dirty (also during the 10 s), or never backed up yet
    dirty: d.dirty === true || (!d.lastSuccessAt && !driveStoreEmpty()),
    checkPending: !!d.checkPending,
  });
}
// Re-renders the cloud button: state, icon, label, place, and the topbar's
// room for three buttons. Hidden on the chart button's pages (onBackPage).
function renderSyncBtn() {
  const btn = $("#syncBtn");
  if (!btn) return; // older cached index.html
  try { if (driveExpirePending(readDrive())) return; } catch {}
  let st = "hidden";
  try { st = syncState(readDrive()); } catch {}
  // An older cached styles.css has no place for it (it would sit on the gear).
  if (!syncCssOk) syncCssOk = getComputedStyle(btn).getPropertyValue("--sync-css").trim() === "1";
  const show = st !== "hidden" && syncCssOk && !onBackPage();
  btn.classList.toggle("hidden", !show);
  btn.classList.toggle("sync-far", currentMode === "finance"); // left of the chart button
  const sb = $("#summaryBtn");
  const bar = document.querySelector(".topbar");
  if (bar) bar.classList.toggle("three-btns", show && !!sb && !sb.classList.contains("hidden"));
  if (!show) {
    syncShownState = "";
    syncBubbleHide();
    return;
  }
  if (st === syncShownState) return; // unchanged: keep the pulse running smoothly
  syncShownState = st;
  Object.keys(SYNC_LOOK).forEach((k) => btn.classList.toggle("sync-" + k, k === st));
  const [mark, w, label] = SYNC_LOOK[st];
  btn.setAttribute("aria-label", label);
  btn.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    `<path d="${SYNC_CLOUD}"/><path class="sync-mark" d="${mark}" stroke-width="${w}"/></svg>`;
}

// The bubble under the button: 3 s, or until a tap elsewhere.
let syncBubbleTimer = 0;
function syncBubbleHide() {
  clearTimeout(syncBubbleTimer);
  syncBubbleTimer = 0;
  const b = $("#syncBubble");
  if (b) b.classList.add("hidden");
}
function syncBubble(text, sub, err) {
  const b = $("#syncBubble");
  const btn = $("#syncBtn");
  if (!b || !btn || btn.classList.contains("hidden")) return;
  b.innerHTML = escapeHtml(text) + (sub ? `<span class="sync-bubble-sub">${escapeHtml(sub)}</span>` : "");
  b.classList.toggle("err", !!err);
  b.classList.remove("hidden");
  // under the button, centred on it, kept inside the screen
  const r = btn.getBoundingClientRect();
  const w = b.offsetWidth;
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const left = Math.max(12, Math.min(r.left + r.width / 2 - w / 2, vw - 12 - w));
  b.style.top = Math.round(r.bottom + 8) + "px";
  b.style.left = Math.round(left) + "px";
  clearTimeout(syncBubbleTimer);
  syncBubbleTimer = setTimeout(syncBubbleHide, 3000);
}
document.addEventListener("pointerdown", (e) => {
  if (syncBubbleTimer && !(e.target.closest && e.target.closest("#syncBtn"))) syncBubbleHide();
}, true);

// Tap, per state: up to date → when; changes waiting / no internet / a
// problem → back up now (the connect check → its dialog); access removed →
// Settings, Backup & Restore open.
async function syncTap() {
  if (!driveHelpersOk()) return;
  const d = readDrive();
  const st = syncState(d);
  if (st === "hidden") return;
  if (driveRunning) { syncBubble("Backing up…"); return; }
  if (st === "ok") {
    syncBubble(driveStatus(d)[1], d.email || "");
    return;
  }
  if (!d.refreshToken || (d.lastError && d.lastError.kind === "revoked")) {
    syncBubbleHide();
    if (currentView !== "settings") enterSettings();
    const block = document.getElementById("backupBlock");
    if (block) {
      block.classList.remove("collapsed");
      block.scrollIntoView({ block: "start" });
    }
    return;
  }
  if (navigator.onLine === false) { syncBubble(SYNC_OFFLINE_TEXT, "", true); return; }
  if (d.checkPending) {
    if (!driveCheckOpen()) driveConnectCheck(); // the dialog opens once Drive is listed
    return;
  }
  if (driveStoreEmpty()) { syncBubble("Nothing to back up yet"); return; }
  syncBubbleHide();
  const out = await driveAuto("manual");
  if (!out || out.ok) return;
  if (out.reason === "offline") syncBubble(SYNC_OFFLINE_TEXT, "", true);
  else if (DRIVE_ERR_TEXT[out.reason]) syncBubble(DRIVE_ERR_TEXT[out.reason], "", true);
}
$("#syncBtn")?.addEventListener("click", syncTap);

$$("#catTypeSeg button").forEach((b) =>
  b.addEventListener("click", () => {
    catTypeTab = b.dataset.t;
    $$("#catTypeSeg button").forEach((x) =>
      x.classList.toggle("active", x === b)
    );
    setCatListMsg("");
    renderCatList();
  })
);

/* ---- Settings → Categories: view-only list ----
   One row per category of the selected type, straight from the saved
   settings: drag handle, icon tile, name, the sub-categories' small icon
   tiles, a tree-icon button (only when it has sub-categories) that shows or hides the
   sub-category names under the row, and a pencil that opens the Edit page.
   A drag saves the new order at once (saveCatOrder); everything else is
   edited on the Edit page. */
const PENCIL_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
const TREE_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 5h13"/><path d="M13 12h8"/><path d="M13 19h8"/><path d="M3 10a2 2 0 0 0 2 2h3"/><path d="M3 5v12a2 2 0 0 0 2 2h3"/></svg>';
// Ids of the categories whose sub-category list is open (this session only).
const catListOpen = new Set();
function setCatListMsg(text) {
  const m = $("#catListMsg");
  if (!m) return;
  m.style.color = "";
  m.textContent = text;
}
function renderCatList() {
  const box = $("#catList");
  if (!box) return; // older cached index.html
  const type = catTypeTab;
  const list = settings[type] || [];
  box.innerHTML = list
    .map((cat, i) => {
      const subs = Array.isArray(cat.subs) ? cat.subs : [];
      const minis = subs.length
        ? `<div class="cl-subs">${subs
            .map(
              (s) =>
                `<span class="cl-mini" role="img" aria-label="${escapeHtml(
                  s.name
                )}" style="background:${escapeHtml(s.color)}" title="${escapeHtml(
                  s.name
                )}">${iconSvg(subIconOf(cat, s))}</span>`
            )
            .join("")}</div>`
        : `<div class="cl-none">No sub-categories</div>`;
      const open = subs.length > 0 && catListOpen.has(cat.id);
      const toggle = subs.length
        ? `<button type="button" class="cl-toggle" aria-expanded="${open}" aria-label="${
            open ? "Hide" : "Show"
          } sub-categories of ${escapeHtml(cat.name)}">${TREE_SVG}</button>`
        : "";
      const subList = open
        ? `<div class="cl-sublist">${subs
            .map(
              (s) =>
                `<div class="cl-subrow">${subTileHTML(cat, s)}<span class="cl-subname">${escapeHtml(
                  s.name
                )}</span></div>`
            )
            .join("")}</div>`
        : "";
      return `<div class="cl-item" data-idx="${i}"><div class="cl-row">
        <button type="button" class="drag-handle cl-drag" aria-label="Reorder ${escapeHtml(cat.name)}">⠿</button>
        <span class="cl-tile" style="background:${escapeHtml(cat.color)}">${iconSvg(
          cat.icon || "tag"
        )}</span>
        <div class="cl-info"><div class="cl-name">${escapeHtml(cat.name)}</div>${minis}</div>
        ${toggle}<button type="button" class="cl-edit" aria-label="Edit ${escapeHtml(
          cat.name
        )}">${PENCIL_SVG}</button>
      </div>${subList}</div>`;
    })
    .join("");
  box.querySelectorAll(".cl-edit").forEach((b) =>
    b.addEventListener("click", () =>
      openCatEdit(type, +b.closest(".cl-item").dataset.idx)
    )
  );
  box.querySelectorAll(".cl-toggle").forEach((b) =>
    b.addEventListener("click", () => {
      const idx = +b.closest(".cl-item").dataset.idx;
      const id = list[idx] && list[idx].id;
      if (catListOpen.has(id)) catListOpen.delete(id);
      else catListOpen.add(id);
      renderCatList();
      const again = $("#catList").children[idx];
      const nb = again && again.querySelector(".cl-toggle");
      if (nb) nb.focus({ preventScroll: true }); // keep keyboard focus on the toggle
    })
  );
  const order = list.slice();
  makeDraggable(box, ".cl-item", ".cl-drag", order, () => saveCatOrder(type, order));
}
// After a drag: save the new order straight away (a tap without a move saves
// nothing). On failure the list goes back to the saved order and the block's
// message line says so.
async function saveCatOrder(type, order) {
  const saved = settings[type] || [];
  if (order.length === saved.length && order.every((c, i) => c === saved[i])) {
    renderCatList();
    return;
  }
  setCatListMsg("");
  const ok = await persistCategories(type, order);
  if (!ok) setCatListMsg("Couldn't save the new order — storage may be full.");
  renderCatList();
}
/* Save one type's category list through the same path every settings save
   uses (PUT /settings, where reconcileRenames renames existing records), then
   read the store back to confirm it landed (a second check: api() already
   throws StorageFullError when storage is full). The payload is the SAVED
   settings with only this type's list replaced — never
   buildSettingsPayload(), whose DOM drafts (currency list,
   FX markup, share language…) would commit other sections' unsaved edits.
   On failure the in-memory settings go back to the saved copy and nothing
   else changes. On success only this type's draft is resynced (other
   sections' drafts stay as typed) and the pickers, records and dashboard
   refresh. Returns true when saved. */
async function persistCategories(type, list) {
  const prev = settings;
  const payload = JSON.parse(JSON.stringify(settings));
  payload[type] = JSON.parse(JSON.stringify(list));
  const want = JSON.stringify(payload[type]);
  let ok = false;
  try {
    settings = await api("/settings", "PUT", payload);
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    ok = !!(saved && saved.settings && JSON.stringify(saved.settings[type]) === want);
  } catch {
    ok = false;
  }
  if (!ok) {
    settings = prev;
    loadStore(); // drop the unsaved in-memory changes (renamed records too)
    return false;
  }
  if (settingsDraft) settingsDraft[type] = JSON.parse(JSON.stringify(settings[type]));
  // A rename / delete can leave the Records filter holding keys that no
  // longer exist (hiding records), so a save of the shown type clears its
  // ticks. The notes search stays.
  if (type === activeType) {
    recFilter = new Set();
    recFilterOpen.clear();
  }
  populateDatalists();
  await loadRecords(); // pull renamed records so cards update immediately
  return true;
}

/* ---- Category Edit page (#view-catedit) ----
   Works on a deep copy of one category (or a blank new one); nothing is saved
   until Save. A sub-category without an icon of its own shows — and keeps
   following — the main icon; picking an icon for a sub stores it, even when
   it is the main icon. */
function openCatEdit(type, idx) {
  if (!$("#view-catedit")) return; // older cached index.html
  const list = settings[type] || [];
  const src = idx == null ? null : list[idx];
  const draft = src
    ? JSON.parse(JSON.stringify(src))
    : {
        id: "c" + uid(),
        name: "",
        color: FALLBACK[list.length % FALLBACK.length],
        icon: "tag",
        subs: [],
      };
  if (!draft.id) draft.id = "c" + uid();
  if (!draft.icon) draft.icon = "tag";
  if (!Array.isArray(draft.subs)) draft.subs = [];
  catTypeTab = type;
  catEdit = { type, isNew: !src, idx: src ? idx : -1, draft, opened: JSON.stringify(draft) };
  $("#catEditTitle").textContent = catEdit.isNew ? "New category" : "Edit category";
  $("#ceName").value = draft.name;
  $("#ceDelete").classList.toggle("hidden", catEdit.isNew);
  setCatEditMsg("");
  paintCatEditMain();
  renderCatEditSubs();
  showView("catedit");
  window.scrollTo(0, 0);
}
function setCatEditMsg(text) {
  const m = $("#ceMsg");
  if (m) m.textContent = text;
}
function paintCatEditMain() {
  const d = catEdit.draft;
  const tile = $("#ceIcon");
  tile.style.background = d.color;
  tile.innerHTML = iconSvg(d.icon);
  $("#ceColor").style.background = d.color;
}
// The categories the icon picker marks as in use: the type's other
// categories plus this draft (so its unsaved picks count too).
function catEditIconCats() {
  const list = settings[catEdit.type] || [];
  return list.filter((_, i) => i !== catEdit.idx).concat([catEdit.draft]);
}
// The per-sub controls' accessible names include the sub's name.
function catEditSubLabels(s) {
  const n = String(s.name || "").trim() || "sub-category";
  return {
    icon: "Choose icon for " + n,
    color: "Choose colour for " + n,
    del: "Remove " + n,
    drag: "Reorder " + n,
  };
}
// Records (all of them, not just the visible range) and recurring rules that
// use a SAVED category / sub name (countCategoryUse, finance-helpers.js).
function catUseCounts(type, category, sub) {
  loadStore();
  return countCategoryUse(store.records, store.settings.recurring, type, category, sub);
}
function renderCatEditSubs() {
  const d = catEdit.draft;
  const box = $("#ceSubs");
  box.innerHTML = d.subs
    .map((s, i) => {
      const lb = catEditSubLabels(s);
      return `<div class="ce-sub" data-idx="${i}">
        <button type="button" class="drag-handle ce-sub-drag" aria-label="${escapeHtml(lb.drag)}">⠿</button>
        <button type="button" class="ce-tile sm ce-sub-icon" aria-label="${escapeHtml(
          lb.icon
        )}" style="background:${escapeHtml(s.color)}">${iconSvg(subIconOf(d, s))}</button>
        <button type="button" class="color-swatch sm ce-sub-color" aria-label="${escapeHtml(
          lb.color
        )}" style="background:${escapeHtml(s.color)}"></button>
        <input type="text" class="ce-sub-name" value="${escapeHtml(
          s.name
        )}" placeholder="Sub-category name" aria-label="Sub-category name" autocomplete="off" />
        <button type="button" class="ce-sub-del" aria-label="${escapeHtml(lb.del)}">✕</button>
      </div>`;
    })
    .join("");
  box.querySelectorAll(".ce-sub").forEach((row) => {
    const s = d.subs[+row.dataset.idx];
    const tile = row.querySelector(".ce-sub-icon");
    const sw = row.querySelector(".ce-sub-color");
    const del = row.querySelector(".ce-sub-del");
    tile.addEventListener("click", () =>
      openCatIconPicker(subIconOf(d, s), (next) => {
        s.icon = next; // an explicit pick is stored, even the main icon
        tile.innerHTML = iconSvg(next);
      }, catEditIconCats())
    );
    // Fires on every live colour change: paint + draft only, nothing saved.
    sw.addEventListener("click", () =>
      openColorSheet(s.color, (hex) => {
        s.color = hex;
        sw.style.background = hex;
        tile.style.background = hex;
      })
    );
    // Editing a name or the sub list clears a stale validation message.
    row.querySelector(".ce-sub-name").addEventListener("input", (e) => {
      s.name = e.target.value;
      setCatEditMsg("");
      const lb = catEditSubLabels(s);
      tile.setAttribute("aria-label", lb.icon);
      sw.setAttribute("aria-label", lb.color);
      del.setAttribute("aria-label", lb.del);
      row.querySelector(".ce-sub-drag").setAttribute("aria-label", lb.drag);
    });
    del.addEventListener("click", () => {
      // A SAVED sub that records or rules still use asks first; one added in
      // this edit session (no saved counterpart) or an unused one goes quietly.
      const saved = catEdit && !catEdit.isNew && settings[catEdit.type] && settings[catEdit.type][catEdit.idx];
      const savedSub = saved && (saved.subs || []).find((x) => x.id === s.id);
      if (savedSub && typeof countCategoryUse === "function") {
        const n = catUseCounts(catEdit.type, saved.name, savedSub.name);
        if (n.records + n.rules > 0 && !confirm(categoryUseMessage(savedSub.name, n, true))) return;
      }
      d.subs.splice(d.subs.indexOf(s), 1);
      setCatEditMsg("");
      renderCatEditSubs();
    });
  });
  makeDraggable(box, ".ce-sub", ".ce-sub-drag", d.subs, renderCatEditSubs);
}
function catEditDirty() {
  return !!catEdit && JSON.stringify(catEdit.draft) !== catEdit.opened;
}
// True when the Edit page may be left: no unsaved changes, or the user
// agreed to drop them.
function catEditMayLeave() {
  return !catEditDirty() || confirm("Discard your changes?");
}
function leaveCatEdit() {
  if (!catEditMayLeave()) return;
  backToCatList(catEdit && !catEdit.isNew ? catEdit.idx : null);
}
// Back to Settings with the Categories block open on the same type tab,
// scrolled so the category's row (rowIdx, when given) is in view.
function backToCatList(rowIdx) {
  showView("settings"); // also drops the draft
  const block = $("#catBlock");
  if (block) block.classList.remove("collapsed");
  $$("#catTypeSeg button").forEach((b) =>
    b.classList.toggle("active", b.dataset.t === catTypeTab)
  );
  setCatListMsg("");
  renderCatList();
  if (block) block.scrollIntoView({ block: "start" });
  const list = $("#catList");
  const row = rowIdx != null && list ? list.children[rowIdx] : null;
  if (row) row.scrollIntoView({ block: "nearest" });
}
let _catEditBusy = false; // a Save / Delete is in flight
async function saveCatEdit() {
  if (!catEdit || _catEditBusy) return;
  const { type, isNew, idx, draft } = catEdit;
  const list = settings[type] || [];
  const others = list.filter((_, i) => i !== idx);
  const err =
    typeof categoryDraftError === "function" // older cached helpers: name only
      ? categoryDraftError(draft, others)
      : String(draft.name || "").trim() ? "" : "Enter a category name.";
  if (err) return setCatEditMsg(err);
  setCatEditMsg("");
  const clean = JSON.parse(JSON.stringify(draft));
  clean.name = String(clean.name).trim();
  clean.subs.forEach((s) => {
    s.name = String(s.name).trim();
  });
  const next = list.slice();
  if (isNew) next.push(clean);
  else next[idx] = clean;
  _catEditBusy = true;
  let ok = false;
  try {
    ok = await persistCategories(type, next);
  } finally {
    _catEditBusy = false;
  }
  if (!ok) return setCatEditMsg("Couldn't save — storage may be full.");
  backToCatList(isNew ? next.length - 1 : idx);
}
async function deleteCatEdit() {
  if (!catEdit || catEdit.isNew || _catEditBusy) return;
  const { type, idx } = catEdit;
  const list = settings[type] || [];
  const cat = list[idx];
  if (!cat) return;
  const msg =
    typeof countCategoryUse === "function" // older cached helpers: plain wording
      ? categoryUseMessage(cat.name, catUseCounts(type, cat.name))
      : `Delete category "${cat.name}"?`;
  if (!confirm(msg)) return;
  setCatEditMsg("");
  _catEditBusy = true;
  let ok = false;
  try {
    ok = await persistCategories(type, list.filter((_, i) => i !== idx));
  } finally {
    _catEditBusy = false;
  }
  if (!ok) return setCatEditMsg("Couldn't save — storage may be full.");
  backToCatList();
}
// New in v88: guarded so a newer app.js on an older cached index.html still boots.
const catAddBtnEl = $("#catAddBtn");
if (catAddBtnEl) catAddBtnEl.addEventListener("click", () => openCatEdit(catTypeTab, null));
const ceIconEl = $("#ceIcon");
if (ceIconEl) ceIconEl.addEventListener("click", () => {
  if (!catEdit) return;
  const d = catEdit.draft;
  openCatIconPicker(d.icon, (next) => {
    d.icon = next;
    paintCatEditMain();
    renderCatEditSubs(); // subs without their own icon follow the main one
  }, catEditIconCats());
});
const ceColorEl = $("#ceColor");
if (ceColorEl) ceColorEl.addEventListener("click", () => {
  if (!catEdit) return;
  const d = catEdit.draft;
  // Fires on every live colour change: paint + draft only, nothing saved.
  openColorSheet(d.color, (hex) => {
    d.color = hex;
    paintCatEditMain();
  });
});
const ceNameEl = $("#ceName");
if (ceNameEl) ceNameEl.addEventListener("input", () => {
  if (!catEdit) return;
  catEdit.draft.name = ceNameEl.value;
  setCatEditMsg("");
});
const ceAddSubEl = $("#ceAddSub");
if (ceAddSubEl) ceAddSubEl.addEventListener("click", () => {
  if (!catEdit) return;
  const subs = catEdit.draft.subs;
  // No icon of its own: it shows (and follows) the main icon until one is picked.
  subs.push({ id: "s" + uid(), name: "New sub", color: FALLBACK[subs.length % FALLBACK.length] });
  setCatEditMsg("");
  renderCatEditSubs();
  // Ready to type the real name over the placeholder one.
  const inp = $("#ceSubs .ce-sub:last-child .ce-sub-name");
  if (inp) {
    inp.focus();
    inp.select();
  }
});
const ceSaveEl = $("#ceSave");
if (ceSaveEl) ceSaveEl.addEventListener("click", saveCatEdit);
const ceDeleteEl = $("#ceDelete");
if (ceDeleteEl) ceDeleteEl.addEventListener("click", deleteCatEdit);
// Category icon-picker modal — reusable. The 12 ICON_GROUPS (heading + grid
// each, in order; an ICONS id missing from every group lands in Others); a dot
// marks every icon already used by a category or sub-category of `cats` (the
// caller's type's category list). Used icons stay pickable; the current icon is
// highlighted. One delegated click listener on the grid serves every open.
let catIconOnPick = null;
function openCatIconPicker(currentIconId, onPick, cats) {
  const m = document.getElementById("catIconModal");
  const grid = document.getElementById("catIconGrid");
  if (!m || !grid) return;
  const used = typeof iconsInUse === "function" ? iconsInUse(cats || []) : [];
  const grouped = new Set(ICON_GROUPS.flatMap((g) => g.ids));
  const groups = ICON_GROUPS.map((g) => ({
    name: g.name,
    ids: g.name === "Others" ? g.ids.concat(ICON_IDS.filter((id) => !grouped.has(id))) : g.ids,
  }));
  const group = (title, ids) =>
    '<div class="icon-group-title">' + title + '</div>' +
    '<div class="icon-group">' +
    ids.map((id) => {
      const isUsed = used.includes(id);
      return '<button type="button" data-id="' + id + '" aria-label="' + id.replace(/-/g, " ") + (isUsed ? " (already in use)" : "") +
        '" class="' + (id === currentIconId ? "active" : "") + (isUsed ? " used" : "") + '">' +
        iconSvg(id) +
      '</button>';
    }).join("") +
    '</div>';
  grid.innerHTML = groups.map((g) => group(escapeHtml(g.name), g.ids)).join("");
  catIconOnPick = onPick;
  const note = document.getElementById("catIconNote");
  if (note) note.classList.toggle("hidden", !used.length);
  m.classList.remove("hidden");
  document.body.classList.add("modal-open");
  // After un-hiding (a hidden grid ignores scrollTop): top, then centre the current icon.
  // Only the grid scrolls (scrollTop, not scrollIntoView, so the page behind stays put).
  grid.scrollTop = 0;
  const cur = grid.querySelector("button.active");
  if (cur) {
    const g = grid.getBoundingClientRect();
    const t = cur.getBoundingClientRect();
    grid.scrollTop += t.top - g.top - (grid.clientHeight - t.height) / 2;
  }
}
document.getElementById("catIconGrid")?.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-id]");
  if (!b) return;
  const pick = catIconOnPick;
  catIconOnPick = null;
  if (pick) pick(b.dataset.id);
  closeCatIconPicker();
});
function closeCatIconPicker() {
  const m = document.getElementById("catIconModal");
  if (m) m.classList.add("hidden");
  if (!document.querySelector(".modal-overlay:not(.hidden)"))
    document.body.classList.remove("modal-open");
}
document.getElementById("catIconClose")?.addEventListener("click", closeCatIconPicker);
document.getElementById("catIconModal")?.addEventListener("click", (e) => {
  if (e.target.id === "catIconModal") closeCatIconPicker();
});

// Colour sheet — reusable. `currentColor` is ringed (on its preset, or on the
// "+" circle when it isn't one); picking a preset calls onPick(hex) and closes
// the sheet. The system picker behind the "+" applies live: WebKit fires
// `change` every time a colour is chosen (not only when the picker is
// dismissed, and iOS has no event for that), so `input` and `change` are
// treated alike — each calls onPick(hex) and repaints the "+" as the selected
// custom colour, and neither closes the sheet. Only a preset, the ✕ or the
// backdrop closes it. The "+" is a <label> around a visually-hidden colour
// input so iOS opens the system picker from a real tap.
let _colorSheetToken = 0; // each open owns its own handlers; reopening voids the old ones
function openColorSheet(currentColor, onPick) {
  const m = document.getElementById("colorSheetModal");
  const grid = document.getElementById("colorSheetGrid");
  if (!m || !grid) return;
  const presets = typeof COLOR_PRESETS !== "undefined" ? COLOR_PRESETS : [];
  const cur = String(currentColor || "").toLowerCase();
  const isPreset = presets.includes(cur);
  const hex6 = /^#[0-9a-f]{6}$/.test(cur);
  const token = ++_colorSheetToken;
  const pick = (hex) => {
    closeColorSheet();
    onPick(hex);
  };
  grid.innerHTML = "";
  presets.forEach((c) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "color-dot" + (c === cur ? " sel" : "");
    b.style.background = c;
    b.setAttribute("aria-label", c);
    b.setAttribute("aria-pressed", c === cur ? "true" : "false");
    b.addEventListener("click", () => pick(c));
    grid.appendChild(b);
  });
  const plus = document.createElement("label");
  plus.className = "color-dot plus" + (!isPreset && hex6 ? " sel custom" : "");
  if (!isPreset && hex6) plus.style.background = cur;
  plus.setAttribute("aria-label", "Other colour");
  plus.innerHTML =
    '<span aria-hidden="true">+</span>' +
    '<input type="color" class="visually-hidden" value="' + (hex6 ? cur : "#7c5cff") + '" />';
  const inp = plus.querySelector("input");
  const applyCustom = () => {
    if (token !== _colorSheetToken) return;
    grid.querySelectorAll("button.color-dot.sel").forEach((b) => {
      b.classList.remove("sel");
      b.setAttribute("aria-pressed", "false");
    });
    plus.classList.add("sel", "custom");
    plus.style.background = inp.value;
    onPick(inp.value);
  };
  inp.addEventListener("input", applyCustom);
  inp.addEventListener("change", applyCustom);
  grid.appendChild(plus);
  m.classList.remove("hidden");
  document.body.classList.add("modal-open");
}
function closeColorSheet() {
  const m = document.getElementById("colorSheetModal");
  if (m) m.classList.add("hidden");
  // Release the page-scroll lock only when no other modal is still showing
  // (the sheet opens on top of the Add Record modal).
  if (!document.querySelector(".modal-overlay:not(.hidden)"))
    document.body.classList.remove("modal-open");
}
document.getElementById("colorSheetClose")?.addEventListener("click", closeColorSheet);
document.getElementById("colorSheetModal")?.addEventListener("click", (e) => {
  if (e.target.id === "colorSheetModal") closeColorSheet();
});

$("#saveUserName")?.addEventListener("click", async () => {
  const msg = $("#userNameMsg");
  if (msg) msg.textContent = "";
  const name = ($("#setUserName").value || "").trim();
  try {
    await api("/account", "PUT", { displayName: name || "Me" });
    if (msg) {
      msg.style.color = "var(--in)";
      msg.textContent = "Saved.";
    }
  } catch (err) {
    if (showSaveError(err)) return; // storage full: the top banner, no "Saved."
    if (msg) {
      msg.style.color = "";
      msg.textContent = err.message;
    }
  }
});
$("#saveDebtShareLanguage")?.addEventListener("click", async () => {
  const msg = $("#debtShareLanguageMsg");
  if (msg) msg.textContent = "";
  try {
    settings = await api("/settings", "PUT", buildSettingsPayload());
    syncDraftsFromSettings();
    if ($("#setDebtShareLanguage")) {
      $("#setDebtShareLanguage").value = settings.debtShareLanguage || "en";
    }
    if (msg) {
      msg.style.color = "var(--in)";
      msg.textContent = "Saved.";
    }
  } catch (err) {
    if (showSaveError(err)) return; // storage full: the top banner, no "Saved."
    if (msg) {
      msg.style.color = "";
      msg.textContent = err.message;
    }
  }
});
$("#saveFxMarkup")?.addEventListener("click", async () => {
  const msg = $("#fxMarkupMsg");
  if (msg) msg.textContent = "";
  try {
    settings = await api("/settings", "PUT", buildSettingsPayload());
    syncDraftsFromSettings();
    if ($("#setFxMarkup")) $("#setFxMarkup").value = settings.fxMarkupPct || 0;
    if (msg) {
      msg.style.color = "var(--in)";
      msg.textContent = (settings.fxMarkupPct || 0) > 0
        ? "Markup set to " + settings.fxMarkupPct + "% — applied to all new conversions."
        : "Markup off.";
    }
  } catch (err) {
    if (showSaveError(err)) return; // storage full: the top banner
    if (msg) { msg.style.color = ""; msg.textContent = err.message; }
  }
});
$("#saveDefCurrency").addEventListener("click", async () => {
  $("#defCurrencyMsg").textContent = "";
  loadStore();
  const prevDef = defCur();
  try {
    settings = await api("/settings", "PUT", buildSettingsPayload(true));
    syncDraftsFromSettings();
    fillCurrencySelects();
    renderCurManager();
    refresh();
    $("#defCurrencyMsg").style.color = "var(--in)";
    $("#defCurrencyMsg").textContent =
      "Default currency set to " + settings.defaultCurrency + ".";
    afterCurrencySave(prevDef);
  } catch (err) {
    if (showSaveError(err)) return; // storage full: the top banner
    $("#defCurrencyMsg").style.color = "";
    $("#defCurrencyMsg").textContent = err.message;
  }
});

/* ---- Default-currency change: convert old items (notice, prompt, run) ----
   Items not in the default (amountInDefault → null) are left out of every
   total. Settings → Currencies shows a notice with a Convert button while any
   exist; changing the default offers to convert them straight away. */
// "12 records and 3 debts" — singular/plural per part, a zero part omitted.
function ncCountPhrase(nRec, nDebt) {
  const parts = [];
  if (nRec > 0) parts.push(nRec + (nRec === 1 ? " record" : " records"));
  if (nDebt > 0) parts.push(nDebt + (nDebt === 1 ? " debt" : " debts"));
  return parts.join(" and ");
}
function notCountedCounts() {
  loadStore();
  const def = defCur();
  return {
    records: countNotCounted(store.records, def),
    debts: countNotCounted(store.debts, def),
  };
}
function renderConvertNotice() {
  const box = document.getElementById("convertNotice");
  if (!box) return;
  const c = notCountedCounts();
  const n = c.records + c.debts;
  $("#convertNoticeText").textContent = !(n > 0) ? "" : n === 1
    ? ncCountPhrase(c.records, c.debts) + " isn't in " + defCur() +
      ", so it's left out of totals."
    : ncCountPhrase(c.records, c.debts) + " aren't in " + defCur() +
      ", so they're left out of totals.";
  $("#convertNoticeBody").classList.toggle("hidden", !(n > 0));
  // The message line outlives the count: a success message shows at 0.
  box.classList.toggle("hidden", !(n > 0) && !$("#convertMsg").textContent);
}
function setConvertMsg(text, ok) {
  $("#convertMsg").style.color = ok ? "var(--in)" : "";
  $("#convertMsg").textContent = text;
  renderConvertNotice();
}
// DebtTrakr screen that is showing — or that Settings will return to.
function rerenderDebtViews() {
  if (currentMode !== "debt") return;
  const v = currentView === "settings" ? prevView : currentView;
  if (v === "dashboard") renderDebtDashboard();
  else if (v === "person-history" && _currentHistoryPersonId)
    renderPersonHistory(_currentHistoryPersonId);
  else if (v === "debt-records") renderDebtRecords();
}
// Called after either Save that can change the default currency succeeds.
function afterCurrencySave(prevDef) {
  $("#convertMsg").textContent = "";
  renderConvertNotice();
  if (defCur() === prevDef) return;
  rerenderDebtViews();
  const c = notCountedCounts();
  if (c.records + c.debts > 0) openConvertModal(c);
}
function openConvertModal(c) {
  const def = defCur();
  const phrase = ncCountPhrase(c.records, c.debts);
  $("#convertTitle").textContent = "Convert old records to " + def + "?";
  // Records convert at their own dates' rates, debts at today's (so settled
  // debt cycles stay settled) — the prompt says so.
  const rule = " Records use each record's own date's exchange rate; debts" +
    " use today's rate. This needs internet.";
  $("#convertBody").textContent = c.records + c.debts === 1
    ? phrase + " is in another currency. Convert it?" + rule +
      " If you skip, it's left out of totals until you convert it in" +
      " Settings → Currencies."
    : phrase + " are in other currencies. Convert them?" + rule +
      " If you skip, they're left out of totals until you convert them in" +
      " Settings → Currencies.";
  $("#convertModalMsg").textContent = "";
  $("#convertModal").classList.remove("hidden");
  document.body.classList.add("modal-open");
}
function closeConvertModal() {
  $("#convertModal").classList.add("hidden");
  syncModalLock();
}
// Shared by the modal's Convert and the notice's Convert now. All or
// nothing: every rate must arrive before anything is written.
let _converting = false;
// "Couldn't get exchange rates for 3 records (e.g. 5 Jan 2025 · 1,000 THB). …"
// The example is the oldest failed item, in its own amount and currency.
function convertFailedMsg(failedItems) {
  const n = failedItems.length;
  const oldest = failedItems.slice().sort((a, b) =>
    (a.date || "") < (b.date || "") ? -1 : (a.date || "") > (b.date || "") ? 1
      : (a.createdAt || 0) - (b.createdAt || 0))[0];
  const eg = oldest
    ? " (e.g. " + (oldest.date ? formatDate(oldest.date) + " · " : "") +
      fmt(oldest.amount) + " " + (oldest.currency || "") + ")"
    : "";
  return "Couldn't get exchange rates for " + n + (n === 1 ? " record" : " records") +
    eg + ". Check your connection, or edit those records and try again.";
}
// A failed run writes nothing: the message goes on the notice line, and on
// the modal too while that prompt is still this run's (same default).
function showConvertError(msg, def) {
  setConvertMsg(msg, false);
  loadStore();
  if (defCur() === def && !$("#convertModal").classList.contains("hidden")) {
    $("#convertModalMsg").style.color = "";
    $("#convertModalMsg").textContent = msg;
  }
}
async function runConversion(btn) {
  if (_converting) return;
  _converting = true;
  // The two currency Saves are locked too: a default change mid-run would
  // make this run write conversions into the wrong currency.
  const btns = [$("#convertNowBtn"), $("#convertGo"), $("#saveDefCurrency"), $("#saveCurrencies")];
  const label = btn.textContent;
  btns.forEach((b) => { b.disabled = true; });
  $("#convertModalMsg").textContent = "";
  setConvertMsg("");
  try {
    loadStore();
    const def = defCur();
    const recs = store.records.filter((r) => amountInDefault(r, def) === null);
    const allDebts = store.debts; // this load's objects (store is reloaded below)
    const debts = allDebts.filter((d) => amountInDefault(d, def) === null);
    const list = recs.concat(debts);
    if (!list.length) { closeConvertModal(); return; }
    // Snapshot before the (slow) fetch: anything edited meanwhile is skipped.
    const snap = new Map(list.map((it) => [it, JSON.stringify(it)]));
    const isRec = new Set(recs);
    btn.textContent = "Converting… 0 / " + list.length;
    // Records convert at each one's own date's rate (planReconversion);
    // debts at today's rate with exact cycle closure (planDebtReconversion,
    // which reads the whole debt list to see each person's cycles). One
    // de-duplicated getRate is shared, so each date:from:to is fetched once;
    // the planners run one after the other (at most 6 requests in flight),
    // and both always run so a failure names every blocked item.
    const sharedGetRate = dedupeGetRate(getRate);
    const markupPct = store.settings.fxMarkupPct || 0;
    const today = todayStr();
    let recDone = 0, debtDone = 0;
    const showProgress = () => {
      btn.textContent = "Converting… " + (recDone + debtDone) + " / " + list.length;
    };
    const recPlan = await planReconversion(recs, def, {
      getRate: sharedGetRate, markupPct, today,
      onProgress: (done) => { recDone = done; showProgress(); },
    });
    const debtPlan = await planDebtReconversion(allDebts, def, {
      getRate: sharedGetRate, markupPct, today,
      onProgress: (done) => { debtDone = done; showProgress(); },
    });
    if (!recPlan.ok || !debtPlan.ok) {
      const failedItems = (recPlan.ok ? [] : recPlan.failedItems)
        .concat(debtPlan.ok ? [] : debtPlan.failedItems);
      const msg = convertFailedMsg(failedItems);
      showConvertError(msg, def);
      return;
    }
    // Write into a freshly loaded store (the fetch took time), matching each
    // planned item by id; one save for the whole run.
    loadStore();
    if (defCur() !== def) {
      // Backstop (the Saves are locked during a run): never write
      // conversions into a default that is no longer current.
      setConvertMsg("Your default currency changed while converting, so" +
        " nothing was converted. Tap Convert now to try again.", false);
      return;
    }
    const freshRec = new Map(store.records.map((r) => [r.id, r]));
    const freshDebt = new Map(store.debts.map((d) => [d.id, d]));
    let nRec = 0, nDebt = 0;
    for (const { item, fields } of recPlan.updates.concat(debtPlan.updates)) {
      const rec = isRec.has(item);
      const target = (rec ? freshRec : freshDebt).get(item.id);
      // Deleted or edited while the rates were fetched → left alone; it
      // stays in the notice's count if it is still not counted.
      if (!target || JSON.stringify(target) !== snap.get(item)) continue;
      clearConversionFields(target);
      Object.assign(target, fields);
      if (rec) nRec++; else nDebt++;
    }
    if (nRec + nDebt > 0 && !saveStore()) {
      loadStore(); // drop the unsaved in-memory changes
      showConvertError("Couldn't save — your phone's storage may be full." +
        " Nothing was converted.", def);
      return;
    }
    closeConvertModal();
    await loadRecords(); // MuniTrakr: fresh records + refresh()
    rerenderDebtViews();
    if (nRec + nDebt > 0)
      setConvertMsg("Converted " + ncCountPhrase(nRec, nDebt) + " to " + def + ".", true);
    else renderConvertNotice();
  } finally {
    btn.textContent = label;
    btns.forEach((b) => { b.disabled = false; });
    _converting = false;
  }
}
// New in v86: guarded so a newer app.js on an older cached index.html still boots.
const convertNowBtnEl = $("#convertNowBtn");
if (convertNowBtnEl) convertNowBtnEl.addEventListener("click", (e) => runConversion(e.currentTarget));
const convertGoEl = $("#convertGo");
if (convertGoEl) convertGoEl.addEventListener("click", (e) => runConversion(e.currentTarget));
const convertNotNowEl = $("#convertNotNow");
if (convertNotNowEl) convertNotNowEl.addEventListener("click", closeConvertModal);
const convertCloseEl = $("#convertClose");
if (convertCloseEl) convertCloseEl.addEventListener("click", closeConvertModal);
const convertModalEl = $("#convertModal");
if (convertModalEl) convertModalEl.addEventListener("click", (e) => {
  if (e.target.id === "convertModal") closeConvertModal();
});
/* ---------------- Boot ---------------- */
// --topbar-h = the fixed top bar's height, so the sticky day labels pin
// flush under it (styles.css falls back to its 72px + safe-area estimate).
// A new height also rebuilds the day-label observer (see observeDayLabels).
function syncTopbarHeight() {
  const bar = document.querySelector(".topbar");
  if (!bar) return;
  const h = bar.getBoundingClientRect().height;
  document.documentElement.style.setProperty("--topbar-h", h + "px");
  if (h === dayLblBarH || typeof IntersectionObserver !== "function") return;
  dayLblBarH = h;
  if (dayLblObserver) dayLblObserver.disconnect();
  dayLblObserver = new IntersectionObserver(onDayLabels, {
    // 0 too: with [1] alone Chromium reports no change when a pushed-off
    // label goes from partly visible to fully out, so it would stay pinned
    threshold: [0, 1],
    rootMargin: "-" + (h + 1) + "px 0px 0px 0px",
  });
  observeDayLabels();
}
(async function boot() {
  loadStore();
  await enterApp();
  syncTopbarHeight();
  const bar = document.querySelector(".topbar");
  // border-box: the safe-area padding (rotation) changes the height too
  if (bar && typeof ResizeObserver === "function")
    new ResizeObserver(syncTopbarHeight).observe(bar, { box: "border-box" });
  else window.addEventListener("resize", syncTopbarHeight);
  driveOnLaunch(); // Google Drive: finish a connect / resume the connect check
})();

/* Register service worker; auto-apply updates so new versions show up. */
if ("serviceWorker" in navigator) {
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  });
  window.addEventListener("load", () =>
    navigator.serviceWorker
      .register("./sw.js")
      .then((reg) => {
        reg.addEventListener("updatefound", () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener("statechange", () => {
            if (nw.state === "installed" && navigator.serviceWorker.controller)
              nw.postMessage("skipWaiting");
          });
        });
      })
      .catch(() => {})
  );
}

/* ---- Check for updates (same-origin PWA self-update) ---- */
$("#appVer").textContent = "MuniTrakr " + APP_VERSION;
// Rollout gate (spec §5.9): 5 taps on the version line within 3 s unlock the
// Google Drive part on this device; 5 more lock it again (only while not
// connected). The flag has its own key — never in fin_store or a backup.
let appVerTaps = [];
$("#appVer").addEventListener("click", () => {
  const now = Date.now();
  appVerTaps = appVerTaps.filter((t) => now - t <= 3000);
  appVerTaps.push(now);
  if (appVerTaps.length < 5) return;
  appVerTaps = [];
  if (!driveHelpersOk()) return;
  const m = $("#updateMsg");
  try {
    if (driveUnlocked()) {
      const mode = driveMode(readDrive());
      if (mode === "connected" || mode === "connecting" || mode === "revoked") {
        m.style.color = "";
        m.textContent = "Disconnect Google Drive first to lock it again.";
        return;
      }
      localStorage.removeItem(DRIVE_UNLOCK_KEY);
      m.style.color = "var(--muted)";
      m.textContent = "Google Drive backup locked on this device.";
    } else {
      localStorage.setItem(DRIVE_UNLOCK_KEY, JSON.stringify({ driveUnlocked: true }));
      m.style.color = "var(--in)";
      m.textContent = "Google Drive backup unlocked on this device.";
    }
  } catch {
    return;
  }
  renderDriveSection();
  driveRefreshConfig();
});
$("#checkUpdateBtn").addEventListener("click", async () => {
  const m = $("#updateMsg");
  m.style.color = "";
  m.textContent = "Checking…";
  if (!("serviceWorker" in navigator)) {
    m.textContent = "Updates aren't supported in this browser.";
    return;
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) {
      // not installed yet — just pull the freshest files
      m.textContent = "Loading the latest version…";
      setTimeout(() => location.reload(), 500);
      return;
    }
    await reg.update();
    setTimeout(() => {
      if (reg.waiting) {
        reg.waiting.postMessage("skipWaiting"); // → controllerchange → reload
        m.textContent = "Updating to the new version…";
      } else if (reg.installing) {
        m.textContent = "Downloading update…";
      } else {
        m.style.color = "var(--in)";
        m.textContent =
          "You're on the latest version (" + APP_VERSION + ").";
      }
    }, 1500);
  } catch (err) {
    m.textContent = "Couldn't check for updates: " + err.message;
  }
});

/* ---- Collapsible settings sections ---- */
(function setupCollapsibleSettings() {
  const CHEV =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
  $$("#view-settings .settings-block").forEach((block) => {
    const title = block.querySelector(".block-title");
    if (!title || title.querySelector(".block-chevron")) return;
    const ch = document.createElement("span");
    ch.className = "block-chevron";
    ch.innerHTML = CHEV;
    title.appendChild(ch);
    block.classList.add("collapsed"); // all sections collapsed by default
    title.addEventListener("click", () =>
      block.classList.toggle("collapsed")
    );
  });
})();

/* ================================================================
   Recurring rules — UI (Task 10–14)
   ================================================================ */

function todayStr() {
  return ymd(new Date());
}

function cadenceSummary(c) {
  if (!c) return "—";
  if (c.kind === "daily") return "Daily";
  if (c.kind === "weekly") return "Weekly · " + ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][c.weekday];
  if (c.kind === "monthly") return "Monthly · day " + c.dayOfMonth;
  if (c.kind === "yearly") {
    const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    return "Yearly · " + months[(c.month||1)-1] + " " + c.day;
  }
  return c.kind;
}

function nextOccurrenceLabel(rule) {
  if (rule.paused) return "Paused";
  // Probe forward from today: clone rule with lastGeneratedDate = today, compute over the next ~13 months.
  const today = todayStr();
  const clone = JSON.parse(JSON.stringify(rule));
  clone.lastGeneratedDate = today;
  // Compute the date one year + 1 month from today as upper bound.
  const tdate = new Date();
  tdate.setMonth(tdate.getMonth() + 13);
  const horizon = ymd(tdate);
  const occ = computeOccurrences(clone, horizon);
  return occ[0] || "—";
}

/* ---- Settings list render ---- */
function renderRecurringSection() {
  const root = document.getElementById("recurringList");
  if (!root) return;
  loadStore();
  root.innerHTML = "";
  const rules = store.settings.recurring || [];
  if (!rules.length) {
    root.innerHTML = '<div class="recurring-empty">No recurring rules yet. Tap "+ Add rule" to create one.</div>';
    return;
  }
  for (const rule of rules) {
    const row = document.createElement("div");
    row.className = "recurring-row" + (rule.paused ? " paused" : "");
    row.dataset.ruleId = rule.id;
    const PAUSE_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg>';
    const PLAY_SVG  = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M8 5.2v13.6c0 .8.9 1.3 1.6.9l10.5-6.8c.7-.4.7-1.4 0-1.8L9.6 4.3c-.7-.4-1.6.1-1.6.9z"/></svg>';
    row.innerHTML =
      '<div class="rr-body">' +
        '<div class="rr-title">' + escapeHtml(rule.category || "(no category)") + ' · ' + escapeHtml(cadenceSummary(rule.cadence)) + '</div>' +
        '<div class="rr-meta">' + fmt(rule.amount, rule.currency) + ' · ' + (rule.autoConfirm ? "Auto-confirm ON" : "Confirm each") + ' · Next: ' + escapeHtml(nextOccurrenceLabel(rule)) + '</div>' +
      '</div>' +
      '<div class="rr-actions">' +
        '<button type="button" class="rr-icon-btn rr-pause" title="' + (rule.paused ? "Resume" : "Pause") + '" aria-label="' + (rule.paused ? "Resume" : "Pause") + '">' + (rule.paused ? PLAY_SVG : PAUSE_SVG) + '</button>' +
      '</div>';
    row.querySelector(".rr-pause").addEventListener("click", (e) => {
      e.stopPropagation();
      togglePauseRule(rule.id);
    });
    row.addEventListener("click", () => openRuleEditor(rule.id));
    root.appendChild(row);
  }
}

// A quick double tap on pause / resume must not pause-then-resume (resuming
// skips the occurrences that fell due while paused): a second toggle of the
// SAME rule within 600 ms of the last one that saved is ignored. A toggle
// whose write failed (storage full) doesn't count: a retry runs at once.
const PAUSE_REPEAT_MS = 600;
const _pauseToggledAt = new Map(); // ruleId → Date.now() of its last saved toggle
function togglePauseRule(ruleId) {
  const now = Date.now();
  if (now - (_pauseToggledAt.get(ruleId) || 0) < PAUSE_REPEAT_MS) return;
  loadStore();
  const rule = store.settings.recurring.find((r) => r.id === ruleId);
  if (!rule) return;
  if (rule.paused) {
    unpauseRule(rule, todayStr());
  } else {
    rule.paused = true;
    rule.updatedAt = new Date().toISOString();
  }
  // Storage full: banner, rule unchanged — redrawn either way.
  if (commitOrShow()) _pauseToggledAt.set(ruleId, now);
  renderRecurringSection();
}

/* ---- Rule editor modal (Task 11) ---- */
function newRuleDraft() {
  return {
    id: "rule_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
    type: activeType || "expense",
    category: "", subcategory: "", amount: 0,
    currency: store.settings.defaultCurrency,
    notes: "",
    cadence: { kind: "daily" },
    startDate: todayStr(),
    occurrenceCount: 0, autoConfirm: true, paused: false,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}

function setSeg(segId, value) {
  const root = document.getElementById(segId);
  if (!root) return;
  for (const b of root.querySelectorAll("button")) {
    b.classList.toggle("seg-on", b.dataset.v === String(value));
    b.classList.toggle("active", b.dataset.v === String(value));
  }
}
function wireSeg(segId, onChange) {
  const root = document.getElementById(segId);
  if (!root) return;
  for (const b of root.querySelectorAll("button")) {
    b.onclick = () => {
      for (const x of root.querySelectorAll("button")) {
        const on = x === b;
        x.classList.toggle("seg-on", on);
        x.classList.toggle("active", on);
      }
      onChange(b.dataset.v);
    };
  }
}

function showCadenceSub(kind) {
  document.getElementById("ruleWeeklyWrap").classList.toggle("hidden", kind !== "weekly");
  document.getElementById("ruleMonthlyWrap").classList.toggle("hidden", kind !== "monthly");
  document.getElementById("ruleYearlyWrap").classList.toggle("hidden", kind !== "yearly");
}
function showEndSub(kind) {
  document.getElementById("ruleEndDateWrap").classList.toggle("hidden", kind !== "date");
  document.getElementById("ruleEndCountWrap").classList.toggle("hidden", kind !== "count");
}

// Rule-modal Category/Sub pickers — same UX as the Add Record modal (icons,
// dropdown menus, sub-field hides when category has no subs). The rule object
// is mutated as the user picks.
function populateRuleCategorySelects(rule) {
  ruleBuildCatMenu(rule);
  // If existing rule.category is no longer valid after a type-switch, clear it.
  const cats = (rule.type === "expense" ? store.settings.expense : store.settings.investment) || [];
  if (rule.category && !cats.find((c) => c.name === rule.category)) rule.category = "";
  // ruleSetCategory resets the sub (ruleSetSub(rule, "")), so remember the
  // rule's own sub first and put it back when it still exists under that
  // category (otherwise the editor would show "None" yet save a stale sub).
  const sub = rule.subcategory || "";
  ruleSetCategory(rule, rule.category || "");
  const cat = rule.category ? cats.find((c) => c.name === rule.category) : null;
  if (cat && sub && (cat.subs || []).some((s) => s.name === sub)) ruleSetSub(rule, sub);
}

function ruleBuildCatMenu(rule) {
  const menu = document.getElementById("rulCatPickMenu");
  if (!menu) return;
  const cats = (rule.type === "expense" ? store.settings.expense : store.settings.investment) || [];
  menu.innerHTML = cats.map((c) =>
    `<button type="button" class="picker-opt" data-name="${escapeHtml(c.name)}">
       <span class="pick-ico" style="background:${c.color}">${iconSvg(c.icon || "tag")}</span>
       <span>${escapeHtml(c.name)}</span>
     </button>`
  ).join("");
  menu.querySelectorAll(".picker-opt").forEach((b) => {
    b.addEventListener("click", () => {
      ruleSetCategory(rule, b.dataset.name);
      menu.classList.add("hidden");
    });
  });
}

function ruleSetCategory(rule, name) {
  rule.category = name || "";
  document.getElementById("ruleCategory").value = rule.category;
  const cats = (rule.type === "expense" ? store.settings.expense : store.settings.investment) || [];
  const c = name ? cats.find((x) => x.name === name) : null;
  const val = document.getElementById("rulCatPickVal");
  if (c) {
    val.classList.remove("placeholder");
    val.innerHTML =
      `<span class="pick-ico" style="background:${c.color}">${iconSvg(c.icon || "tag")}</span>` +
      `<span>${escapeHtml(c.name)}</span>`;
  } else {
    val.classList.add("placeholder");
    val.textContent = "Select a category";
  }
  // Reset & rebuild sub menu / show-hide field
  ruleSetSub(rule, "");
  ruleBuildSubMenu(rule, name);
}

function ruleBuildSubMenu(rule, catName) {
  const cats = (rule.type === "expense" ? store.settings.expense : store.settings.investment) || [];
  const c = catName ? cats.find((x) => x.name === catName) : null;
  const subs = c ? (c.subs || []) : [];
  const field = document.getElementById("rulSubField");
  const menu = document.getElementById("rulSubPickMenu");
  if (!field || !menu) return;
  if (!subs.length) {
    field.classList.add("hidden");
    menu.innerHTML = "";
    return;
  }
  field.classList.remove("hidden");
  menu.innerHTML =
    `<button type="button" class="picker-opt" data-name="">
       <span class="pick-dot" style="background:#3a4152"></span><span>None</span>
     </button>` +
    subs.map((s) =>
      `<button type="button" class="picker-opt" data-name="${escapeHtml(s.name)}">
         ${subTileHTML(c, s)}<span>${escapeHtml(s.name)}</span>
       </button>`
    ).join("");
  menu.querySelectorAll(".picker-opt").forEach((b) => {
    b.addEventListener("click", () => {
      ruleSetSub(rule, b.dataset.name);
      menu.classList.add("hidden");
    });
  });
}

function ruleSetSub(rule, name) {
  rule.subcategory = name || "";
  document.getElementById("ruleSubcategory").value = rule.subcategory;
  const cats = (rule.type === "expense" ? store.settings.expense : store.settings.investment) || [];
  const c = rule.category ? cats.find((x) => x.name === rule.category) : null;
  const s = c && name ? (c.subs || []).find((x) => x.name === name) : null;
  const val = document.getElementById("rulSubPickVal");
  if (!val) return;
  if (s) {
    val.innerHTML = `${subTileHTML(c, s)}<span>${escapeHtml(s.name)}</span>`;
  } else {
    val.textContent = "None";
  }
}

function populateRuleCurrency(rule) {
  const sel = document.getElementById("ruleCurrency");
  sel.innerHTML = currencyChoices(store.settings.currencies || [], rule.currency).map((c) => `<option value="${c}">${c}</option>`).join("");
  sel.value = rule.currency || store.settings.defaultCurrency;
  sel.onchange = () => { rule.currency = sel.value; };
}

function populateYearMonthSelect(selId) {
  const sel = document.getElementById(selId);
  if (!sel || sel.options.length) return;
  const names = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  sel.innerHTML = names.map((n, i) => `<option value="${i + 1}">${n}</option>`).join("");
}

function openRuleEditor(ruleId) {
  loadStore();
  const isNew = !ruleId;
  const existing = !isNew ? store.settings.recurring.find((r) => r.id === ruleId) : null;
  if (!isNew && !existing) return;
  const rule = isNew ? newRuleDraft() : JSON.parse(JSON.stringify(existing));

  const $m = document.getElementById("ruleModal");
  if (!$m) return;
  document.getElementById("ruleModalTitle").textContent = isNew ? "New recurring rule" : "Edit recurring rule";
  document.getElementById("ruleDelete").classList.toggle("hidden", isNew);

  setSeg("ruleType", rule.type);
  populateRuleCategorySelects(rule);
  // Show empty for new rules or any non-positive amount — the placeholder
  // ("0.00") communicates the format without misleading the user that the
  // field is pre-filled with a real value.
  document.getElementById("ruleAmount").value = rule.amount > 0 ? rule.amount : "";
  document.getElementById("ruleNotes").value = rule.notes || "";
  populateRuleCurrency(rule);

  setSeg("ruleCadence", rule.cadence?.kind || "daily");
  showCadenceSub(rule.cadence?.kind || "daily");
  document.getElementById("ruleWeekday").value = rule.cadence?.weekday ?? 1;
  document.getElementById("ruleDayOfMonth").value = rule.cadence?.dayOfMonth ?? 1;
  populateYearMonthSelect("ruleYearMonth");
  document.getElementById("ruleYearMonth").value = rule.cadence?.month ?? 1;
  document.getElementById("ruleYearDay").value = rule.cadence?.day ?? 1;

  document.getElementById("ruleStartDate").value = rule.startDate || todayStr();

  const endKind = rule.endDate ? "date" : (rule.maxOccurrences != null ? "count" : "none");
  setSeg("ruleEnd", endKind);
  showEndSub(endKind);
  document.getElementById("ruleEndDate").value = rule.endDate || "";
  document.getElementById("ruleEndCount").value = rule.maxOccurrences ?? 12;

  document.getElementById("ruleAutoConfirm").checked = rule.autoConfirm !== false;

  wireSeg("ruleType", (v) => { rule.type = v; populateRuleCategorySelects(rule); });
  wireSeg("ruleCadence", (v) => { rule.cadence = { ...(rule.cadence||{}), kind: v }; showCadenceSub(v); });
  wireSeg("ruleEnd", (v) => showEndSub(v));

  const errEl = document.getElementById("ruleError");
  if (errEl) errEl.textContent = "";

  $m.classList.remove("hidden");
  document.body.classList.add("modal-open");

  document.getElementById("ruleModalClose").onclick = closeRuleModal;
  const ruleSaveBtn = document.getElementById("ruleSave");
  ruleSaveBtn.onclick = () => runSave(ruleSaveBtn, () => saveRuleFromModal(rule, isNew));
  document.getElementById("ruleDelete").onclick = () => deleteRuleFromModal(rule);
}

function closeRuleModal() {
  const $m = document.getElementById("ruleModal");
  if ($m) $m.classList.add("hidden");
  document.body.classList.remove("modal-open");
}

async function saveRuleFromModal(draft, isNew) {
  // Collect form values into the draft FIRST.
  draft.category = document.getElementById("ruleCategory").value.trim();
  draft.subcategory = document.getElementById("ruleSubcategory").value.trim();
  // Rounded to cents here; checked below (> 0, at most 999,999,999,999.99).
  const amountCheck = moneyCheckAmount(Number(document.getElementById("ruleAmount").value) || 0, { positive: true });
  draft.amount = amountCheck.amount;
  draft.notes = document.getElementById("ruleNotes").value;
  draft.currency = document.getElementById("ruleCurrency").value;
  draft.startDate = document.getElementById("ruleStartDate").value || todayStr();

  const cadenceKind = draft.cadence?.kind || "daily";
  draft.cadence = { kind: cadenceKind };
  if (cadenceKind === "weekly") draft.cadence.weekday = Number(document.getElementById("ruleWeekday").value);
  if (cadenceKind === "monthly") draft.cadence.dayOfMonth = Number(document.getElementById("ruleDayOfMonth").value);
  if (cadenceKind === "yearly") {
    draft.cadence.month = Number(document.getElementById("ruleYearMonth").value);
    draft.cadence.day = Number(document.getElementById("ruleYearDay").value);
  }

  const endKind = document.querySelector("#ruleEnd button.seg-on").dataset.v;
  draft.endDate = endKind === "date" ? (document.getElementById("ruleEndDate").value || undefined) : undefined;
  draft.maxOccurrences = endKind === "count" ? (Number(document.getElementById("ruleEndCount").value) || undefined) : undefined;

  draft.autoConfirm = document.getElementById("ruleAutoConfirm").checked;
  draft.updatedAt = new Date().toISOString();

  // Validation
  const err = document.getElementById("ruleError");
  if (err) err.textContent = "";
  if (!draft.category) {
    if (err) err.textContent = "Category is required.";
    return;
  }
  if (amountCheck.error === "too-large") {
    if (err) err.textContent = AMOUNT_TOO_LARGE;
    return;
  }
  if (amountCheck.error) {
    if (err) err.textContent = "Amount must be greater than 0.";
    return;
  }
  if (!draft.currency) {
    if (err) err.textContent = "Currency is required.";
    return;
  }

  // Floodgate: for newly-created rules, warn whenever save would generate any
  // past-dated record (i.e. real backfill). Today-only occurrences don't count
  // as backfill and skip the prompt. User can pick "Start from today" to skip
  // the past, "Generate all" to backfill, or X to cancel and keep editing.
  if (isNew) {
    const today = todayStr();
    const projected = computeOccurrences(draft, today);
    const pastCount = projected.filter((d) => d < today).length;
    if (pastCount > 0) {
      const choice = await askFloodgate(pastCount);
      if (choice === "cancel") return; // user backed out; leave rule editor open
      if (choice === "today") {
        // Bookmark to yesterday so today is still a valid first occurrence,
        // but nothing earlier is generated.
        const d = new Date();
        d.setDate(d.getDate() - 1);
        draft.lastGeneratedDate = ymd(d);
      }
    }
  }

  loadStore();
  if (isNew) {
    store.settings.recurring.push(draft);
  } else {
    const idx = store.settings.recurring.findIndex((r) => r.id === draft.id);
    if (idx >= 0) {
      // The editor's copy was taken when it opened; a recurring run or a
      // banner Confirm/Skip may have advanced the stored rule since. The
      // editor never changes the bookkeeping, so keep the stored values —
      // an old bookmark would make the next run generate those dates again.
      const cur = store.settings.recurring[idx];
      draft.lastGeneratedDate = cur.lastGeneratedDate;
      draft.occurrenceCount = cur.occurrenceCount;
      draft.paused = cur.paused;
      store.settings.recurring[idx] = draft;
    }
  }
  // Storage full: nothing saved — the editor stays open as typed.
  if (!commitOrShow(err)) return;
  closeRuleModal();
  // Not awaited: the editor is closed, so the Save guard (runSave) ends here.
  // The re-run can wait seconds on rate fetches and must not leave the Save
  // button disabled for the next rule the user opens.
  refreshAfterRuleSave();
}

// Re-run processRecurring so any newly-due occurrences materialize now
// (silent path) or land in the dashboard banner (confirm-each path) —
// without requiring the user to reload the page.
// Single flight (processRecurring): a run still in progress (the launch run
// waiting on rates, or an earlier Save's re-run) is awaited first, then one
// fresh run reads the rules as saved. Storage full: that run shows "Saved
// the rule, but couldn't add its records. …" once. Any other error is
// swallowed like the launch run's; the lists are refreshed either way.
async function refreshAfterRuleSave() {
  try { await processRecurring("rule"); } catch (_e) { /* never blocks the UI */ }
  await loadRecords();
  renderRecurringSection();
  renderConfirmBanner();
}

// Modal prompt used when a brand-new rule would backfill past records.
// Resolves: "all" | "today" | "cancel". Cancel returns the user to the rule
// editor without saving.
function askFloodgate(count) {
  return new Promise((resolve) => {
    const m = document.getElementById("floodgateModal");
    const countEl = document.getElementById("floodgateCount");
    if (!m || !countEl) return resolve("all");
    countEl.textContent = String(count);
    m.classList.remove("hidden");
    document.body.classList.add("modal-open");
    const cleanup = () => {
      m.classList.add("hidden");
      // Only release modal-open if no other modal is showing.
      const anyOpen =
        !document.getElementById("modal").classList.contains("hidden") ||
        !document.getElementById("ruleModal").classList.contains("hidden");
      if (!anyOpen) document.body.classList.remove("modal-open");
    };
    document.getElementById("floodgateGenerate").onclick = () => { cleanup(); resolve("all"); };
    document.getElementById("floodgateStartToday").onclick = () => { cleanup(); resolve("today"); };
    document.getElementById("floodgateClose").onclick = () => { cleanup(); resolve("cancel"); };
    // Tap outside the card also cancels.
    m.onclick = (e) => { if (e.target.id === "floodgateModal") { cleanup(); resolve("cancel"); } };
  });
}

function deleteRuleFromModal(draft) {
  if (!confirm("Delete this rule? Records it already generated will be kept.")) return;
  loadStore();
  store.settings.recurring = store.settings.recurring.filter((r) => r.id !== draft.id);
  // Storage full: nothing deleted — the top banner, the editor stays open.
  if (!commitOrShow()) return;
  renderRecurringSection();
  closeRuleModal();
}

// Wire Add button
const _addRecBtn = document.getElementById("addRecurringBtn");
if (_addRecBtn) _addRecBtn.addEventListener("click", () => openRuleEditor(null));

// Rule modal: picker button click → toggle its menu, close the other.
(function wireRulePickers() {
  const catBtn = document.getElementById("rulCatPickBtn");
  const subBtn = document.getElementById("rulSubPickBtn");
  const catMenu = document.getElementById("rulCatPickMenu");
  const subMenu = document.getElementById("rulSubPickMenu");
  if (catBtn && catMenu) {
    catBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (subMenu) subMenu.classList.add("hidden");
      catMenu.classList.toggle("hidden");
    });
  }
  if (subBtn && subMenu) {
    subBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (catMenu) catMenu.classList.add("hidden");
      subMenu.classList.toggle("hidden");
    });
  }
  // Click outside → close menus.
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#rulCatPicker") && catMenu) catMenu.classList.add("hidden");
    if (!e.target.closest("#rulSubPicker") && subMenu) subMenu.classList.add("hidden");
  });
})();

/* ---- Confirmation banner (Task 14) ---- */
// The banner is locked while a banner Confirm / Confirm all runs (its own
// runSave lock, #confirmBanner) and while the record editor's save runs
// (#saveBtn — e.g. an Edit & Confirm still saving after its editor was
// closed). Locked, every banner button ignores taps and is drawn disabled —
// also the buttons a re-render draws during the lock (a Confirm all renders
// after each entry) — and syncBannerBusy() enables them again once the lock
// owner finishes.
function bannerLocked() {
  const root = document.getElementById("confirmBanner");
  return (!!root && saveRunning(root)) || saveRunning(document.getElementById("saveBtn"));
}
function syncBannerBusy() {
  const root = document.getElementById("confirmBanner");
  if (!root) return;
  const busy = bannerLocked();
  for (const b of root.querySelectorAll("button")) b.disabled = busy;
}
function renderConfirmBanner() {
  const root = document.getElementById("confirmBanner");
  if (!root) return;
  if (!pendingConfirmations.length) {
    root.classList.add("hidden");
    root.innerHTML = "";
    return;
  }
  root.classList.remove("hidden");
  // Show each rule as it is now (a category rename since boot renames the
  // stored rule; the queued copy would still show the old name).
  const liveRules = (store && store.settings && store.settings.recurring) || [];
  for (const p of pendingConfirmations) {
    const live = liveRules.find((r) => r.id === p.ruleId);
    if (live) p.rule = live;
  }
  const shown = pendingConfirmations.slice(0, 3);
  const extra = pendingConfirmations.length - shown.length;
  let html = shown.map((p, i) =>
    '<div class="cb-row" data-i="' + i + '">' +
      '<div class="cb-text">' + escapeHtml(p.rule.category || "(rule)") + ' — ' + fmt(p.rule.amount, p.rule.currency) + ' — due ' + p.dueDate + '</div>' +
      '<div class="cb-actions">' +
        '<button class="cb-confirm" data-act="confirm">Confirm</button>' +
        '<button data-act="edit">Edit</button>' +
        '<button data-act="skip">Skip</button>' +
      '</div>' +
    '</div>'
  ).join("");
  if (extra > 0) {
    html += '<div class="cb-more">+' + extra + ' more</div>' +
      '<div class="cb-bulk">' +
        '<button id="cbConfirmAll" class="cb-confirm">Confirm all</button>' +
        '<button id="cbSkipAll">Skip all</button>' +
      '</div>';
  }
  root.innerHTML = html;
  // Double-tap guard, one for the whole banner: while a Confirm or Confirm
  // all runs (it waits on a rate fetch), every banner button — Confirm,
  // Edit, Skip, the bulk pair — ignores taps, so the queue can't be confirmed
  // or spliced twice. The lock is #confirmBanner itself, which survives the
  // re-render each confirm does. The record editor's save locks it too.
  // Each row acts on its own entry (rule id + date), not on a position, so a
  // queue rebuilt by a re-run can't make a row act on another occurrence.
  const confirmTap = (btn, fn) => {
    if (bannerLocked()) return;
    const run = runSave(btn, fn, root);
    syncBannerBusy();
    run.finally(syncBannerBusy);
  };
  const idle = (fn) => () => { if (!bannerLocked()) fn(); };
  for (const row of root.querySelectorAll(".cb-row")) {
    const p = shown[Number(row.dataset.i)];
    const c = row.querySelector('[data-act="confirm"]');
    c.onclick = () => confirmTap(c, () => confirmPending(p));
    row.querySelector('[data-act="edit"]').onclick = idle(() => editPending(p));
    row.querySelector('[data-act="skip"]').onclick = idle(() => skipPending(p));
  }
  const ca = document.getElementById("cbConfirmAll");
  if (ca) ca.addEventListener("click", () => confirmTap(ca, confirmAllPending));
  const sa = document.getElementById("cbSkipAll");
  if (sa) sa.addEventListener("click", idle(skipAllPending));
  syncBannerBusy();
}

// The queue entry for the same occurrence (rule id + due date) leaves the
// queue — the queue may have been rebuilt since `p` was read.
function removePending(p) {
  const at = pendingConfirmations.findIndex((x) => x.ruleId === p.ruleId && x.dueDate === p.dueDate);
  if (at >= 0) pendingConfirmations.splice(at, 1);
}
// No longer due (rule gone, or someone else took the occurrence):
// drop it from the banner, write nothing.
function dropPending(p) {
  removePending(p);
  renderConfirmBanner();
  return true;
}

// Banner Confirm / Skip take the queue entry and resolve true when it left
// the queue, false when it stayed (storage full: the top banner shows and
// the rule is unchanged; a restore replaced the data meanwhile), so Confirm
// all / Skip all stop instead of looping forever.
// Confirm waits on a rate fetch, so the store is read again afterwards: the
// rule is re-found by id and the occurrence must still be due
// (pendingStillDue: the rule exists and the entry — same rule, same date —
// is still queued; a paused rule's rows stay actionable, as in v101); otherwise it is dropped and nothing is
// written. A rule edited or renamed during the wait gets its record built
// again from the rule as saved (recordMatchesRule), up to 3 tries.
// `flashed` (Confirm all): collect the new record's id there instead of
// flashing it now — Confirm all flashes every confirmed record at the end.
async function confirmPending(p, flashed) {
  if (!p) return false;
  const gen = storeGeneration;
  for (let tries = 0; tries < 3; tries++) {
    loadStore();
    let rule = store.settings.recurring.find((r) => r.id === p.ruleId);
    if (!recPendingStillDue(rule, p, pendingConfirmations)) return dropPending(p);
    const rec = buildRecordFromRule(rule, p.dueDate);
    // A tapped Confirm / Confirm all counts as "recently added" (recentPicks);
    // only the boot auto-confirm (processRecurring) stays out.
    rec.manual = true;
    try { await attachConversion(rec); } catch (_e) { rec.rateUnavailable = true; }
    if (storeGeneration !== gen) return false; // restored meanwhile: write nothing
    loadStore();
    rule = store.settings.recurring.find((r) => r.id === p.ruleId);
    if (!recPendingStillDue(rule, p, pendingConfirmations)) return dropPending(p);
    if (!recRecordMatchesRule(rec, rule)) continue; // edited meanwhile: build again
    store.records.push(rec);
    recAdvanceRule(rule, p.dueDate);
    if (!commitOrShow()) return false;
    removePending(p);
    if (flashed) flashed.push(rec.id);
    else setFlash([rec.id], "new", "records");
    await loadRecords();
    renderConfirmBanner();
    return true;
  }
  renderConfirmBanner(); // the rule kept changing: left queued, tap again
  return false;
}

function skipPending(p) {
  if (!p) return false;
  loadStore();
  const rule = store.settings.recurring.find((r) => r.id === p.ruleId);
  if (!recPendingStillDue(rule, p, pendingConfirmations)) return dropPending(p);
  recAdvanceRule(rule, p.dueDate);
  if (!commitOrShow()) return false;
  removePending(p);
  renderConfirmBanner();
  return true;
}

function editPending(p) {
  if (!p) return;
  loadStore();
  const rule = store.settings.recurring.find((r) => r.id === p.ruleId);
  if (!rule) return;
  const draft = buildRecordFromRule(rule, p.dueDate);
  // The draft was never inserted, so its id is a phantom — opening with it
  // would PUT to a record that doesn't exist. Dropping it makes the save a
  // POST; __pendingOnSaved below then stamps the ruleId and advances the
  // rule, which is exactly confirm-with-edits.
  delete draft.id;
  // Reuse openModal to edit the pre-filled draft, then on save treat as confirm.
  window.__pendingOnSaved = async (savedRecord) => {
    loadStore();
    // Taken meanwhile — the entry (same rule, same date) has left the queue:
    // a banner Confirm or Skip of the same occurrence, or a re-run that no
    // longer finds it due. The rule was already advanced for it, so it is
    // left alone, and the record stays exactly as the user saved it.
    if (!pendingConfirmations.some((x) => x.ruleId === p.ruleId && x.dueDate === p.dueDate)) {
      renderConfirmBanner();
      return;
    }
    const r2 = store.settings.recurring.find((r) => r.id === p.ruleId);
    if (r2) recAdvanceRule(r2, p.dueDate);
    // Stamp ruleId on the saved record so the badge renders.
    if (savedRecord) {
      const recIdx = store.records.findIndex((r) => r.id === savedRecord.id);
      if (recIdx >= 0) {
        store.records[recIdx].ruleId = p.ruleId;
        // Hand-edited, so it still counts as "recently added" (recentPicks).
        store.records[recIdx].manual = true;
      }
    }
    commitStore(); // storage full throws to the record submit
    removePending(p);
    renderConfirmBanner();
  };
  // openModal expects a record-shaped object to prefill.
  openModal(draft);
  // openModal set "Edit Record" (record-shaped draft, but this is a confirm).
  $("#modalTitle").textContent = "Edit & Confirm";
}

async function confirmAllPending() {
  // Each confirm re-renders the lists; the rows all play once, together, after
  // the last one (a flash per confirm would cut the previous one short).
  const flashed = [];
  while (pendingConfirmations.length)
    if (!(await confirmPending(pendingConfirmations[0], flashed))) break;
  if (flashed.length) {
    setFlash(flashed, "new", "records");
    refresh();
  }
}
function skipAllPending() {
  while (pendingConfirmations.length) if (!skipPending(pendingConfirmations[0])) break;
}

/* ---- "Make this recurring" sub-form in Add Record modal (Task 12) ---- */
function showRecCadenceSub(kind) {
  const w = document.getElementById("recWeeklyWrap");
  const m = document.getElementById("recMonthlyWrap");
  const y = document.getElementById("recYearlyWrap");
  if (w) w.classList.toggle("hidden", kind !== "weekly");
  if (m) m.classList.toggle("hidden", kind !== "monthly");
  if (y) y.classList.toggle("hidden", kind !== "yearly");
}
function showRecEndSub(kind) {
  const d = document.getElementById("recEndDateWrap");
  const c = document.getElementById("recEndCountWrap");
  if (d) d.classList.toggle("hidden", kind !== "date");
  if (c) c.classList.toggle("hidden", kind !== "count");
}

// Decide which of the three recurring views to show in the Add Record modal
// based on the record's ruleId and whether that rule still exists.
function setRecRecurringSection(record) {
  const linkedEl  = document.getElementById("recRecurringLinked");
  const orphanEl  = document.getElementById("recRecurringOrphan");
  const togglWrap = document.getElementById("recRecurringDetails");
  const toggle    = document.getElementById("recRecurringToggle");
  if (!linkedEl || !orphanEl || !togglWrap || !toggle) return;

  // Reset toggle sub-form to "fresh"
  toggle.checked = false;
  togglWrap.open = false;
  populateYearMonthSelect("recYearMonth");
  setSeg("recCadence", "daily"); showRecCadenceSub("daily");
  setSeg("recEnd", "none"); showRecEndSub("none");
  wireSeg("recCadence", showRecCadenceSub);
  wireSeg("recEnd", showRecEndSub);
  toggle.onchange = () => { togglWrap.open = toggle.checked; };

  // Clear marker that the save handler reads (used by State C "recreate" path).
  delete togglWrap.dataset.recreateForRuleless;

  const ruleId = record && record.ruleId;
  if (!ruleId) {
    // STATE A — no rule, show toggle
    linkedEl.classList.add("hidden");
    orphanEl.classList.add("hidden");
    togglWrap.classList.remove("hidden");
    return;
  }

  loadStore();
  const rule = (store.settings.recurring || []).find((r) => r.id === ruleId);
  if (rule) {
    // STATE B — linked, show read-only chip
    linkedEl.classList.remove("hidden");
    orphanEl.classList.add("hidden");
    togglWrap.classList.add("hidden");
    const nameEl = document.getElementById("recRecurringLinkedName");
    if (nameEl) {
      nameEl.textContent =
        escapeHtmlText(rule.category || "(no category)") +
        " · " + cadenceSummary(rule.cadence) +
        " · " + (rule.autoConfirm ? "Auto-confirm ON" : "Confirm each") +
        (rule.paused ? " · Paused" : "");
    }
    const editBtn = document.getElementById("recRecurringEditLink");
    if (editBtn) editBtn.onclick = () => {
      if (recordSaveBusy()) return; // the editor stays open while it saves
      closeModal();
      showView("settings");
      setTimeout(() => {
        const block = $$("#view-settings .settings-block").find(
          (b) => b.querySelector(".block-title")?.textContent.trim() === "Recurring"
        );
        if (block) block.classList.remove("collapsed");
        openRuleEditor(rule.id);
      }, 50);
    };
  } else {
    // STATE C — orphan, show warning + recreate + dismiss
    linkedEl.classList.add("hidden");
    orphanEl.classList.remove("hidden");
    togglWrap.classList.add("hidden");

    const recreateBtn = document.getElementById("recRecurringRecreateBtn");
    if (recreateBtn) recreateBtn.onclick = () => {
      // Switch to State A in-place: show toggle, pre-check it, expand body.
      orphanEl.classList.add("hidden");
      togglWrap.classList.remove("hidden");
      togglWrap.open = true;
      toggle.checked = true;
      // Tell the save handler to treat this as a "recreate" (clears the dead
      // ruleId so createRuleFromAddRecord can stamp the new one).
      togglWrap.dataset.recreateForRuleless = "1";
      // Duplicate would silently drop the recreate: hidden for the rest of
      // this editor session (openModal shows it again on the next open).
      $("#duplicateBtn").classList.add("hidden");
    };

    const dismissBtn = document.getElementById("recRecurringOrphanDismiss");
    if (dismissBtn) dismissBtn.onclick = () => {
      if (!confirm("Stop showing this orphan-rule warning for this record? The record stays; only the broken link is cleared.")) return;
      loadStore();
      const idx = store.records.findIndex((r) => r.id === record.id);
      if (idx >= 0) {
        delete store.records[idx].ruleId;
        // Storage full: the link stays — the top banner, the warning stays.
        if (!commitOrShow()) return;
      }
      // Hide orphan, fall through to State A.
      orphanEl.classList.add("hidden");
      togglWrap.classList.remove("hidden");
      // Reflect change on the in-memory `record` reference too so subsequent
      // saves in this modal session don't carry the stale ruleId.
      if (record) delete record.ruleId;
    };
  }
}

// Safe text version of escapeHtml (returns plain text, not HTML-escaped, for
// setting via .textContent — the chip uses textContent so no escaping needed,
// but we keep the call site clean).
function escapeHtmlText(s) { return String(s == null ? "" : s); }

// The record editor's "Make this recurring" sub-form as typed. The record
// submit reads it before its first await (the editor may be gone later).
function readRecRuleForm() {
  const cadenceBtn = document.querySelector("#recCadence button.seg-on");
  const cadenceKind = (cadenceBtn && cadenceBtn.dataset.v) || "daily";
  const cadence = { kind: cadenceKind };
  if (cadenceKind === "weekly") cadence.weekday = Number(document.getElementById("recWeekday").value);
  if (cadenceKind === "monthly") cadence.dayOfMonth = Number(document.getElementById("recDayOfMonth").value);
  if (cadenceKind === "yearly") {
    cadence.month = Number(document.getElementById("recYearMonth").value);
    cadence.day = Number(document.getElementById("recYearDay").value);
  }
  const endBtn = document.querySelector("#recEnd button.seg-on");
  const endKind = (endBtn && endBtn.dataset.v) || "none";
  return {
    cadence,
    endDate: endKind === "date" ? (document.getElementById("recEndDate").value || undefined) : undefined,
    maxOccurrences: endKind === "count" ? (Number(document.getElementById("recEndCount").value) || undefined) : undefined,
    autoConfirm: document.getElementById("recAutoConfirm").checked,
  };
}
async function createRuleFromAddRecord(savedRecord, isRecreate, form = readRecRuleForm()) {
  const { cadence } = form;
  const rule = {
    id: "rule_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
    type: savedRecord.type,
    category: savedRecord.category,
    subcategory: savedRecord.subcategory || "",
    amount: savedRecord.amount,
    currency: savedRecord.currency,
    notes: savedRecord.notes || "",
    cadence,
    startDate: savedRecord.date,
    lastGeneratedDate: savedRecord.date, // record was just created — next tick after this date
    endDate: form.endDate,
    maxOccurrences: form.maxOccurrences,
    occurrenceCount: 1, // count the record we just produced
    autoConfirm: form.autoConfirm,
    paused: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  // Stamp ruleId on the just-saved record for provenance.
  loadStore();
  const recIdx = store.records.findIndex((r) => r.id === savedRecord.id);
  // `manual: true` — the user typed this record, so it still counts as
  // "recently added" (recentPicks skips rule-linked records without it). Not
  // on an orphan recreate: that record may have been auto-generated, and a
  // genuinely hand-entered one already carries the flag (PUT merges it back).
  if (recIdx >= 0) {
    store.records[recIdx].ruleId = rule.id;
    if (!isRecreate) store.records[recIdx].manual = true;
  }
  store.settings.recurring.push(rule);
  commitStore(); // storage full throws to the record submit
}

/* Mode switcher: tapping the title (or the header icon) toggles modes. */
(function wireModeSwitcher() {
  const btn = document.getElementById("modeSwitcher");
  if (!btn) return;
  const toggle = (e) => {
    e.stopPropagation();
    // Switching mode leaves the category Edit page: ask before dropping changes.
    if (currentView === "catedit" && !catEditMayLeave()) return;
    setMode(currentMode === "debt" ? "finance" : "debt");
  };
  btn.addEventListener("click", toggle);
  const icon = document.getElementById("headerIcon");
  if (icon) {
    icon.style.cursor = "pointer";
    icon.addEventListener("click", toggle);
  }
})();

function renderDebtDashboard() {
  loadStore();
  const peopleById = {};
  for (const p of (store.settings.people || [])) peopleById[p.id] = p;
  const balances = personBalances(store.debts || [], peopleById, store.settings.defaultCurrency || "THB");
  const { totalLend, totalBorrow } = totalsAcrossPeople(balances);

  const cur = (store.settings.defaultCurrency || "THB");
  document.getElementById("dbtTotalLend").textContent = fmt(totalLend);
  document.getElementById("dbtTotalBorrow").textContent = fmt(totalBorrow);
  document.querySelector("#dbtTotalLendCard .muted").textContent = "Total Lend · " + cur;
  document.querySelector("#dbtTotalBorrowCard .muted").textContent = "Total Borrow · " + cur;
  if (typeof fitText === "function") {
    fitText(document.getElementById("dbtTotalLend"), 22, 11);
    fitText(document.getElementById("dbtTotalBorrow"), 22, 11);
  }
  // Same scope as the totals above: debts of deleted people are left out.
  renderNcWarn("dbtNcWarn", countNotCounted((store.debts || []).filter((d) => d && peopleById[d.personId]), cur));

  const list = document.getElementById("dbtPersonList");
  const empty = document.getElementById("dbtEmpty");
  list.innerHTML = "";
  const rows = [];
  for (const [pid, row] of balances) {
    if (row.direction === "clear") continue;
    const p = peopleById[pid];
    if (!p) continue;
    rows.push({ p, row });
  }
  rows.sort((a, b) => Math.abs(b.row.outstanding) - Math.abs(a.row.outstanding));

  if (!rows.length) {
    empty.classList.remove("hidden");
    return;
  }
  empty.classList.add("hidden");

  for (const { p, row } of rows) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "dbt-person-card " + (row.direction === "they-owe" ? "is-in" : "is-out");
    card.dataset.personId = p.id;
    const sign = row.direction === "they-owe" ? "+" : "-";
    const amt  = Math.abs(row.outstanding);
    const pct  = Math.round(row.progress * 100);
    card.innerHTML =
      '<div class="dbt-ic" style="background:' + p.color + '">' +
        personIconSvg(p.icon || "person", "dbt-ic-svg") +
      '</div>' +
      '<div class="dbt-body">' +
        '<div class="dbt-row1">' +
          '<span class="dbt-name">' + escapeHtml(p.name) + '</span>' +
          '<span class="dbt-amt">' + sign + fmt(amt, cur) + '</span>' +
        '</div>' +
        '<div class="dbt-bar"><span style="width:' + pct + '%"></span></div>' +
      '</div>';
    card.addEventListener("click", () => openPersonHistory(p.id));
    list.appendChild(card);
  }
}

function openPersonHistory(personId) {
  _currentHistoryPersonId = personId;
  showView("person-history");
  renderPersonHistory(personId);
}

function renderPeopleSection() {
  const root = document.getElementById("peopleList");
  if (!root) return;
  loadStore();
  root.innerHTML = "";
  const people = store.settings.people || [];
  if (!people.length) {
    root.innerHTML = '<div class="recurring-empty">No people yet. Add one below.</div>';
    return;
  }
  for (const p of people) {
    const row = document.createElement("div");
    row.className = "people-row";
    row.dataset.personId = p.id;
    row.innerHTML =
      '<button type="button" class="pp-ic" style="background:' + p.color + '" aria-label="Choose icon">' + personIconSvg(p.icon || "person") + '</button>' +
      '<input type="color" value="' + (p.color || "#7c5cff") + '" />' +
      '<input type="text" value="' + escapeHtml(p.name) + '" />' +
      '<button type="button" class="pp-del" aria-label="Delete">×</button>';

    const iconBtn = row.querySelector(".pp-ic");
    const colorIn = row.querySelector('input[type="color"]');
    const nameIn  = row.querySelector('input[type="text"]');
    const delBtn  = row.querySelector(".pp-del");

    // Every edit re-reads the store and re-finds this person by id — the `p`
    // captured at render time goes stale as soon as anything else saves (a
    // write through it would put back an old copy of the whole store) —
    // changes that fresh copy and commits it. Storage full: the top banner,
    // and the list is redrawn from what is saved. Returns the fresh person,
    // or null when nothing was saved.
    const editPerson = (change) => {
      loadStore();
      const fresh = (store.settings.people || []).find((x) => x.id === p.id);
      if (!fresh) { renderPeopleSection(); return null; } // deleted meanwhile
      change(fresh);
      if (!commitOrShow()) { renderPeopleSection(); return null; }
      return fresh;
    };
    colorIn.addEventListener("change", () => {
      const fresh = editPerson((x) => { x.color = colorIn.value; });
      if (fresh) iconBtn.style.background = fresh.color;
    });
    nameIn.addEventListener("change", () => {
      const fresh = editPerson((x) => { x.name = nameIn.value.trim() || "(unnamed)"; });
      if (fresh) nameIn.value = fresh.name;
    });
    iconBtn.addEventListener("click", () => {
      // Highlight the icon as saved now, not as drawn (an earlier pick on
      // this row changed the stored person, not the render-time `p`).
      loadStore();
      const now = (store.settings.people || []).find((x) => x.id === p.id);
      if (!now) { renderPeopleSection(); return; } // deleted meanwhile
      openPersonIconPicker(now.icon || "person", (next) => {
        const fresh = editPerson((x) => { x.icon = next; });
        if (fresh) iconBtn.innerHTML = personIconSvg(fresh.icon);
      });
    });
    delBtn.addEventListener("click", () => {
      if (!confirm("Delete this person? Their debt records will remain but become orphaned.")) return;
      loadStore();
      store.settings.people = store.settings.people.filter((x) => x.id !== p.id);
      commitOrShow(); // storage full: banner, person stays — redrawn either way
      renderPeopleSection();
    });

    root.appendChild(row);
  }
}

// Icon picker state for the "Add a new person" row.
let _newPersonIconId = "person";
function _paintNewPersonIconTile() {
  const tile = document.getElementById("newPersonIcon");
  if (!tile) return;
  tile.innerHTML = personIconSvg(_newPersonIconId, "ip-svg");
  const color = document.getElementById("newPersonColor");
  if (color) tile.style.background = color.value || "#7c5cff";
}
(function wireNewPersonIcon() {
  const tile = document.getElementById("newPersonIcon");
  if (!tile) return;
  _paintNewPersonIconTile();
  tile.addEventListener("click", () => {
    openPersonIconPicker(_newPersonIconId, (id) => {
      _newPersonIconId = id;
      _paintNewPersonIconTile();
    });
  });
  const colorInp = document.getElementById("newPersonColor");
  if (colorInp) {
    colorInp.addEventListener("input", () => {
      tile.style.background = colorInp.value;
    });
  }
})();

// Add button — wired at script-load time.
(function wirePeopleAdd() {
  const btn = document.getElementById("addPersonBtn");
  if (!btn) return;
  btn.addEventListener("click", () => {
    const name = document.getElementById("newPersonName").value.trim();
    if (!name) return;
    const color = document.getElementById("newPersonColor").value || "#7c5cff";
    loadStore();
    store.settings.people.push({
      id: "p_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
      name, color, icon: _newPersonIconId,
    });
    if (!commitOrShow()) return; // storage full: banner, the row stays as typed
    document.getElementById("newPersonName").value = "";
    _newPersonIconId = "person";
    _paintNewPersonIconTile();
    renderPeopleSection();
  });
})();

// Icon picker modal — reusable.
function openPersonIconPicker(currentIconId, onPick) {
  const m = document.getElementById("personIconModal");
  const grid = document.getElementById("personIconGrid");
  if (!m || !grid) return;
  grid.innerHTML = PEOPLE_ICON_IDS.map((id) =>
    '<button type="button" data-id="' + id + '" class="' + (id === currentIconId ? "active" : "") + '">' +
      personIconSvg(id) +
    '</button>'
  ).join("");
  grid.querySelectorAll("button").forEach((b) => {
    b.addEventListener("click", () => {
      grid.querySelectorAll("button").forEach((x) => x.classList.toggle("active", x === b));
      onPick(b.dataset.id);
      closePersonIconPicker();
    });
  });
  m.classList.remove("hidden");
  document.body.classList.add("modal-open");
}
function closePersonIconPicker() {
  const m = document.getElementById("personIconModal");
  if (m) m.classList.add("hidden");
  const otherModalIds = ["modal", "ruleModal", "catIconModal"];
  const anyOpen = otherModalIds.some((id) => {
    const el = document.getElementById(id);
    return el && !el.classList.contains("hidden");
  });
  if (!anyOpen) document.body.classList.remove("modal-open");
}

let editingDebtId = null;
let debtDraftType = "lend";

// Render the 2-button context-aware direction toggle in the Add Debt modal.
// Decides which two types to show based on the selected person's current outstanding.
// `personId` may be empty (no person picked yet -> clear-context default).
// `preferType` (optional) is the type to mark active if it's one of the two options;
// otherwise the context's default is selected and `debtDraftType` is updated to match.
function renderDebtDirectionToggle(personId, preferType) {
  const toggle = document.getElementById("debtTypeToggle");
  if (!toggle) return;
  loadStore();
  let direction = "clear";
  if (personId) {
    const peopleById = {};
    for (const p of (store.settings.people || [])) peopleById[p.id] = p;
    const row = personBalances(store.debts || [], peopleById, store.settings.defaultCurrency || "THB").get(personId);
    if (row) direction = row.direction;
  }

  // Each entry: [type, label]
  let options;
  let defaultType;
  if (direction === "they-owe") {
    options = [["lend", "Lend (more)"], ["paid-back", "Paid back"]];
    defaultType = "paid-back";
  } else if (direction === "i-owe") {
    options = [["pay-back", "Pay back"], ["borrow", "Borrow (more)"]];
    defaultType = "pay-back";
  } else {
    options = [["lend", "Lend"], ["borrow", "Borrow"]];
    defaultType = "lend";
  }

  const valid = options.some(([t]) => t === preferType);
  const active = valid ? preferType : defaultType;
  debtDraftType = active;

  toggle.innerHTML = options.map(([t, label]) =>
    '<button type="button" data-type="' + t + '"' +
    (t === active ? ' class="active"' : '') + '>' +
    label + '</button>'
  ).join("");

  // Wire clicks (replaces any prior handlers via innerHTML reset).
  toggle.querySelectorAll("button").forEach((b) => {
    b.addEventListener("click", () => {
      debtDraftType = b.dataset.type;
      toggle.querySelectorAll("button").forEach((x) =>
        x.classList.toggle("active", x === b)
      );
      refreshMatchOutstanding();
    });
  });
}

function openDebtModal(debt /* nullable */) {
  loadStore();
  editingDebtId = debt ? debt.id : null;
  debtDraftType = debt ? debt.type : "lend";
  document.getElementById("debtModalTitle").textContent = debt ? "Edit Debt" : "Add Debt";
  document.getElementById("dbtDelete").classList.toggle("hidden", !debt);
  document.getElementById("debtError").textContent = "";

  // Direction toggle — context-aware, populated by JS based on the person's balance.
  renderDebtDirectionToggle(debt ? debt.personId : "", debt ? debt.type : null);

  // Currency select — reuse the existing helper if it exists; otherwise build manually.
  if (typeof fillCurrencySelects === "function") {
    fillCurrencySelects();
  } else {
    // Fallback: populate just our currency select
    const sel = document.getElementById("dbtCurrency");
    if (sel) {
      sel.innerHTML = (store.settings.currencies || []).map((c) =>
        '<option value="' + c + '">' + c + '</option>'
      ).join("");
    }
  }
  withCurrencyOption(document.getElementById("dbtCurrency"), debt && debt.currency);
  document.getElementById("dbtCurrency").value = (debt && debt.currency) || (store.settings.defaultCurrency || "THB");

  document.getElementById("dbtAmount").value = (debt && debt.amount > 0) ? debt.amount : "";
  document.getElementById("dbtDate").value = debt ? debt.date : ymd(new Date());
  document.getElementById("dbtNotes").value = debt ? debt.notes : "";

  // Manual-rate field: pre-fill from existing record when editing, then update visibility.
  document.getElementById("dbtManualRate").value =
    (debt && debt.manualRate && debt.rate) ? debt.rate : "";
  updateDbtManualRateField();

  // Person picker
  buildDebtPersonMenu();
  setDebtPerson(debt ? debt.personId : "");

  // Hide inline add-person form
  document.getElementById("dbtAddPersonForm").classList.add("hidden");

  // Match-outstanding chip (re-evaluated whenever person changes; initial pass below)
  refreshMatchOutstanding();

  document.getElementById("debtModal").classList.remove("hidden");
  document.body.classList.add("modal-open");
}

function closeDebtModal() {
  document.getElementById("debtModal").classList.add("hidden");
  editingDebtId = null;
  const otherModalIds = ["modal", "ruleModal", "personIconModal", "debtSplitModal"];
  const anyOpen = otherModalIds.some((id) => {
    const el = document.getElementById(id);
    return el && !el.classList.contains("hidden");
  });
  if (!anyOpen) document.body.classList.remove("modal-open");
}

document.getElementById("debtModalClose")?.addEventListener("click", closeDebtModal);
document.getElementById("debtModal")?.addEventListener("click", (e) => {
  if (e.target.id === "debtModal") closeDebtModal();
});

// Person picker — full implementation
function buildDebtPersonMenu() {
  const menu = document.getElementById("dbtPersonMenu");
  if (!menu) return;
  loadStore();
  const people = store.settings.people || [];
  menu.innerHTML = people.map((p) =>
    '<button type="button" class="picker-opt" data-id="' + p.id + '">' +
      '<span class="pick-ico" style="background:' + p.color + '">' + personIconSvg(p.icon || "person") + '</span>' +
      '<span>' + escapeHtml(p.name) + '</span>' +
    '</button>'
  ).join("");
  menu.querySelectorAll(".picker-opt").forEach((b) => {
    b.addEventListener("click", () => {
      setDebtPerson(b.dataset.id);
      menu.classList.add("hidden");
    });
  });
}

function setDebtPerson(id) {
  document.getElementById("dbtPersonId").value = id || "";
  const val = document.getElementById("dbtPersonVal");
  loadStore();
  const people = store.settings.people || [];
  const p = id ? people.find((x) => x.id === id) : null;
  if (p) {
    val.classList.remove("placeholder");
    val.innerHTML =
      '<span class="pick-ico" style="background:' + p.color + '">' + personIconSvg(p.icon || "person") + '</span>' +
      '<span>' + escapeHtml(p.name) + '</span>';
  } else {
    val.classList.add("placeholder");
    val.textContent = "Select a person";
  }
  renderDebtDirectionToggle(id || "", debtDraftType);
  refreshMatchOutstanding();
}

// Picker button open/close + outside-click close
(function wireDebtPersonPicker() {
  const btn = document.getElementById("dbtPersonBtn");
  const menu = document.getElementById("dbtPersonMenu");
  if (!btn || !menu) return;
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    menu.classList.toggle("hidden");
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#dbtPersonPicker")) menu.classList.add("hidden");
  });
})();

// Inline add-person from within the debt modal
(function wireInlineAddPerson() {
  const open  = document.getElementById("dbtAddPersonBtn");
  const form  = document.getElementById("dbtAddPersonForm");
  const save  = document.getElementById("dbtNewPersonSave");
  const cancel= document.getElementById("dbtNewPersonCancel");
  if (!open || !form || !save || !cancel) return;
  open.addEventListener("click", () => form.classList.toggle("hidden"));
  cancel.addEventListener("click", () => form.classList.add("hidden"));
  save.addEventListener("click", () => {
    const name = document.getElementById("dbtNewPersonName").value.trim();
    if (!name) return;
    const color = document.getElementById("dbtNewPersonColor").value || "#7c5cff";
    loadStore();
    const newId = "p_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
    store.settings.people.push({ id: newId, name, color, icon: "person" });
    if (!commitOrShow()) return; // storage full: banner, form stays as typed
    document.getElementById("dbtNewPersonName").value = "";
    form.classList.add("hidden");
    buildDebtPersonMenu();
    setDebtPerson(newId);
  });
})();

function refreshMatchOutstanding() {
  const btn = document.getElementById("dbtMatchOutstanding");
  if (!btn) return;
  const pid = document.getElementById("dbtPersonId").value;
  if (!pid) { btn.classList.add("hidden"); return; }
  loadStore();
  const peopleById = {};
  for (const p of (store.settings.people || [])) peopleById[p.id] = p;
  const balances = personBalances(store.debts || [], peopleById, store.settings.defaultCurrency || "THB");
  const row = balances.get(pid);
  if (!row || row.direction === "clear") { btn.classList.add("hidden"); return; }
  const cur = store.settings.defaultCurrency || "THB";
  // When they owe me, the settling action is recording their repayment — "paid-back".
  // When I owe them, the settling action is recording my repayment — "pay-back".
  const oppDir = row.direction === "they-owe" ? "paid-back" : "pay-back";
  btn.classList.remove("hidden");
  btn.textContent = "Match outstanding (" + fmt(Math.abs(row.outstanding), cur) + ")";
  btn.onclick = () => {
    document.getElementById("dbtAmount").value = Math.abs(row.outstanding);
    debtDraftType = oppDir;
    const pid = document.getElementById("dbtPersonId").value;
    renderDebtDirectionToggle(pid, oppDir);
  };
}

function updateDbtManualRateField() {
  const field = document.getElementById("dbtManualRateField");
  if (field) field.classList.add("hidden");
}
// Currency-change re-evaluates the manual-rate field.
document.getElementById("dbtCurrency")?.addEventListener("change", updateDbtManualRateField);
document.getElementById("personIconClose")?.addEventListener("click", closePersonIconPicker);

async function saveDebtFromModal() {
  const err = document.getElementById("debtError");
  err.textContent = "";

  const personId = document.getElementById("dbtPersonId").value;
  // Rounded to cents first, then checked (> 0, at most 999,999,999,999.99).
  const amountCheck = moneyCheckAmount(Number(document.getElementById("dbtAmount").value), { positive: true });
  const amount = amountCheck.amount;
  const date = document.getElementById("dbtDate").value;
  const currency = document.getElementById("dbtCurrency").value;
  const notes = document.getElementById("dbtNotes").value.trim();

  if (!personId) { err.textContent = "Person is required."; return; }
  if (amountCheck.error === "too-large") { err.textContent = AMOUNT_TOO_LARGE; return; }
  if (amountCheck.error) { err.textContent = "Amount must be greater than 0."; return; }
  if (!date) { err.textContent = "Date is required."; return; }
  if (!currency) { err.textContent = "Currency is required."; return; }

  loadStore();
  const defaultCurrency = (store.settings.defaultCurrency || "THB");

  if (editingDebtId) {
    // ----- EDIT branch -----
    const idx = store.debts.findIndex((d) => d.id === editingDebtId);
    if (idx === -1) { err.textContent = "Debt not found."; return; }
    const existing = store.debts[idx];
    const updated = Object.assign({}, existing, {
      type: debtDraftType, personId, amount, currency, date, notes,
      updatedAt: Date.now(),
    });
    delete updated.convertedAmount; delete updated.convertedCurrency;
    delete updated.rate; delete updated.rateDate; delete updated.rateUnavailable; delete updated.manualRate;
    try { await attachConversion(updated); } catch (_e) { updated.rateUnavailable = true; }
    // The rate fetch can take seconds and any other save reloads the global
    // store meanwhile: re-read it and re-find the debt by id.
    loadStore();
    const at = store.debts.findIndex((d) => d.id === existing.id);
    if (at === -1) { err.textContent = "Debt not found."; return; }
    // Converts, but to 0.00 in the default currency: no zero-effect debt via
    // any path — the editor stays open, nothing written.
    const tooSmallEdit = moneyTooSmallError(updated, defaultCurrency);
    if (tooSmallEdit) { err.textContent = tooSmallEdit; return; }

    // Overshoot guard — blocks edits that would have triggered the split modal on Add.
    if (wouldOvershoot(store.debts, updated, defaultCurrency)) {
      err.textContent = "This edit would overshoot the outstanding balance. Delete this record and add a new one instead.";
      return;
    }

    store.debts[at] = updated;
    if (!commitOrShow(err)) return; // storage full: the editor stays open
    closeDebtModal();
    // Glow only; a debt moved to another person lights both people's cards.
    setFlash([updated.id], "edit", "debts", [existing.personId, updated.personId]);
    rerenderActiveDebtView();
    return;
  }

  // ----- ADD branch -----
  // Build the "entered record" — no id/createdAt yet (planSplit doesn't need them).
  const entered = {
    type: debtDraftType, personId, amount, currency, date, notes,
  };
  try { await attachConversion(entered); } catch (_e) { entered.rateUnavailable = true; }
  // The rate fetch can take seconds and any other save reloads the global
  // store meanwhile: plan against, and insert into, a freshly read store.
  loadStore();
  // Converts, but to 0.00 in the default currency: block it, nothing written.
  const tooSmall = moneyTooSmallError(entered, defaultCurrency);
  if (tooSmall) { err.textContent = tooSmall; return; }

  // Compute balanceBefore for this person at "now" (the entered record will sit at the end
  // chronologically since createdAt = now). balanceBefore needs an id to stop at; we pass
  // a sentinel id that won't match any existing record so the walk processes every record.
  // The resulting outstanding IS the balance-before-this-new-record.
  const sentinel = "__entered_sentinel__";
  const debtsForCalc = (store.debts || []).concat([Object.assign({}, entered, {
    id: sentinel,
    date: entered.date,
    createdAt: Date.now() + 1000000,  // ensures sentinel sorts last
  })]);
  const balanceBeforeSigned = balanceBefore(debtsForCalc, sentinel, undefined, defaultCurrency);

  const plan = planSplit(entered, balanceBeforeSigned, defaultCurrency);
  if (!plan.split) {
    try {
      insertSingleDebt(plan.a);
    } catch (e) {
      if (showSaveError(e, err)) return; // storage full: the editor stays open
      throw e;
    }
    closeDebtModal();
    setFlash([plan.a.id], "new", "debts", [plan.a.personId]); // insertSingleDebt gave it its id
    rerenderActiveDebtView();
    return;
  }
  // Show confirmation modal; if user confirms, commit both records.
  openSplitConfirmModal(plan, defaultCurrency, personId);
}

function insertSingleDebt(rec) {
  const now = Date.now();
  rec.id = "debt_" + now.toString(36) + "_" + Math.random().toString(36).slice(2, 6);
  rec.createdAt = now;
  rec.updatedAt = now;
  store.debts.push(rec);
  commitStore(); // storage full throws StorageFullError (nothing written)
}

function rerenderActiveDebtView() {
  if (currentView === "dashboard" && currentMode === "debt") {
    renderDebtDashboard();
  } else if (currentView === "person-history") {
    renderPersonHistory(_currentHistoryPersonId);
  } else if (currentView === "debt-records") {
    renderDebtRecords();
  }
  consumeFlash("debts"); // a debt save's row flash (setFlash), one-shot
}

function openSplitConfirmModal(plan, defaultCurrency, personId) {
  const modal = document.getElementById("debtSplitModal");
  if (!modal) return;
  loadStore();
  const person = (store.settings.people || []).find((p) => p.id === personId);
  const personName = person ? person.name : "this person";

  const msg = document.getElementById("debtSplitMsg");
  msg.textContent = (plan.a.type === "paid-back"
    ? "This is more than what " + personName + " owes you."
    : "This is more than what you owe " + personName + ".")
    + " We'll split it into:";

  const dirLabelForSplit = (t) =>
    t === "lend" ? "Lend" :
    t === "borrow" ? "Borrow" :
    t === "paid-back" ? "Paid back" :
    t === "pay-back" ? "Pay back" :
    t;

  const fmtSplit = (rec) => rec.currency + " " +
    Number(rec.amount).toLocaleString(undefined, { maximumFractionDigits: 2 });

  document.getElementById("debtSplitPreview").innerHTML =
    '<div class="dbt-split-row is-settled">' +
      '<span class="dbt-split-idx">1.</span>' +
      '<span class="dbt-split-type">' + dirLabelForSplit(plan.a.type) + '</span>' +
      '<span class="dbt-split-amt">' + fmtSplit(plan.a) + '</span>' +
      '<span class="dbt-split-tag">· Settled</span>' +
    '</div>' +
    '<div class="dbt-split-row is-new">' +
      '<span class="dbt-split-idx">2.</span>' +
      '<span class="dbt-split-type">' + dirLabelForSplit(plan.b.type) + '</span>' +
      '<span class="dbt-split-amt">' + fmtSplit(plan.b) + '</span>' +
      '<span class="dbt-split-tag">(new)</span>' +
    '</div>';

  // Wire buttons (rewire each open to avoid stacking listeners — we use onclick assignment).
  document.getElementById("debtSplitCancel").onclick = () => closeSplitConfirmModal();
  document.getElementById("debtSplitClose").onclick  = () => closeSplitConfirmModal();
  document.getElementById("debtSplitConfirm").onclick = () => {
    // Commit A then B, with B.createdAt = A.createdAt + 1.
    const nowA = Date.now();
    const recA = Object.assign({}, plan.a, {
      id: "debt_" + nowA.toString(36) + "_" + Math.random().toString(36).slice(2, 6),
      createdAt: nowA, updatedAt: nowA,
    });
    const nowB = nowA + 1;
    const recB = Object.assign({}, plan.b, {
      id: "debt_" + nowB.toString(36) + "_" + Math.random().toString(36).slice(2, 6),
      createdAt: nowB, updatedAt: nowB,
    });
    loadStore();
    store.debts.push(recA, recB);
    // Storage full: both halves are one write, so neither landed — back
    // to the debt editor, still as typed, with the message in #debtError.
    if (!commitOrShow(document.getElementById("debtError"))) {
      closeSplitConfirmModal();
      return;
    }
    closeSplitConfirmModal();
    closeDebtModal();
    setFlash([recA.id, recB.id], "new", "debts", [recA.personId, recB.personId]);
    rerenderActiveDebtView();
  };

  modal.classList.remove("hidden");
  document.body.classList.add("modal-open");
}

function closeSplitConfirmModal() {
  const modal = document.getElementById("debtSplitModal");
  if (modal) modal.classList.add("hidden");
  // If the Add Debt modal is also closed, drop the body class. Otherwise keep it.
  const addModalOpen = !document.getElementById("debtModal").classList.contains("hidden");
  if (!addModalOpen) document.body.classList.remove("modal-open");
}

function deleteDebtFromModal() {
  if (!editingDebtId) return;
  if (!confirm("Delete this debt record?")) return;
  loadStore();
  store.debts = store.debts.filter((d) => d.id !== editingDebtId);
  // Storage full: nothing deleted — the top banner, the editor stays open.
  if (!commitOrShow()) return;
  closeDebtModal();
  if (currentView === "dashboard" && currentMode === "debt") {
    renderDebtDashboard();
  } else if (currentView === "person-history") {
    renderPersonHistory(_currentHistoryPersonId);
  } else if (currentView === "debt-records") {
    renderDebtRecords();
  }
}

// Double-tap guard: a second tap while the rate fetch runs is ignored.
document.getElementById("dbtSave")?.addEventListener("click", (e) =>
  runSave(e.currentTarget, saveDebtFromModal));
document.getElementById("dbtDelete")?.addEventListener("click", deleteDebtFromModal);

// Set in Task 11
let _currentHistoryPersonId = null;

// Share one or more debt records as PNGs via the system share sheet.
// Multiple records always go oldest-first (date asc, createdAt asc) so the
// receiver reads the history in chronological order; filenames get an index
// prefix so name-sorted galleries keep that order too.
// Falls back to per-file downloads only when Web Share with files is
// genuinely unsupported.
let _debtShareBusy = false;
// A not-counted debt (not in the default currency and not converted to it)
// has no balance in the default currency, so no card or statement can show
// one. Returns the refusal text, or "" when every selected debt is counted.
function notCountedShareMsg(list, def) {
  const n = countNotCounted(list, def);
  if (!n) return "";
  return n === 1
    ? "This record isn't in " + def + " yet, so its balance can't be shown. " +
      "Convert it in Settings → Currencies first."
    : n + " selected records aren't in " + def + " yet, so their balance can't be shown. " +
      "Convert them in Settings → Currencies first.";
}
// Debt order: date, then createdAt, then id (debts.js debtChronoCmp — the
// order every balance walk uses). Share/statement walk it oldest-first; the
// person history and debt records lists show its exact reverse, newest
// first, so equal-createdAt debts (one batch save) never swap places.
// Transition guard: an older cached debts.js has no debtChronoCmp — the
// pre-v102 order (no id tiebreak) applies for that one load.
// (Function declarations, not consts: hoisted, so usable from any render.)
function debtWalkCmp(a, b) {
  if (typeof debtChronoCmp === "function") return debtChronoCmp(a, b);
  return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.createdAt || 0) - (b.createdAt || 0);
}
function debtNewestCmp(a, b) { return debtWalkCmp(b, a); }
async function shareDebtRecords(debtList) {
  const list = (debtList || []).filter((d) => d && d.id);
  if (!list.length || _debtShareBusy) return;
  _debtShareBusy = true;
  try {
    loadStore();
    const peopleById = {};
    for (const p of (store.settings.people || [])) peopleById[p.id] = p;
    const defaultCurrency = (store.settings.defaultCurrency || "THB");
    const userName = (store.profile && store.profile.displayName) || "Me";
    const debtShareLanguage = store.settings.debtShareLanguage || "en";

    const refusal = notCountedShareMsg(list, defaultCurrency);
    if (refusal) { alert(refusal); return; }

    const ordered = list.slice().sort(debtWalkCmp);

    // Render sequentially — each card is a full-size canvas; parallel rendering
    // of a big selection would spike memory on iOS.
    const files = [];
    for (let i = 0; i < ordered.length; i++) {
      const debt = ordered[i];
      const person = peopleById[debt.personId]
        || { name: "(deleted person)", color: "#888", icon: "person" };
      const before = balanceBefore(store.debts || [], debt.id, peopleById, defaultCurrency);
      let blob;
      try {
        blob = await renderDebtCard({
          debt,
          person,
          personIconSvg: personIconSvg(person.icon || "person"),
          balanceBefore: before,
          defaultCurrency,
          userName,
          language: debtShareLanguage,
        });
      } catch (err) {
        console.error("renderDebtCard failed:", err);
        alert("Couldn't generate the image — try again.");
        return;
      }
      if (!blob) { alert("Couldn't generate the image — try again."); return; }
      const safeName = (person.name || "person").replace(/[^a-z0-9_-]+/gi, "-").toLowerCase();
      const prefix = ordered.length > 1 ? String(i + 1).padStart(2, "0") + "-" : "";
      const filename = "debt-" + prefix + safeName + "-" + (debt.date || "record") + ".png";
      files.push(new File([blob], filename, { type: "image/png" }));
    }

    try {
      if (navigator.canShare && navigator.canShare({ files })) {
        // files only — adding title/text causes some iOS targets to save extra files
        await navigator.share({ files });
        return;
      }
      // Share with files genuinely unsupported → download fallback (oldest first).
      files.forEach((f) => _downloadBlob(f, f.name));
    } catch (err) {
      // AbortError = user cancelled the share sheet — stay quiet. Any other
      // failure (expired user gesture after a long render, double-tap): tell
      // the user instead of bursting N surprise downloads.
      if (err && err.name === "AbortError") return;
      alert("Sharing failed — try again or select fewer records.");
    }
  } finally {
    _debtShareBusy = false;
  }
}

// Share 2+ of ONE person's records as a single statement PNG (select mode on
// either debt screen, whenever the selection is all one person's). Same busy
// guard, alerts and share/fallback rules as shareDebtRecords; the footer shows
// the outstanding right after the newest selected record.
async function shareDebtStatement(debtList) {
  const list = (debtList || []).filter((d) => d && d.id);
  if (!list.length || _debtShareBusy) return;
  _debtShareBusy = true;
  try {
    loadStore();
    const peopleById = {};
    for (const p of (store.settings.people || [])) peopleById[p.id] = p;
    const defaultCurrency = (store.settings.defaultCurrency || "THB");
    const userName = (store.profile && store.profile.displayName) || "Me";
    const debtShareLanguage = store.settings.debtShareLanguage || "en";

    const refusal = notCountedShareMsg(list, defaultCurrency);
    if (refusal) { alert(refusal); return; }

    const ordered = list.slice().sort(debtWalkCmp);
    const first = ordered[0];
    const last = ordered[ordered.length - 1];
    const person = peopleById[last.personId]
      || { name: "(deleted person)", color: "#888", icon: "person" };
    const balanceAfter = balanceAfterRecord(store.debts || [], last.id, defaultCurrency);

    let blob;
    try {
      blob = await renderStatementCard({
        debts: list,
        person,
        personIconSvg: personIconSvg(person.icon || "person"),
        balanceAfter,
        defaultCurrency,
        userName,
        language: debtShareLanguage,
      });
    } catch (err) {
      if (err && err.code === "STATEMENT_TOO_TALL") {
        alert("Too many records for one image — select fewer and share them in parts.");
        return;
      }
      console.error("renderStatementCard failed:", err);
      alert("Couldn't generate the image — try again.");
      return;
    }
    if (!blob) { alert("Couldn't generate the image — try again."); return; }
    const safeName = (person.name || "person").replace(/[^a-z0-9_-]+/gi, "-").toLowerCase();
    const filename = "statement-" + safeName + "-" + (first.date || "record")
      + "-to-" + (last.date || "record") + ".png";
    const file = new File([blob], filename, { type: "image/png" });

    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        // files only — adding title/text causes some iOS targets to save extra files
        await navigator.share({ files: [file] });
        return;
      }
      // Share with files genuinely unsupported → download fallback.
      _downloadBlob(file, file.name);
    } catch (err) {
      // AbortError = user cancelled the share sheet — stay quiet.
      if (err && err.name === "AbortError") return;
      alert("Sharing failed — try again or select fewer records.");
    }
  } finally {
    _debtShareBusy = false;
  }
}

// Back-compat wrapper — the per-row share buttons call this with one record.
async function shareDebtRecord(debt) {
  return shareDebtRecords([debt]);
}

// Tiny shared helper for blob downloads (mirrors downloadBackup pattern).
function _downloadBlob(blob, filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function renderPersonHistory(personId) {
  if (!personId) return;
  loadStore();
  const p = (store.settings.people || []).find((x) => x.id === personId);
  if (!p) {
    // Person was deleted while view was open — bounce back to dashboard.
    showView("dashboard");
    return;
  }
  document.getElementById("phName").textContent = p.name;
  const phIc = document.getElementById("phIc");
  phIc.style.background = p.color;
  phIc.innerHTML = personIconSvg(p.icon || "person");

  // Outstanding label
  const peopleById = {};
  for (const x of store.settings.people) peopleById[x.id] = x;
  const balances = personBalances(store.debts || [], peopleById, store.settings.defaultCurrency || "THB");
  const row = balances.get(personId);
  const cur = store.settings.defaultCurrency || "THB";
  const out = document.getElementById("phOutstanding");
  out.classList.remove("is-in", "is-out");
  if (!row || row.direction === "clear") {
    out.textContent = "All clear";
  } else if (row.direction === "they-owe") {
    out.textContent = "They owe you " + fmt(Math.abs(row.outstanding), cur);
    out.classList.add("is-in");
  } else {
    out.textContent = "You owe " + fmt(Math.abs(row.outstanding), cur);
    out.classList.add("is-out");
  }

  // Records list
  const list = document.getElementById("phList");
  const empty = document.getElementById("phEmpty");
  list.innerHTML = "";
  // Personal subset for both rendering AND settlement annotation.
  const personDebts = (store.debts || []).filter((d) => d.personId === personId);
  const settlementMap = annotateSettlements(personDebts, store.settings.defaultCurrency || "THB");
  renderNcWarn("phNcWarn", countNotCounted(personDebts, cur));

  // Display order is newest-first (opposite of chronological).
  const rows = personDebts.slice().sort(debtNewestCmp);
  lastPhRows = rows;
  // Prune selected ids that fell out of the visible set
  const visibleIds = new Set(rows.map((r) => r.id));
  [...debtSelected].forEach((id) => !visibleIds.has(id) && debtSelected.delete(id));
  if (!rows.length) {
    empty.classList.remove("hidden");
    dbtUpdateSelUI();
    // Several callers (edit/add/delete/split, via rerenderActiveDebtView or
    // its inline equivalent in deleteDebtFromModal) re-render this screen
    // without calling updateFabs() themselves — call it here so #phShareBtn
    // always reflects the just-rendered (possibly now-empty) list.
    updateFabs();
    return;
  }
  empty.classList.add("hidden");
  // Helpers for the row chrome.
  const dirLabel = (t) =>
    t === "lend" ? "Lent" :
    t === "paid-back" ? "Paid back" :
    t === "pay-back" ? "Paid back" :
    "Borrowed";
  const dirClass = (t) => (t === "lend" || t === "pay-back") ? "is-in" : "is-out";
  for (const d of rows) {
    const card = document.createElement("div");
    card.className = "dbt-history-row " + dirClass(d.type)
      + (debtMultiSelect && debtSelected.has(d.id) ? " selected" : "");
    card.dataset.id = d.id; // the row flash finds it (playFlash)
    // Counted: amount in the default currency (+ original when converted).
    // Not counted: original amount + "not counted · not in <DEF>".
    const amt = rowAmount(d, "dbt-orig");
    const amtStr = amt.main;
    const origLine = amt.sub;
    const settled = settlementMap.get(d.id);
    const settledBadge = (settled && settled.settled)
      ? '<span class="dbt-settled">Settled</span>'
      : '';
    card.innerHTML =
      '<span class="dbt-dir">' + dirLabel(d.type) + '</span>' +
      '<div class="dbt-mid">' +
        '<div class="dbt-date">' + formatDate(d.date) + settledBadge + '</div>' +
        (d.notes ? '<div class="dbt-notes">' + escapeHtml(d.notes) + '</div>' : '') +
      '</div>' +
      '<div class="dbt-right">' +
        '<span class="dbt-amt">' + amtStr + '</span>' +
        origLine +
      '</div>' +
      // Share button — only when not in multi-select mode (the bar shares instead).
      (debtMultiSelect ? '' :
        '<button type="button" class="dbt-share" aria-label="Share record">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
            'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M12 3v12"/>' +
            '<path d="M7 8l5-5 5 5"/>' +
            '<path d="M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>' +
          '</svg>' +
        '</button>');
    if (debtMultiSelect) {
      const chk = document.createElement("input");
      chk.type = "checkbox";
      chk.className = "rec-check";
      chk.checked = debtSelected.has(d.id);
      chk.tabIndex = -1;
      card.prepend(chk);
    }
    card.addEventListener("click", () => {
      if (debtMultiSelect) {
        // The selection is always one gap-free block, so a tap can change
        // several rows — re-render (it refreshes the count and bar too).
        const next = blockSelect(debtSelectRows().map((r) => r.id), debtSelected, d.id);
        debtSelected.clear();
        next.forEach((id) => debtSelected.add(id));
        rerenderActiveDebtView();
      } else {
        openDebtModal(d);
      }
    });
    const shareBtn = card.querySelector(".dbt-share");
    if (shareBtn) {
      shareBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();   // don't trigger the row's edit handler
        shareDebtRecord(d);
      });
    }
    list.appendChild(card);
  }
  dbtUpdateSelUI();
  // See the empty-list branch above — some callers never call updateFabs()
  // after re-rendering this screen, so it's called here on every path.
  updateFabs();
}

document.getElementById("phBack")?.addEventListener("click", () => {
  if (debtMultiSelect) { dbtExitMulti(); return; }
  _currentHistoryPersonId = null;
  showView("dashboard");
});

/* ================================================================
   DebtTrakr — View All Records (parallel to MuniTrakr's view-records)
   ================================================================ */

let debtMultiSelect = false;
let debtSelected = new Set();
let debtRecFilter = new Set();      // Set<personId> filtering the list
let lastDbtRows = [];               // currently-visible (post-filter) debt records
let lastPhRows = [];                // the open person's records, display order

// Rows the select mode acts on — whichever of its two screens is showing.
function debtSelectRows() {
  return currentView === "person-history" ? lastPhRows : lastDbtRows;
}

function renderDebtRecords() {
  loadStore();
  const peopleById = {};
  for (const p of (store.settings.people || [])) peopleById[p.id] = p;

  // Top summary cards (mirror dashboard math)
  const balances = personBalances(store.debts || [], peopleById, store.settings.defaultCurrency || "THB");
  const { totalLend, totalBorrow } = totalsAcrossPeople(balances);
  const cur = store.settings.defaultCurrency || "THB";
  document.getElementById("dbtRecTotalLend").textContent = fmt(totalLend);
  document.getElementById("dbtRecTotalBorrow").textContent = fmt(totalBorrow);
  document.querySelector("#dbtRecCardLend .muted").textContent = "Total Lend · " + cur;
  document.querySelector("#dbtRecCardBorrow .muted").textContent = "Total Borrow · " + cur;
  if (typeof fitText === "function") {
    fitText(document.getElementById("dbtRecTotalLend"), 22, 11);
    fitText(document.getElementById("dbtRecTotalBorrow"), 22, 11);
  }
  // Same scope as the totals above: debts of deleted people are left out.
  renderNcWarn("dbtRecNcWarn", countNotCounted((store.debts || []).filter((d) => d && peopleById[d.personId]), cur));

  // Compute the visible list (filter by selected people if any)
  let rows = (store.debts || []).slice();
  if (debtRecFilter.size) rows = rows.filter((d) => debtRecFilter.has(d.personId));
  // Newest first
  rows.sort(debtNewestCmp);
  lastDbtRows = rows;

  document.getElementById("dbtRecCount").textContent = rows.length;
  document.getElementById("dbtRecFilterBtn").classList.toggle("on", debtRecFilter.size > 0);

  // Settlement annotations for the "Settled" badge in each row
  const settlementMap = annotateSettlements(store.debts || [], store.settings.defaultCurrency || "THB");

  const wrap = document.getElementById("dbtRecList");
  wrap.classList.toggle("select-mode", debtMultiSelect);
  document.getElementById("dbtRecEmpty").classList.toggle("hidden", rows.length > 0);
  wrap.innerHTML = "";

  // Prune selected ids that fell out of the visible set
  const visibleIds = new Set(rows.map((r) => r.id));
  [...debtSelected].forEach((id) => !visibleIds.has(id) && debtSelected.delete(id));

  const dirLabel = (t) =>
    t === "lend" ? "Lent" :
    t === "paid-back" ? "Paid back" :
    t === "pay-back" ? "Paid back" :
    "Borrowed";
  const dirClass = (t) => (t === "lend" || t === "pay-back") ? "is-in" : "is-out";

  for (const d of rows) {
    const p = peopleById[d.personId];
    const el = document.createElement("div");
    el.className = "rec" + (debtMultiSelect && debtSelected.has(d.id) ? " selected" : "");
    el.dataset.id = d.id; // the row flash finds it (playFlash)
    if (debtMultiSelect) {
      const chk = document.createElement("input");
      chk.type = "checkbox";
      chk.className = "rec-check";
      chk.checked = debtSelected.has(d.id);
      chk.tabIndex = -1;
      el.appendChild(chk);
    }
    const inner = document.createElement("div");
    inner.style.cssText = "display:flex;gap:12px;flex:1;min-width:0;align-items:flex-start";
    const sign = (d.type === "lend" || d.type === "pay-back") ? "+" : "-";
    const amt = rowAmount(d, "rec-orig");
    const amtStr = sign + amt.main;
    const origLine = amt.sub;
    const settled = settlementMap.get(d.id);
    const settledBadge = (settled && settled.settled)
      ? ' <span class="dbt-settled">Settled</span>'
      : '';
    const personName = p ? escapeHtml(p.name) : '(deleted person)';
    const personColor = p ? p.color : '#444';
    const personIcon  = p ? (p.icon || "person") : "person";
    inner.innerHTML =
      '<div class="rec-ico" style="background:' + personColor + '">' +
        personIconSvg(personIcon, "rec-ico-svg") +
      '</div>' +
      '<div class="rec-body">' +
        '<div class="rec-cat">' + personName + '</div>' +
        '<div class="rec-sub"><span class="dbt-dir-inline ' + dirClass(d.type) + '">' + dirLabel(d.type) + '</span>' + settledBadge + '</div>' +
        (d.notes ? '<div class="rec-notes">' + escapeHtml(d.notes) + '</div>' : '') +
      '</div>' +
      '<div class="rec-right">' +
        '<div class="rec-amt ' + ((d.type === "lend" || d.type === "pay-back") ? "amt-in" : "amt-out") + '">' + amtStr + '</div>' +
        origLine +
        '<div class="rec-date">' + formatDate(d.date) + '</div>' +
      '</div>';
    el.appendChild(inner);
    // Share button — only when not in multi-select mode (avoids tap conflicts
    // and visual clutter while the user is bulk-selecting rows to share or delete).
    if (!debtMultiSelect) {
      const shareBtn = document.createElement("button");
      shareBtn.type = "button";
      shareBtn.className = "dbt-share";
      shareBtn.setAttribute("aria-label", "Share record");
      shareBtn.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
          'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
          '<path d="M12 3v12"/>' +
          '<path d="M7 8l5-5 5 5"/>' +
          '<path d="M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>' +
        '</svg>';
      shareBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        shareDebtRecord(d);
      });
      el.appendChild(shareBtn);
    }
    el.addEventListener("click", () => {
      if (debtMultiSelect) {
        // The selection is always one gap-free block, so a tap can change
        // several rows — re-render (it refreshes the count and bar too).
        const next = blockSelect(debtSelectRows().map((r) => r.id), debtSelected, d.id);
        debtSelected.clear();
        next.forEach((id) => debtSelected.add(id));
        rerenderActiveDebtView();
      } else {
        openDebtModal(d);
      }
    });
    wrap.appendChild(el);
  }
  dbtUpdateSelUI();
}

function buildDebtFilterMenu() {
  const menu = document.getElementById("dbtRecFilterMenu");
  if (!menu) return;
  loadStore();
  const people = store.settings.people || [];
  if (!people.length) {
    menu.innerHTML = '<div class="muted" style="padding:12px">No people yet.</div>';
    return;
  }
  menu.innerHTML = people.map((p) =>
    '<label class="filter-opt">' +
      '<input type="checkbox" data-id="' + p.id + '" ' + (debtRecFilter.has(p.id) ? "checked" : "") + ' />' +
      '<span class="pick-ico" style="background:' + p.color + '">' + personIconSvg(p.icon || "person") + '</span>' +
      '<span>' + escapeHtml(p.name) + '</span>' +
    '</label>'
  ).join("") +
    '<button type="button" class="filter-clear" id="dbtRecFilterClear">Clear filters</button>';

  menu.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
    cb.addEventListener("change", (e) => {
      e.stopPropagation();
      const id = cb.dataset.id;
      if (debtRecFilter.has(id)) debtRecFilter.delete(id);
      else debtRecFilter.add(id);
      // A new filter is a new list — start a new selection so the block never has gaps.
      if (debtMultiSelect) debtSelected.clear();
      renderDebtRecords();
    });
  });
  document.getElementById("dbtRecFilterClear")?.addEventListener("click", () => {
    debtRecFilter.clear();
    // A new filter is a new list — start a new selection so the block never has gaps.
    if (debtMultiSelect) debtSelected.clear();
    buildDebtFilterMenu();
    renderDebtRecords();
  });
  // Keep menu open when clicking labels/checkboxes
  menu.addEventListener("click", (e) => e.stopPropagation());
}

function dbtUpdateSelUI() {
  const n = debtSelected.size;
  const rows = debtSelectRows();
  const sc = document.getElementById(currentView === "person-history" ? "phSelCount" : "dbtSelCount");
  if (sc) {
    sc.textContent = n + " selected";
    sc.classList.toggle("hidden", !debtMultiSelect);
  }
  const delBtn = document.getElementById("dbtMsDelete");
  if (delBtn) delBtn.disabled = n === 0;
  const shareBtn = document.getElementById("dbtMsShare");
  if (shareBtn) shareBtn.disabled = n === 0;
  const shareLabel = document.getElementById("dbtMsShareLabel");
  if (shareLabel) shareLabel.textContent = n > 0 ? "Share " + n : "Share";
  const allBtn = document.getElementById("dbtMsAll");
  if (allBtn) {
    const allSel = rows.length > 0 && n === rows.length;
    allBtn.classList.toggle("on", allSel);
  }
}

function dbtEnterMulti() {
  debtMultiSelect = true;
  debtSelected.clear();
  rerenderActiveDebtView();
  updateFabs();
}
function dbtExitMulti() {
  debtMultiSelect = false;
  debtSelected.clear();
  rerenderActiveDebtView();
  updateFabs();
}

// Wire entry point + view buttons
document.getElementById("viewAllDebtBtn")?.addEventListener("click", () => showView("debt-records"));
document.getElementById("dbtRecBack")?.addEventListener("click", () => {
  if (debtMultiSelect) { dbtExitMulti(); return; }
  showView("dashboard");
});
document.getElementById("dbtRecFilterBtn")?.addEventListener("click", (e) => {
  e.stopPropagation();
  const menu = document.getElementById("dbtRecFilterMenu");
  if (!menu) return;
  if (menu.classList.contains("hidden")) {
    buildDebtFilterMenu();
    menu.classList.remove("hidden");
  } else {
    menu.classList.add("hidden");
  }
});
// Outside-click closes the filter menu
document.addEventListener("click", (e) => {
  const menu = document.getElementById("dbtRecFilterMenu");
  if (!menu || menu.classList.contains("hidden")) return;
  if (!e.target.closest("#dbtRecFilterMenu") && !e.target.closest("#dbtRecFilterBtn")) {
    menu.classList.add("hidden");
  }
});

// Multi-select wiring
document.getElementById("dbtMultiBtn")?.addEventListener("click", dbtEnterMulti);
document.getElementById("phShareBtn")?.addEventListener("click", dbtEnterMulti);
document.getElementById("dbtMsCancel")?.addEventListener("click", dbtExitMulti);
document.getElementById("dbtMsAll")?.addEventListener("click", () => {
  const rows = debtSelectRows();
  const allSel = rows.length > 0 && debtSelected.size === rows.length;
  debtSelected.clear();
  if (!allSel) rows.forEach((r) => debtSelected.add(r.id));
  rerenderActiveDebtView();
});
document.getElementById("dbtMsDelete")?.addEventListener("click", () => {
  // Only what's actually listed and selected (like Share), not stale ids.
  const delIds = new Set(debtSelectRows().filter((r) => debtSelected.has(r.id)).map((r) => r.id));
  if (!delIds.size) return;
  if (!confirm("Delete " + delIds.size + " debt record(s)? This can't be undone.")) return;
  loadStore();
  store.debts = (store.debts || []).filter((d) => !delIds.has(d.id));
  // Storage full: nothing deleted — the top banner, the selection stays.
  if (!commitOrShow()) return;
  debtSelected.clear();
  // Stay in multi-select mode but re-render
  rerenderActiveDebtView();
});
document.getElementById("dbtMsShare")?.addEventListener("click", () => {
  if (!debtSelected.size) return;
  // Selection survives the share (non-destructive) — stay in multi-select.
  const selectedRows = debtSelectRows().filter((r) => debtSelected.has(r.id));
  // 2+ records that all belong to one person go as ONE statement image — on
  // either screen; 1 record, or records spanning several people, go as
  // separate cards.
  if (selectedRows.length >= 2
      && selectedRows.every((r) => r.personId === selectedRows[0].personId)) {
    shareDebtStatement(selectedRows);
  } else {
    shareDebtRecords(selectedRows);
  }
});
