'use strict';

const MECHANICAL = 0;
const NONE = 2;

module.exports = function mechanicalChime(app) {
    const pending = new Map();

    async function run(device, id, target) {
        // None can also mean there is no physical chime wired to the doorbell.
        if (device.getSetting('allowMechanicalChime') !== true) {
            throw new Error('Confirm the wired mechanical chime in the device settings first.');
        }

        const { doorbots } = await app.getRingDevices();
        const owned = doorbots.find(bell => bell.id === id);
        if (owned?.kind !== 'df_doorbell_clownfish') {
            throw new Error('Mechanical chime control requires a supported Battery Doorbell on the owner account.');
        }
        const camera = app._api.cameras.find(cam => cam.initialData.id === id);
        if (!camera) throw new Error('Doorbell unavailable.');

        async function readType() {
            const { chime_settings: chime } = await camera.getDeviceSettings();
            if (chime?.enable !== true || ![MECHANICAL, NONE].includes(chime.type)) {
                throw new Error('Check the in-home chime configuration in Ring.');
            }
            return chime.type;
        }

        const current = await readType();
        if (target === undefined) return current === MECHANICAL;
        const type = target ? MECHANICAL : NONE;
        if (type === current) return true;

        // Ring changes type while enable stays true. Leave duration untouched.
        await camera.setDeviceSettings({ chime_settings: { type } });
        for (const delay of [500, 1200, 2000]) {
            await new Promise(resolve => setTimeout(resolve, delay));
            if (await readType() === type) return true;
        }
        throw new Error('Ring did not confirm the mechanical chime setting.');
    }

    // Serialize reads and writes for each doorbell, including after a failed action.
    return (device, target) => {
        const { id } = device.getData();
        const previous = pending.get(id) || Promise.resolve();
        const next = previous.catch(() => {}).then(() => run(device, id, target));
        pending.set(id, next);
        return next.finally(() => {
            if (pending.get(id) === next) pending.delete(id);
        });
    };
};
