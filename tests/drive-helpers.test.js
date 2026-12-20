const { test, assert } = require("./_lib");
const H = require("../public/finance-helpers");

const DAY = 24 * 3600 * 1000;

test("isStoreEmpty: non-objects and stores without records/debts are empty", () => {
  assert.equal(H.isStoreEmpty(null), true);
  assert.equal(H.isStoreEmpty(undefined), true);
  assert.equal(H.isStoreEmpty("x"), true);
  assert.equal(H.isStoreEmpty({}), true);
  assert.equal(H.isStoreEmpty({ records: [], debts: [] }), true);
  assert.equal(H.isStoreEmpty({ records: "no", debts: {} }), true);
  assert.equal(H.isStoreEmpty({ settings: { a: 1 }, people: [{ id: 1 }], categories: [1], recurring: [1] }), true);
});

test("isStoreEmpty: records or debts make it non-empty", () => {
  assert.equal(H.isStoreEmpty({ records: [{ id: 1 }] }), false);
  assert.equal(H.isStoreEmpty({ records: [], debts: [{ id: 1 }] }), false);
});

test("driveBackupName: local calendar date, zero-padded", () => {
  assert.equal(H.driveBackupName(new Date(2026, 0, 5, 23, 59)), "munitrakr-backup-2026-01-05.json");
  assert.equal(H.driveBackupName(new Date(2026, 11, 20, 0, 0)), "munitrakr-backup-2026-12-20.json");
});

test("parseDriveBackupName: valid, kept, other and impossible dates", () => {
  assert.equal(H.parseDriveBackupName("munitrakr-backup-2026-12-20.json"), "2026-12-20");
  assert.equal(H.parseDriveBackupName("munitrakr-backup-2024-02-29.json"), "2024-02-29");
  assert.equal(H.parseDriveBackupName("munitrakr-backup-2026-12-20-kept.json"), null);
  assert.equal(H.parseDriveBackupName("munitrakr-backup-2026-02-30.json"), null);
  assert.equal(H.parseDriveBackupName("munitrakr-backup-2026-13-01.json"), null);
  assert.equal(H.parseDriveBackupName("munitrakr-backup-2026-00-10.json"), null);
  assert.equal(H.parseDriveBackupName("munitrakr-backup-2025-02-29.json"), null);
  assert.equal(H.parseDriveBackupName("x-munitrakr-backup-2026-12-20.json"), null);
  assert.equal(H.parseDriveBackupName("munitrakr-backup-2026-12-20.json.bak"), null);
  assert.equal(H.parseDriveBackupName(null), null);
  assert.equal(H.parseDriveBackupName(5), null);
});

test("keptBackupName", () => {
  assert.equal(H.keptBackupName("2026-12-20"), "munitrakr-backup-2026-12-20-kept.json");
});

test("pickBackupsToDelete: keeps newest N, ignores unparseable, no mutation", () => {
  const f = (id, d) => ({ id, name: "munitrakr-backup-" + d + ".json" });
  const files = [f("a", "2026-01-01"), f("b", "2026-01-03"), { id: "k", name: "munitrakr-backup-2025-01-01-kept.json" },
    f("c", "2026-01-02"), { id: "z", name: "other.json" }];
  const copy = files.slice();
  const del = H.pickBackupsToDelete(files, 2);
  assert.deepEqual(del.map((x) => x.id), ["a"]);
  assert.deepEqual(files, copy);
  assert.equal(del[0], files[0]);
  assert.deepEqual(H.pickBackupsToDelete(files, 3), []);
  assert.deepEqual(H.pickBackupsToDelete(files, 0).map((x) => x.id), ["b", "c", "a"]);
  assert.deepEqual(H.pickBackupsToDelete([], 2), []);
});

test("pickBackupsToDelete: default keep is 30; ties keep input order", () => {
  const files = [];
  for (let i = 1; i <= 31; i++) files.push({ id: "f" + i, name: H.driveBackupName(new Date(2026, 0, i)) });
  assert.deepEqual(H.pickBackupsToDelete(files).map((x) => x.id), ["f1"]);
  const t = [{ id: "x", name: "munitrakr-backup-2026-01-01.json" }, { id: "y", name: "munitrakr-backup-2026-01-01.json" }];
  assert.deepEqual(H.pickBackupsToDelete(t, 1).map((x) => x.id), ["y"]);
});

test("latestBackup", () => {
  const f = (id, d) => ({ id, name: "munitrakr-backup-" + d + ".json" });
  assert.equal(H.latestBackup([f("a", "2026-01-01"), f("b", "2026-03-01"), { id: "z", name: "x" }]).id, "b");
  assert.equal(H.latestBackup([{ id: "z", name: "x" }]), null);
  assert.equal(H.latestBackup([]), null);
  assert.equal(H.latestBackup(null), null);
});

test("shouldAutoBackup", () => {
  const now = 10 * DAY;
  const base = { connected: true, online: true, empty: false, running: false, checkPending: false, dirty: false, lastSuccessAt: now - 1000, now, trigger: "change" };
  const t = (o) => H.shouldAutoBackup(Object.assign({}, base, o));
  for (const k of [{ connected: false }, { online: false }, { empty: true }, { running: true }, { checkPending: true }]) {
    assert.equal(t(Object.assign({ dirty: true, trigger: "manual" }, k)), false);
  }
  assert.equal(t({ trigger: "manual" }), true);
  assert.equal(t({ trigger: "change" }), false);
  assert.equal(t({ trigger: "change", dirty: true }), true);
  assert.equal(t({ trigger: "hidden" }), false);
  assert.equal(t({ trigger: "hidden", dirty: true }), true);
  assert.equal(t({ trigger: "visible" }), false);
  assert.equal(t({ trigger: "launch", dirty: true }), true);
  assert.equal(t({ trigger: "visible", lastSuccessAt: 0 }), true);
  assert.equal(t({ trigger: "launch", lastSuccessAt: null }), true);
  assert.equal(t({ trigger: "launch", lastSuccessAt: now - DAY }), false);
  assert.equal(t({ trigger: "launch", lastSuccessAt: now - DAY - 1 }), true);
});

test("relativeBackupTime", () => {
  const now = new Date(2026, 5, 15, 12, 0, 0).getTime();
  const fmt = (d) => "FMT:" + d.getFullYear();
  const r = (ms) => H.relativeBackupTime(ms, now, fmt);
  assert.equal(r(now - 30 * 1000), "just now");
  assert.equal(r(now + 5 * 60 * 1000), "just now");
  assert.equal(r(now - 60 * 1000), "1 min ago");
  assert.equal(r(now - 5 * 60 * 1000), "5 min ago");
  assert.equal(r(now - 59 * 60 * 1000), "59 min ago");
  assert.equal(r(now - 60 * 60 * 1000), "1 h ago");
  assert.equal(r(now - 5 * 3600 * 1000), "5 h ago");
  assert.equal(r(new Date(2026, 5, 14, 23, 0).getTime()), "yesterday");
  assert.equal(r(new Date(2026, 5, 14, 9, 0).getTime()), "yesterday");
  assert.equal(r(new Date(2026, 5, 13, 23, 0).getTime()), "FMT:2026");
  // same day but late evening vs just after midnight
  const n2 = new Date(2026, 5, 15, 0, 30).getTime();
  assert.equal(H.relativeBackupTime(new Date(2026, 5, 14, 23, 50).getTime(), n2, fmt), "40 min ago");
  assert.equal(H.relativeBackupTime(new Date(2026, 5, 14, 22, 0).getTime(), n2, fmt), "yesterday");
  // month and year boundaries
  const n3 = new Date(2026, 0, 1, 10, 0).getTime();
  assert.equal(H.relativeBackupTime(new Date(2025, 11, 31, 8, 0).getTime(), n3, fmt), "yesterday");
  const n4 = new Date(2026, 2, 1, 10, 0).getTime();
  assert.equal(H.relativeBackupTime(new Date(2026, 1, 28, 8, 0).getTime(), n4, fmt), "yesterday");
});

test("syncButtonState: order of checks", () => {
  const base = { connected: true, revoked: false, dirty: false, running: false, checkPending: false, lastErrorKind: null, online: true };
  const s = (o) => H.syncButtonState(Object.assign({}, base, o));
  assert.equal(s({ connected: false }), "hidden");
  assert.equal(s({ connected: false, revoked: true }), "problem");
  assert.equal(s({ revoked: true, running: true }), "problem");
  assert.equal(s({ lastErrorKind: "drive" }), "problem");
  assert.equal(s({ lastErrorKind: "server", running: true }), "problem");
  assert.equal(s({ lastErrorKind: "revoked" }), "problem");
  assert.equal(s({ running: true, dirty: true, online: false }), "busy");
  assert.equal(s({ lastErrorKind: "offline" }), "offline");
  assert.equal(s({ online: false, dirty: true }), "offline");
  assert.equal(s({ online: false, checkPending: true }), "offline");
  assert.equal(s({ online: false }), "ok");
  assert.equal(s({ dirty: true }), "pending");
  assert.equal(s({ checkPending: true }), "pending");
  assert.equal(s({}), "ok");
});

test("humanSize", () => {
  assert.equal(H.humanSize(0), "<1 KB");
  assert.equal(H.humanSize(1023), "<1 KB");
  assert.equal(H.humanSize(1024), "1 KB");
  assert.equal(H.humanSize(470 * 1024 + 200), "470 KB");
  assert.equal(H.humanSize(1024 * 1024 - 1), "1024 KB");
  assert.equal(H.humanSize(1024 * 1024), "1.0 MB");
  assert.equal(H.humanSize(2.5 * 1024 * 1024), "2.5 MB");
});
