const test = require('node:test');
const assert = require('node:assert/strict');
const mechanicalChime = require('../drivers/doorbell/mechanical-chime');

function fixture() {
    const device = { getSetting: () => true, getData: () => ({ id: 1 }) };
    const settings = { type: 0, enable: true, duration: 10 };
    const writes = [];
    const camera = {
        initialData: { id: 1 },
        getDeviceSettings: async () => ({ chime_settings: settings }),
        async setDeviceSettings(change) {
            writes.push(change);
            settings.type = change.chime_settings.type;
        }
    };
    const app = {
        getRingDevices: async () => ({ doorbots: [{ id: 1, kind: 'df_doorbell_clownfish' }] }),
        _api: { cameras: [camera] }
    };
    return { run: mechanicalChime(app), device, camera, app, settings, writes };
}

test('serialize changes and skip redundant writes', async () => {
    const { run, device, writes } = fixture();
    assert.equal(await run(device), true);
    const results = await Promise.all([run(device, false), run(device), run(device, false), run(device, true)]);
    assert.deepEqual(results, [true, false, true, true]);
    assert.deepEqual(writes, [{ chime_settings: { type: 2 } }, { chime_settings: { type: 0 } }]);
    assert.equal(await run(device), true);
});

test('reject unconfirmed wiring, digital chimes and shared devices', async () => {
    const { run, device, app, settings, writes } = fixture();
    await assert.rejects(run({ ...device, getSetting: () => false }, true), /Confirm/);
    settings.type = 1;
    await assert.rejects(run(device, false), /configuration/);
    settings.type = 0;
    app.getRingDevices = async () => ({ doorbots: [] });
    await assert.rejects(run(device, false), /owner/);
    assert.deepEqual(writes, []);
});

test('surface failed writes and allow subsequent reads', async () => {
    const { run, device, camera } = fixture();
    camera.setDeviceSettings = async () => { throw new Error('Rejected'); };
    await assert.rejects(run(device, false), /Rejected/);
    assert.equal(await run(device), true);
});

test('fail if the requested state is never returned', async () => {
    const { run, device, camera } = fixture();
    camera.setDeviceSettings = async () => {};
    await assert.rejects(run(device, false), /did not confirm/);
});
