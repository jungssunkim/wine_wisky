const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");

// Corrupt late input must never leave partially staged photos.
(async () => {
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:5173");
    const result = await page.evaluate(async () => {
      const photos = await import("/src/lib/nativePhotoStore.ts");
      const before = await photos.inspectNativePhotoStorage();
      const valid = "data:image/png;base64,AQID";
      const invalid = [
        "data:image/png;base64,AQI=" + "=",
        "data:image/png;base64,AQID!",
        "data:image/png;base64,AQI",
        "data:image/svg+xml;base64,AQID"
      ];
      const failures = [];
      for (const [index, dataUrl] of invalid.entries()) {
        let rejected = false;
        try {
          await photos.stageLegacyBottlePhotos([
            { id: "valid-" + index, bottleImageUrl: valid },
            { id: "invalid-" + index, originalBottleImageUrl: dataUrl }
          ]);
        } catch { rejected = true; }
        failures.push(rejected);
      }
      const invalidBatches = [
        [{ id: "duplicate", bottleImageUrl: valid }, { id: "duplicate", bottleImageUrl: valid }],
        [{ id: "valid", bottleImageUrl: valid }, { id: "", bottleImageUrl: valid }],
        [{ id: "valid", bottleImageUrl: valid }, { id: "bad-type", originalBottleImageUrl: 42 }],
        [{ id: "valid", bottleImageUrl: valid }, { id: "bad-type", bottleImageUrl: { url: valid } }],
        [{ id: "valid", bottleImageUrl: valid }, null]
      ];
      const rejectedInvalidBatches = [];
      for (const batch of invalidBatches) {
        try {
          await photos.stageLegacyBottlePhotos(batch);
          rejectedInvalidBatches.push(false);
        } catch {
          rejectedInvalidBatches.push(true);
        }
      }
      // Preflight and manifest validation must reject null records with a
      // controlled error, not silently approve a partial migration.
      const nullCases = [];
      for (const check of [
        () => photos.estimateLegacyPhotoMigration([{ id: "valid", bottleImageUrl: valid }, null]),
        () => photos.validateStagedPhotoManifest([{ id: "valid", bottleImageUrl: valid }, null], [])
      ]) {
        try { check(); nullCases.push(false); }
        catch (error) { nullCases.push(error instanceof Error && /병 식별자/.test(error.message)); }
      }
      // Malformed manifest records must fail with a controlled error before
      // any asynchronous photo read, rather than an implicit property access.
      const invalidManifests = [];
      for (const manifest of [[null], [42], [undefined]]) {
        try {
          await photos.verifyStagedPhotoManifest([{ id: "valid", bottleImageUrl: valid }], manifest);
          invalidManifests.push(false);
        } catch (error) {
          invalidManifests.push(error instanceof Error && /참조 목록 형식/.test(error.message));
        }
      }
      const invalidContainers = [];
      for (const batch of [null, undefined, {}, "not-an-array", 42]) {
        try {
          await photos.stageLegacyBottlePhotos(batch);
          invalidContainers.push(false);
        } catch (error) {
          invalidContainers.push(error instanceof Error && /사진 이전 입력 형식/.test(error.message));
        }
      }
      const malformedManifestContainers = [];
      for (const [bottles, manifest] of [
        [null, []], [undefined, []], [{}, []],
        [[{ id: "valid", bottleImageUrl: valid }], null],
        [[{ id: "valid", bottleImageUrl: valid }], undefined],
        [[{ id: "valid", bottleImageUrl: valid }], {}]
      ]) {
        try {
          photos.validateStagedPhotoManifest(bottles, manifest);
          malformedManifestContainers.push(false);
        } catch (error) {
          malformedManifestContainers.push(error instanceof Error && /사진 이전 입력 형식/.test(error.message));
        }
      }
      const malformedBackupInputs = [];
      for (const [bottles, manifest, message] of [
        [null, [], /사진 백업 입력 형식/],
        [[{ id: "valid", bottleImageUrl: valid }], null, /사진 백업 입력 형식/],
        [[null], [], /병 식별자/],
        [[{ id: "valid", bottleImageUrl: valid }], [null], /참조 목록 형식/]
      ]) {
        try {
          await photos.createLegacyPhotoBackupCopy(bottles, manifest);
          malformedBackupInputs.push(false);
        } catch (error) {
          malformedBackupInputs.push(error instanceof Error && message.test(error.message));
        }
      }
      // Both read-only preflight entry points must reject malformed containers
      // before estimating storage or treating invalid input as an empty collection.
      const malformedEstimates = [];
      for (const batch of [null, undefined, {}, "not-an-array", 42]) {
        let estimateRejected = false;
        let capacityRejected = false;
        try { photos.estimateLegacyPhotoMigration(batch); }
        catch (error) { estimateRejected = error instanceof Error && /사진 이전 입력 형식/.test(error.message); }
        try { await photos.assessLegacyPhotoMigrationCapacity(batch); }
        catch (error) { capacityRejected = error instanceof Error && /사진 이전 입력 형식/.test(error.message); }
        malformedEstimates.push(estimateRejected && capacityRejected);
      }
      // IndexedDB photo keys are generated as lowercase UUIDs. A case-changed
      // manifest ID must fail synchronously before any photo read or export.
      const noncanonicalPhotoIds = [];
      for (const photoId of [
        "A1234567-89ab-4cde-8fab-123456789abc",
        "a1234567-89AB-4cde-8fab-123456789abc"
      ]) {
        try {
          photos.validateStagedPhotoManifest(
            [{ id: "case-test", bottleImageUrl: valid }],
            [{ bottleId: "case-test", field: "bottleImageUrl", photoId }]
          );
          noncanonicalPhotoIds.push(false);
        } catch (error) {
          noncanonicalPhotoIds.push(error instanceof Error && /참조 목록/.test(error.message));
        }
      }
      // Direct photo reads must reject malformed and noncanonical keys before
      // opening IndexedDB, consistent with staged manifest validation.
      const invalidReadIds = [];
      for (const photoId of [null, 42, {},
        "A1234567-89ab-4cde-8fab-123456789abc",
        "a1234567-89AB-4cde-8fab-123456789abc"]) {
        try { await photos.readNativePhoto(photoId); invalidReadIds.push(false); }
        catch (error) { invalidReadIds.push(error instanceof Error && /올바르지 않은 사진 참조/.test(error.message)); }
      }
      // A mutable legacy getter must be read once during manifest validation.
      // The first valid image is the snapshot; a second read can be corrupt.
      let photoReads = 0;
      const changingBottle = { id: "getter-test", get bottleImageUrl() {
        photoReads += 1;
        return photoReads === 1 ? valid : "data:image/png;base64,broken!";
      } };
      let stableManifestValidation = false;
      try {
        photos.validateStagedPhotoManifest(
          [changingBottle],
          [{ bottleId: "getter-test", field: "bottleImageUrl", photoId: "a1234567-89ab-4cde-8fab-123456789abc" }]
        );
        stableManifestValidation = photoReads === 1;
      } catch { stableManifestValidation = false; }
      // Manifest validation must never re-read a mutable bottle ID after
      // accepting it; the matching field must use the same captured ID.
      let validationBottleIdReads = 0;
      const changingValidationBottle = {
        get id() {
          validationBottleIdReads += 1;
          return validationBottleIdReads === 1 ? "stable-validation-id" : "redirected-validation-id";
        },
        bottleImageUrl: valid
      };
      let stableValidationBottleId = false;
      try {
        photos.validateStagedPhotoManifest(
          [changingValidationBottle],
          [{ bottleId: "stable-validation-id", field: "bottleImageUrl", photoId: "a1234567-89ab-4cde-8fab-123456789abc" }]
        );
        stableValidationBottleId = validationBottleIdReads === 1;
      } catch { stableValidationBottleId = false; }
      // A hostile/mutable manifest getter must be snapshotted exactly once.
      // Previously the same photoId was accessed repeatedly while validating.
      let manifestIdReads = 0;
      const stableId = "a1234567-89ab-4cde-8fab-123456789abc";
      const changingManifest = {
        bottleId: "manifest-getter",
        field: "bottleImageUrl",
        get photoId() {
          manifestIdReads += 1;
          return manifestIdReads === 1 ? stableId : "INVALID";
        }
      };
      let stableManifestId = false;
      try {
        photos.validateStagedPhotoManifest(
          [{ id: "manifest-getter", bottleImageUrl: valid }],
          [changingManifest]
        );
        stableManifestId = manifestIdReads === 1;
      } catch { stableManifestId = false; }
      // Staging must use the same bottle ID that passed duplicate validation.
      // A changing getter previously redirected the staged manifest to a
      // different bottle, even though its photo bytes were copied correctly.
      let stagedBottleIdReads = 0;
      const changingStagedBottle = {
        get id() {
          stagedBottleIdReads += 1;
          return stagedBottleIdReads === 1 ? "stable-stage-id" : "redirected-stage-id";
        },
        bottleImageUrl: valid
      };
      const stagedWithGetter = await photos.stageLegacyBottlePhotos([changingStagedBottle]);
      const stableStagedBottleId =
        stagedBottleIdReads === 1 &&
        stagedWithGetter.length === 1 &&
        stagedWithGetter[0].bottleId === "stable-stage-id";
      // Preflight must capture a mutable bottle ID only once. Otherwise
      // duplicate detection can approve one ID while recording another.
      let preflightIdReads = 0;
      const changingPreflightBottle = {
        get id() {
          preflightIdReads += 1;
          return preflightIdReads === 1 ? "stable-preflight-id" : "redirected-preflight-id";
        },
        bottleImageUrl: valid
      };
      const preflight = photos.estimateLegacyPhotoMigration([changingPreflightBottle]);
      const stablePreflightBottleId =
        preflightIdReads === 1 && preflight.photoCount === 1 && preflight.totalBytes === 3;
      // A changing ID must not bypass duplicate rejection.
      let duplicatePreflightIdReads = 0;
      const duplicatePreflightBottle = {
        get id() {
          duplicatePreflightIdReads += 1;
          return duplicatePreflightIdReads === 1 ? "same-id" : "different-id";
        },
        bottleImageUrl: valid
      };
      let rejectsMutableDuplicatePreflight = false;
      try {
        photos.estimateLegacyPhotoMigration([{ id: "same-id", bottleImageUrl: valid }, duplicatePreflightBottle]);
      } catch (error) {
        rejectsMutableDuplicatePreflight =
          duplicatePreflightIdReads === 1 && error instanceof Error && /중복되거나 누락된 병 식별자/.test(error.message);
      }
      // Diagnostics must reject noncanonical keys just like readNativePhoto.
      // Use an isolated browser profile; remove the deliberately corrupt record
      // in finally so subsequent checks see the original store unchanged.
      const upperKey = "A1234567-89ab-4cde-8fab-123456789abc";
      const openDb = () => new Promise((resolve, reject) => {
        const request = indexedDB.open("cabinet-photo-v1", 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const withStore = async (mode, action) => {
        const db = await openDb();
        try {
          await new Promise((resolve, reject) => {
            const tx = db.transaction("photos", mode);
            action(tx.objectStore("photos"));
            tx.oncomplete = resolve;
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error);
          });
        } finally { db.close(); }
      };
      let rejectsUppercaseStorageKey = false;
      try {
        await withStore("readwrite", store => store.put(new Blob([new Uint8Array([1])], { type: "image/png" }), upperKey));
        try { await photos.inspectNativePhotoStorage(); }
        catch (error) { rejectsUppercaseStorageKey = error instanceof Error && /손상되거나 지원하지 않는 사진 기록/.test(error.message); }
      } finally {
        await withStore("readwrite", store => store.delete(upperKey));
      }
      // Duplicate UUIDs must fail before any IndexedDB write, keeping the
      // existing photo store unchanged and returning a controlled error.
      const originalRandomUUID = crypto.randomUUID.bind(crypto);
      let rejectsCollidingIds = false;
      try {
        crypto.randomUUID = () => "a1234567-89ab-4cde-8fab-123456789abc";
        try {
          await photos.stageLegacyBottlePhotos([
            { id: "collision-a", bottleImageUrl: valid },
            { id: "collision-b", bottleImageUrl: valid }
          ]);
        } catch (error) {
          rejectsCollidingIds = error instanceof Error && /사진 참조 생성/.test(error.message);
        }
      } finally {
        crypto.randomUUID = originalRandomUUID;
      }
      // Single-photo writes must also reject a noncanonical UUID before opening
      // a write transaction; otherwise the saved photo cannot be read back.
      const invalidSinglePhotoIds = [];
      try {
        for (const invalidId of ["INVALID", "A1234567-89ab-4cde-8fab-123456789abc"]) {
          crypto.randomUUID = () => invalidId;
          try {
            await photos.saveNativePhoto(new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }));
            invalidSinglePhotoIds.push(false);
          } catch (error) {
            invalidSinglePhotoIds.push(error instanceof Error && /사진 참조 생성/.test(error.message));
          }
        }
      } finally {
        crypto.randomUUID = originalRandomUUID;
      }
      // Successful single-photo saves must return a readable reference whose
      // persisted bytes exactly match the original input.
      const expectedBytes = new Uint8Array([0, 1, 2, 253, 254, 255]);
      const savedId = await photos.saveNativePhoto(new Blob([expectedBytes], { type: "image/png" }));
      const savedPhoto = await photos.readNativePhoto(savedId);
      const verifiedSingleSave = savedPhoto.type === "image/png" &&
        savedPhoto.size === expectedBytes.length &&
        (await savedPhoto.arrayBuffer()).byteLength === expectedBytes.length &&
        Array.from(new Uint8Array(await savedPhoto.arrayBuffer())).every((value, index) => value === expectedBytes[index]);
      const after = await photos.inspectNativePhotoStorage();
      return { verifiedSingleSave, before, after, failures, rejectedInvalidBatches, nullCases, invalidManifests, invalidContainers, malformedManifestContainers, malformedBackupInputs, malformedEstimates, noncanonicalPhotoIds, invalidReadIds, stableManifestValidation, stableValidationBottleId, stableManifestId, stableStagedBottleId, stablePreflightBottleId, rejectsMutableDuplicatePreflight, rejectsUppercaseStorageKey, rejectsCollidingIds, invalidSinglePhotoIds };
    });
    assert.deepEqual(result.failures, [true, true, true, true], "Malformed late photos must fail staging");
    assert.deepEqual(result.rejectedInvalidBatches, [true, true, true, true, true], "Invalid bottle identifiers and photo fields must reject the batch");
    assert.deepEqual(result.nullCases, [true, true], "Preflight and manifest validation must reject null bottles explicitly");
    assert.deepEqual(result.invalidManifests, [true, true, true], "Malformed manifests must fail explicitly");
    assert.deepEqual(result.invalidContainers, [true, true, true, true, true], "Malformed batch containers must fail explicitly");
    assert.deepEqual(result.malformedManifestContainers, [true, true, true, true, true, true], "Malformed manifest containers must fail explicitly");
    assert.deepEqual(result.malformedBackupInputs, [true, true, true, true], "Malformed backup inputs must fail explicitly without accessing photo storage");
    assert.deepEqual(result.malformedEstimates, [true, true, true, true, true], "Invalid preflight inputs must reject without storage access");
    assert.deepEqual(result.noncanonicalPhotoIds, [true, true], "Uppercase photo IDs must be rejected before reading IndexedDB");
    assert.equal(result.stableValidationBottleId, true, "Manifest validation must capture the bottle ID only once");
    assert.deepEqual(result.invalidReadIds, [true, true, true, true, true], "Invalid photo reads must fail before opening storage");
    assert.equal(result.rejectsUppercaseStorageKey, true, "Storage diagnostics must reject uppercase UUID keys");
    assert.equal(result.rejectsCollidingIds, true, "Colliding generated UUIDs must fail before any photo write");
    assert.deepEqual(result.invalidSinglePhotoIds, [true, true], "Single-photo writes must reject malformed UUIDs without adding bytes");
    assert.equal(result.stableManifestValidation, true, "Manifest validation must not re-read mutable photo fields");
    assert.equal(result.stableManifestId, true, "Manifest validation must read a mutable photo ID only once");
    assert.equal(result.stableStagedBottleId, true, "Staging must not re-read mutable bottle IDs");
    assert.equal(result.stablePreflightBottleId, true, "Preflight must capture bottle IDs once");
    assert.equal(result.rejectsMutableDuplicatePreflight, true, "Preflight must reject mutable duplicate bottle IDs");
    assert.equal(result.verifiedSingleSave, true, "Saved photo must roundtrip byte-for-byte");
    assert.equal(result.after.photoCount, result.before.photoCount + 2, "Only the explicitly staged valid getter photo may be added");
    assert.equal(result.after.totalBytes, result.before.totalBytes + 9, "Rejected batches must not add photo bytes");
    console.log("Malformed late-photo batch atomicity: passed");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
