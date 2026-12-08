// Resolve distribution metadata without mutating the shared source manifest.
function resolveManifest(source, target) {
  if (!target || !/^[a-z0-9][a-z0-9-]*$/.test(target.id)) throw new Error('Invalid target ID');
  const overrides = target.manifest;
  if (overrides === undefined) {
    if (source.id !== target.id) throw new Error(`Target ${target.id}: manifest ID mismatch`);
    return source;
  }
  if (!overrides || Array.isArray(overrides) || typeof overrides !== 'object' ||
      Object.keys(overrides).some((key) => !['name', 'description'].includes(key)) ||
      Object.values(overrides).some((value) => typeof value !== 'string' || !value.trim())) {
    throw new Error(`Target ${target.id}: invalid manifest overrides`);
  }
  if (source.type !== 'panel') throw new Error('Manifest overrides require a panel');
  return {
    ...source, id: target.id,
    ...(overrides.name === undefined ? {} : { name: overrides.name }),
    ...(overrides.description === undefined ? {} : { info: { ...source.info, description: overrides.description } }),
  };
}
module.exports = { resolveManifest };
if (require.main === module) {
  const { readFileSync } = require('node:fs');
  console.log(JSON.stringify(resolveManifest(JSON.parse(readFileSync(process.argv[2], 'utf8')), JSON.parse(readFileSync(0, 'utf8')))));
}
