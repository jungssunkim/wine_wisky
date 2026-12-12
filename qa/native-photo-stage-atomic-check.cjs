const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");

// Isolated browser context: no user collection or persistent profile is touched.
(async () => {
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:5173");
    const result = await page.evaluate(async () => {
      const photos = await import("/src/lib/nativePhotoStore.ts");
      const good = "data:image/png;base64,AQID";
      const bad = "data:image/png;base64,INVALID!";
      const count = () => new Promise((resolve, reject) => {
        const open = indexedDB.open("cabinet-photo-v1", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("photos");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("photos", "readonly");
          const req = tx.objectStore("photos").count();
          tx.oncomplete = () => { resolve(req.result); db.close(); };
          tx.onerror = () => { reject(tx.error); db.close(); };
        };
      });
      const before = await count();
      let rejected = false;
      try {
        await photos.stageLegacyBottlePhotos([
          { id: "valid", bottleImageUrl: good },
          { id: "corrupt", bottleImageUrl: bad }
        ]);
      } catch { rejected = true; }
      const afterInvalid = await count();
      const bottles = [{ id: "valid", bottleImageUrl: good, journal: [{ note: "keep" }] }];
      const staged = await photos.stageLegacyBottlePhotos(bottles);
      const countAfterValid = await count();
      await photos.verifyStagedPhotoManifest(bottles, staged);
      // A forged manifest must never authorize a reference switch or backup.
      const forgedManifests = [
        [],
        [...staged, staged[0]],
        [{ ...staged[0], bottleId: "other" }],
        [{ ...staged[0], photoId: "not-a-uuid" }],
        [null],
        [{ ...staged[0], field: "unexpected" }],
        [{ ...staged[0], photoId: null }]
      ];
      // UUIDs are case-insensitive identifiers. A manifest must not reuse one
      // stored photo for two fields by changing only letter case.
      const sharedUuid = "abcdef12-3456-4abc-8def-123456789abc";
      const caseAliasBottles = [{ id: "case-alias", bottleImageUrl: good, originalBottleImageUrl: good }];
      const caseAliasManifest = [
        { bottleId: "case-alias", field: "bottleImageUrl", photoId: sharedUuid },
        { bottleId: "case-alias", field: "originalBottleImageUrl", photoId: sharedUuid.toUpperCase() }
      ];
      let caseAliasRejected = false;
      try { photos.validateStagedPhotoManifest(caseAliasBottles, caseAliasManifest); }
      catch { caseAliasRejected = true; }
      const forgedRejected = [];
      for (const forged of forgedManifests) {
        let verifyFailed = false;
        let backupFailed = false;
        try { await photos.verifyStagedPhotoManifest(bottles, forged); } catch { verifyFailed = true; }
        try { await photos.createLegacyPhotoBackupCopy(bottles, forged); } catch { backupFailed = true; }
        forgedRejected.push(verifyFailed && backupFailed);
      }
      // Malformed caller-owned arrays must fail before any IndexedDB read or
      // snapshot replacement; preserve the existing staged photo count.
      const malformedInputs = [
        [null, staged],
        [[null], staged],
        [[undefined], staged],
        [bottles, null],
        [bottles, [null]]
      ];
      const malformedRejected = [];
      const countBeforeMalformed = await count();
      for (const [source, manifest] of malformedInputs) {
        let verifyFailed = false;
        let backupFailed = false;
        try { await photos.verifyStagedPhotoManifest(source, manifest); } catch { verifyFailed = true; }
        try { await photos.createLegacyPhotoBackupCopy(source, manifest); } catch { backupFailed = true; }
        malformedRejected.push(verifyFailed && backupFailed);
      }
      const countAfterMalformed = await count();
      const backup = await photos.createLegacyPhotoBackupCopy(bottles, staged);
      backup[0].journal[0].note = "changed only in copy";
      // Exercise both allowed manifest fields: TypeScript must narrow the key,
      // and verification must read the matching original rather than the other photo.
      const dualBottles = [{ id: "dual", bottleImageUrl: good,
        originalBottleImageUrl: "data:image/png;base64,BAUG" }];
      const dualStaged = await photos.stageLegacyBottlePhotos(dualBottles);
      const countAfterDual = await count();
      await photos.verifyStagedPhotoManifest(dualBottles, dualStaged);
      const dualBackup = await photos.createLegacyPhotoBackupCopy(dualBottles, dualStaged);
      const dualFieldsPreserved = dualStaged.length === 2 &&
        dualBackup[0].bottleImageUrl === dualBottles[0].bottleImageUrl &&
        dualBackup[0].originalBottleImageUrl === dualBottles[0].originalBottleImageUrl;
      // Simulate a same-size, same-MIME stored-photo corruption. A metadata-only
      // comparison must not accept the substituted bytes or export them.
      const tamper = await new Promise((resolve, reject) => {
        const open = indexedDB.open("cabinet-photo-v1", 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("photos", "readwrite");
          tx.objectStore("photos").put(new Blob([new Uint8Array([3, 2, 1])], { type: "image/png" }), staged[0].photoId);
          tx.oncomplete = () => { db.close(); resolve(true); };
          tx.onerror = () => { db.close(); reject(tx.error); };
        };
      });
      let verifyRejected = false;
      let exportRejected = false;
      try { await photos.verifyStagedPhotoManifest(bottles, staged); } catch { verifyRejected = true; }
      try { await photos.createLegacyPhotoBackupCopy(bottles, staged); } catch { exportRejected = true; }
      return {
        rejected, before, afterInvalid, countAfterValid, countAfterDual, afterValid: await count(),
        stagedCount: staged.length,
        backupPhoto: backup[0].bottleImageUrl,
        originalPhoto: bottles[0].bottleImageUrl,
        originalJournal: bottles[0].journal[0].note,
        tamper, verifyRejected, exportRejected, forgedRejected, dualFieldsPreserved,
        malformedRejected, countBeforeMalformed, countAfterMalformed, caseAliasRejected
      };
    });
    assert.equal(result.rejected, true, "Corrupt later photo must reject entire staging batch");
    assert.equal(result.afterInvalid, result.before, "Prevalidation must not write partial photos");
    assert.equal(result.countAfterValid, result.before + 1, "Single-photo staging must persist exactly one photo");
    assert.equal(result.countAfterDual, result.countAfterValid + 2, "Dual-field staging must persist exactly two additional photos");
    assert.equal(result.afterValid, result.countAfterDual, "Verification, backup and tamper checks must not create extra photos");
    assert.equal(result.stagedCount, 1);
    assert.equal(result.backupPhoto, result.originalPhoto, "Legacy backup must preserve photo bytes");
    assert.equal(result.originalJournal, "keep", "Backup copy must not alias nested live data");
    assert.deepEqual(result.forgedRejected, [true, true, true, true, true, true, true], "Incomplete, duplicate or forged manifests must be rejected");
    assert.deepEqual(result.malformedRejected, [true, true, true, true, true], "Malformed verification inputs must reject safely");
    assert.equal(result.countBeforeMalformed, result.countAfterMalformed, "Malformed inputs must not write photos");
    assert.equal(result.dualFieldsPreserved, true, "Both manifest photo fields must round-trip through legacy backup");
    assert.equal(result.caseAliasRejected, true, "Case-variant UUID aliases must not share a staged photo");
    assert.equal(result.tamper, true);
    assert.equal(result.verifyRejected, true, "Same-size tampered photo must fail verification");
    assert.equal(result.exportRejected, true, "Tampered photo must never enter a legacy backup");
    console.log("Photo staging atomicity and legacy backup isolation: passed");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
