const { parse, isSafeNumber, isLosslessNumber, LosslessNumber } = require('lossless-json');

const record = value => value != null && typeof value === 'object' && !Array.isArray(value) && !isLosslessNumber(value);
const own = (obj, key) => obj != null && Object.prototype.hasOwnProperty.call(obj, key);

// Each 2.0 comment is a separate JSON document. Its number tokens can
// exceed JS precision even when the outer HAR has no extension keys.
function parseExact(text) {
    return parse(text, null, {
        parseNumber: raw => isSafeNumber(raw) ? Number(raw) : new LosslessNumber(raw),
        onDuplicateKey: ({newValue}) => newValue
    });
}

module.exports = { record, own, parseExact };
