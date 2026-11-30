const fs = require('node:fs');
const path = require('node:path');
const { withAppBuildGradle, withSettingsGradle } = require('expo/config-plugins');

const packs = ['fairbill_e2b_a', 'fairbill_e2b_b'];

module.exports = function withE2bAssets(config) {
  const root = process.env.FAIRBILL_E2B_PACKS;
  if (!root && process.env.FAIRBILL_PLAY_BUILD === '1') {
    throw new Error('Stage the pinned assets with scripts/stage-fairbill-e2b.py and set FAIRBILL_E2B_PACKS for the Android bundle.');
  }
  config = withSettingsGradle(config, mod => {
    let contents = mod.modResults.contents.replace(/\n\/\/ fairbill-e2b-start\n[\s\S]*?\n\/\/ fairbill-e2b-end\n/g, '\n');
    if (root) {
      const projects = packs.map((pack, index) => {
        const project = path.resolve(root, pack);
        const asset = path.join(project, 'src/main/assets/fairbill-e2b', `base-${index}.gguf.part`);
        if (fs.statSync(asset).size !== 1145430064 || !fs.existsSync(path.join(project, 'build.gradle'))) {
          throw new Error(`Missing or incomplete staged E2B asset pack ${pack}.`);
        }
        return `include ':${pack}'\nproject(':${pack}').projectDir = new File(${JSON.stringify(project)})`;
      });
      contents += `\n// fairbill-e2b-start\n${projects.join('\n')}\n// fairbill-e2b-end\n`;
    }
    mod.modResults.contents = contents;
    return mod;
  });
  return withAppBuildGradle(config, mod => {
    const line = `    assetPacks = [${packs.map(pack => `':${pack}'`).join(', ')}]\n`;
    const contents = mod.modResults.contents.replace(line, '');
    mod.modResults.contents = root ? contents.replace('android {\n', `android {\n${line}`) : contents;
    return mod;
  });
};
