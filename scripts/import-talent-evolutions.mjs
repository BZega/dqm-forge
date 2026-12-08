import { readFile, writeFile } from 'node:fs/promises';

const sources = [
  {
    file: 'talents.json',
    base: 'https://raw.githubusercontent.com/MetalKid/DQM3_Database/2835c2bb28f36fd3c44091f9bf7c47ce10f75a27/data/json/raw',
  },
  {
    file: 'dqm4-talents.json',
    base: 'https://raw.githubusercontent.com/MetalKid/Databases/6a57fc771d6ddb2d09732df347c1b1efce5e0bb4/DragonQuestMonsters4/data/json/raw',
  },
];

async function fetchTable(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json();
}

for (const { file, base } of sources) {
  const path = new URL(`../src/app/data/${file}`, import.meta.url);
  const talents = JSON.parse(await readFile(path, 'utf8'));
  const byId = new Map(talents.map(talent => [talent.id, talent]));
  const [recipes, requirements] = await Promise.all([
    fetchTable(`${base}/TalentSynthesis.json`),
    fetchTable(`${base}/TalentSynthesisTalent.json`),
  ]);
  for (const talent of talents) delete talent.evolvesFrom;
  for (const recipe of recipes) {
    const result = byId.get(recipe.TalentResultId);
    const parents = requirements.filter(item => item.TalentSynthesisId === recipe.TalentSynthesisId).map(item => item.TalentId);
    if (!result || !parents.length || parents.some(id => !byId.has(id))) {
      throw new Error(`Invalid ${file} talent recipe ${recipe.TalentSynthesisId}`);
    }
    (result.evolvesFrom ??= []).push(parents);
  }
  if (file === 'talents.json') {
    // Missing from the pinned DQM3 table; verified at Game8 /archives/437509.
    byId.get(6).evolvesFrom = [[5]];
  }
  await writeFile(path, `${JSON.stringify(talents, null, 2)}\n`);
  console.log(`${file}: imported ${recipes.length} evolution recipes`);
}
