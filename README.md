# DQM Forge

An Angular 22 application.

The site bundles monster data locally and does not call a backend API. It uses
a dark theme whose colors are CSS custom properties defined in
`src/styles.scss`. Select a game in the sticky header; the navigation bar
below it groups that game's pages into **Resources** and **Tools**:

- **The Dark Prince (DQM3):** Monsters, Skills, Traits, and Talents resources;
  max-stat calculator, recorded synthesis paths, and team planner.
- **Dragon Warrior Monsters 2 (DWM2):** Monsters and Skills resources; breeding
  paths and team planner.
- **Dragon Warrior Monsters (DWM):** Monsters and Skills resources.
- **The Withered World (DQM4):** Monsters, Skills, Traits, Talents, and
  Personalities resources; max-stat calculator, synthesis paths, and team
  planner.

Every resource page has a search box, filter chips, and sort controls; table
headers can also be clicked to sort, and missing values always sort last.
Selecting a row opens a details panel over the current page. Links to related
monsters, skills, traits, and talents (including monster links from the tools)
swap the panel in place without changing pages, and **Back** returns to the
previous panel. Changing pages closes the panel. Modern monsters are sorted by family, then rank
(G to X), by default and can be filtered by family, rank, and acquisition type.
DWM and DWM2 sources have no ranks, stats, monster numbers, or skill
descriptions, so their pages filter by family and breeding availability, and
their skill pages are built from monster skill lists. The personality chart
uses `++` for +200, `+` for +100, and `−` for −100 to the stat cap.

DWM and DQM4 data, and the DQM3 talent, trait, and skill catalogs, are loaded
as local application chunks when selected. The
interface uses in-page navigation and retains selections when switching tools.
The modern team planners load when first opened and retain their state afterward.
Existing DWM2 fragment links continue to open the corresponding tool.
Scrollbar tracks are hidden throughout the app; mouse-wheel, touch, and keyboard
scrolling remain available.
Page-edge overscroll and sideways page scrolling are disabled. Tables and other
inner scroll areas retain their normal scrolling.

Long dropdowns use searchable controls: type any part of a monster, talent,
personality, or attribute name, use the arrow keys to move through matching
options, and press **Enter** to select. **Escape** closes the list; **Tab**
moves to the next control. Searches ignore case and match every typed word.
Monster and talent inputs clear their selection when the typed name is not
an exact match, so unfinished searches cannot use the previous selection.

The DQM3 and DQM4 synthesis path pages accept a start, a target, or both:
both finds the shortest recorded route, a target alone lists its recipes, and
a start alone lists every monster it can lead to, grouped by synthesis steps.
The path finder searches recorded recipe dependencies, not an inventory. Each
step requires the remaining ingredients, and grandparent
recipes require intermediate offspring. Specific recipes can override family
pairings, so verify the choices in-game. A missing path does not prove that no
path exists.

The DQM4 calculator estimates each stat cap as
`floor(base × (1 + family coefficient × plus value) × size × action) + personality + additional bonuses`.
Each matching parent contributes 0.04% to the coefficient and each matching
grandparent 0.02%; four different known grandparent families add 0.04% to
all stats. Unknown families contribute nothing. The offspring's plus value
defaults to its rank's maximum when selecting a monster. Lower values are
allowed, and edits above the maximum are clamped to that limit. Large size multiplies
HP and MP by 1.5 and other stats by 1.1; the appropriate tactical action
trait is selected from the monster's recorded small and large traits.
Choose up to three talents; each defaults to its maximum points and can be
adjusted. Talent options preview total bonuses at maximum points, such as
`Agility Booster I (+12 HP, +32 AGI)`; talents without flat stat boosts are
labelled accordingly. Stat bonuses from all unlocked talent traits are added automatically,
including repeated unlocks. Enter equipment and other bonuses separately to
avoid counting talent bonuses twice. The calculator does not validate whether
the chosen talent combination is obtainable in-game. Unavailable base stats
remain unavailable. Calculations are estimates based on currently
documented mechanics and do not account for unverified global stat clamps.
Both calculators' parent and grandparent family options list the boosted stats
before selection, such as `Slime (HP, AGI, WIS)`. The DQM4 personality selector
also previews cap changes, such as `Drudge (++HP, -MP, -AGI)`:
`+` means +100, `++` means +200, and `-` means -100; unchanged stats are omitted.
The selected personality's increases and decreases are shown immediately
below the settings, with signed cap changes for all six stats (+100, +200,
-100, or 0 for unchanged).
The **View stat breakdown** button opens a read-only modal while keeping the
main form compact. It includes a numbered formula diagram, a family-to-stat
boost map, per-parent and per-grandparent gains, and the four-family bonus
status. Family gains are shown as percentages before size and action
multipliers, with equivalent stat points underneath. Size and action factors
also use percentages (for example, 150% and 80%, not 1.5 and 0.8).
Use the close button or **Escape** to dismiss the modal; keyboard focus
stays inside it while open and returns to its opener when closed.
Each talent shows its flat stat-point boosts at the chosen points, plus a combined total;
these boosts are applied only once, after rounding. A reconciliation table
shows the base caps, signed ancestry/size/action/rounding adjustments,
personality, talents, equipment, and final estimates. Invalid input hides the
preview and displays an error rather than retaining stale totals.
See the [family bonus worked example](https://gamewith.ai/dragon-quest-monsters-the-withered-world/en/articles/family-bonus),
[stat calculator guide](https://gamewith.ai/dragon-quest-monsters-the-withered-world/en/stat-calculator),
[plus value limits](https://meowdb.com/db/dragon-quest-monsters-withered-world/mechanics/plus-values),
and [personality table](https://meowdb.com/db/dragon-quest-monsters-withered-world/mechanics/personalities).

The DQM3 and DQM4 team planners turn the monsters you have into a step-by-step plan for
up to eight targets. They choose recipes and family ingredients with the fewest
estimated scouts and syntheses, use your monsters first, and (with
**Allow scouting** on) scout ingredients that have recorded field locations;
the target itself is synthesized when possible. In DQM4 recipes listing the same
rank for both families, only one parent must qualify; the other may be any rank
from G to X in its required family. B requirements accept B, A, S, or X; lower
rank requirements need an exact-rank parent, not a higher-rank substitute.
When a higher-rank parent fills a B requirement, the step suggests a recorded
rank-B monster to scout or synthesize instead, to conserve the higher-rank monster.
DQM3 recipes honor their recorded one-parent or both-parent rank requirement.
Four-grandparent recipes list all four required monsters together in the final
step. Pair them in any order and then synthesize their offspring; the intermediate
species do not matter. Pairs that also
match a more specific recipe for another monster are avoided when possible and
otherwise flagged. Completed and already-owned targets reserve their monsters
for later targets; incomplete plans reserve nothing. Each numbered step groups
a resulting monster with the scouts for its ingredients and its synthesis.
Long plans show a scouting list and the first 30 grouped steps. High-rank targets from an empty roster
can need hundreds of steps because the highest scoutable DQM4 rank is B.

The DWM2 team planner selects recipes using the original backend's scoring
heuristic; an incomplete plan does not prove that no alternative exists.
Enter duplicate available monsters separately. Targets are processed in
order: a successful target is reserved, and an unsuccessful plan does not
consume inventory needed by later targets. The planner also flags selected
family substitutions that are overridden by a more specific recipe.
Each numbered breeding step is headed by its resulting monster.

All team planners save their paddock automatically in this browser's local
storage, separately for each game. Add duplicates separately and remove
monsters as your inventory changes. Targets and generated plans are not saved.
Large paddocks use a height-limited, keyboard-accessible scroll area so the monster
list does not keep pushing **Create team plan** farther down the page.
On desktop, creating a plan collapses the paddock and targets into left and right
edge tabs. Open either tab to slide out its editable drawer; close it with its
close button, the same tab, **Escape**, or a click outside the drawer. The guide stays in the center and
**Create team plan** remains accessible. Narrow screens keep the stacked layout.
Clearing browser site data removes the saved paddocks.
Select a monster from the dropdown to add it immediately to the paddock or
targets, or type part of its name and press **Enter** to confirm the highlighted
match (the first result by default). Arrow keys change the highlighted option.
If the dropdown has no matches, **Enter** does not add anything.
Confirmed selections clear the entry so you can immediately enter another monster.
The **+ Add** buttons remain available. Once you create a plan, adding or
removing paddock monsters automatically recalculates it, removing scouts and
breeding/synthesis steps that are no longer needed. Duplicate requirements and
target reservations still apply; inventory changes may also change the chosen route.
In DQM3 and DQM4, **Scout** adds one copy directly to the paddock and updates the
guide. A scout row also offers **Synthesize** with a recorded recipe whenever its
ingredients are already in the paddock. Choose either scouting or synthesis;
the synthesis confirmation consumes the checked ingredients and adds the result.
No synthesis alternative is offered when its ingredients would require more
scouting or synthesis. Recipe overrides, duplicate copies, ranks, plus-value
notes, and four-grandparent requirements still apply.
Suggestions reserve individual paddock copies: ingredients already suggested
for a plan step, another scout synthesis, or an owned target cannot be reused.
**Switch Synthesis** also lets you change a scout alternative's suggested pair
without consuming inventory. Its inline helper notes are omitted to keep the
guide compact; recipe notes remain in the confirmation dialog.
With **Allow scouting** checked, DQM3/DQM4 also offer **Mole Hole** for the DLC.
Enabling it scouts previously obtained species and replaces repeated synthesis
trees with Mole Hole scouts after the first successful synthesis in the plan.
The per-game **Obtained** history stores unique monster names in local storage,
backfills existing paddocks, and retains names after monsters are consumed or
removed. Planned results are only **CouldObtain** candidates, not permanent
history: their Scout buttons/checklist entries unlock when the first copy is
actually added to the paddock. Failed recipe branches do not unlock species.
Turning off Allow scouting disables Mole Hole and hides its checkbox.

The **Scout list** button stays at the top right while scrolling the planner,
beside a **Back to top** button on its left that returns to the page top instantly.
Scout list opens a checklist of all remaining scouts
across targets, including steps beyond the guide preview. Check individual copies
or **Select all**, then **Submit scouts** to add them to the paddock in one batch.
Duplicate requirements are listed separately. Cancel leaves the paddock unchanged;
the checklist and guide update after submission.
Each synthesis step has a **Synthesize** button, disabled until the
paddock contains a recipe-valid set of ingredients, including duplicate copies.
Click a monster in **Using** to jump to its synthesis ingredient, or in **To scout**
to jump to its **Scout** row. Only the monster's name is highlighted, not the row
or step. Duplicate copies have separate links
pointing to their individual ingredients or scouting requirements.
Hidden steps expand automatically; click elsewhere to clear
the highlight. Recalculating the plan also clears it.
Its confirmation
dialog lets you check individual paddock copies, including alternative monsters
that satisfy that step's recipe; unrelated paddock monsters are not listed.
The suggested ingredients appear checked at the top. Uncheck a copy to reveal
alternatives compatible with the remaining selections; a fully selected set
hides unchecked options again.
Cancel and Confirm stay in a fixed footer while the ingredient list scrolls.
Confirm only after completing the synthesis in-game.
The app checks the ingredients and recipe overrides, removes just the selected
copies, adds the result, saves the paddock, and updates the remaining steps.
For four-grandparent recipes, select the four original grandparents, not their
intermediate offspring. Cancel leaves the paddock unchanged.
When multiple different paddock pairs satisfy a step, **Switch Synthesis** lets
you choose its suggested ingredients. Applying a pair updates the guide and
resource usage without consuming monsters. The choice is retained while the
ingredients remain available; earlier steps and target reservations still apply.

The [DWM2 monster dataset](src/app/data/dwm2-monsters.json) was exported from
the backend seed store. The [Dark Prince max-stat dataset](src/app/data/monsters.json)
contains all 526 monsters, combining the original seed with stats, families,
and tactical traits from [MetalKid's DQM3 Database](https://github.com/MetalKid/DQM3_Database)
at commit `2835c2bb28f36fd3c44091f9bf7c47ce10f75a27`.
The database's [MIT license](public/DQM3_DATABASE_LICENSE.txt) is included in
the published site.

Existing nonzero seed stats were retained except for Gem Slime's HP, which uses
the unadjusted base cap. The imported Bullfinch, Suckling Ocker, Powie Yowie,
Orc, and Foo Dog use base defense and agility rather than size-adjusted values.
These corrections were checked against [Game8](https://game8.co/games/DQM-Dark-Prince/archives/435873)
and [Dragon Quest Synthesis](https://dragon-quest-synth.com/game/DQM3).
Stats from different sources may otherwise disagree.

The Dark Prince dataset also contains the source's 714 synthesis recipes,
including specific monsters, family/rank ingredients, and four-grandparent
recipes. Monster IDs in recipes are Monsterpedia numbers; `familyId` uses the
same family numbering as `type`, and a family ingredient's null `rank` means
any rank. For rank-based recipes, retain `areBothRankSpecific`: rank labels
alone do not mean both parents must have that rank. Grandparents are grouped
by their respective parent. An empty recipe list only means the source lists
no recipes; it does not prove a monster cannot be synthesized.

[Talents](src/app/data/talents.json) and [traits](src/app/data/traits.json)
use the source database's IDs. Monster talent references retain the source's
`isPrimary` flag; they are not an exhaustive list of talents obtainable through
inheritance. Source assignments are incomplete and may conflict: for example,
Rubble Slime has two primary entries, while Fromage Fray and Ursa Mega have
none. Trait references include unlock levels; `large` contains additional
large-monster traits, not a replacement for the `small` traits.

Each DQM3 and DQM4 monster has an `acquisition` list containing any of
`scout`, `synthesis`, and `egg`. `scout` means the source records at least one
field location (including mini-boss encounters), `synthesis` means it records
a synthesis recipe, and DQM3 `egg` comes from the source's egg types. The DQM4
source has no egg data, so no DQM4 monster is marked `egg` yet; add `egg` to a
monster's list in [dqm4-monsters.json](src/app/data/dqm4-monsters.json) to
include it in the Egg filter. An empty list means no method was recorded, not
that the monster cannot be obtained. DQM4 personality cap adjustments match the
source's `Personality` table.

The DQM3 [skills](src/app/data/skills.json) and DQM4
[skills](src/app/data/dqm4-skills.json), trait descriptions, and talent
unlocks come from the same respective pinned databases. Each talent's
`unlocks` is ordered by `tpCost`; `isTrait` distinguishes trait IDs from
skill IDs. Stat boosts are traits, and repeated unlocks are retained.
Skill types, targets, MP cost types, attack types, calculations, and attribute names use the
source's categories rather than an inferred physical/magical classification.
Attributes may include status effects as well as elements. Source ranges can
represent damage or healing and may depend on stats or other conditions;
null means unavailable, not zero. Each source also has 24 attribute links to
placeholder skill ID 0, which cannot be assigned to a specific skill. Source
data, especially for DQM4, may be incomplete or unverified.

Talent details show **Evolves from** and **Evolves into** recipes, with clickable
talent links and the required TP for each ingredient. Invest the listed points
across the two parents, then synthesize and choose the evolved talent for the
offspring; leveling alone does not evolve it. Combination recipes require all
listed talents, while separate rows are alternatives.

The optional `evolvesFrom` arrays in each talent dataset list prerequisite talent
IDs for alternative evolution recipes. These use each game's separately pinned
`TalentSynthesis` and `TalentSynthesisTalent` tables from the sources above;
TP thresholds use that game's maximum recorded unlock cost. DQM3 includes 68
recipes (including the missing Woosh Afficionado upgrade verified against
[Game8](https://game8.co/games/DQM-Dark-Prince/archives/437509)); DQM4 includes 76,
including its new combinations. No recorded recipe does not prove a talent
cannot evolve. Regenerate with `node scripts/import-talent-evolutions.mjs`
(use Node's `--use-system-ca` option if required by the local certificate store).

The [DWM dataset](src/app/data/dwm-monsters.json) contains 215 monsters and
965 recipes from [kalynrobinson/dwm-database](https://github.com/kalynrobinson/dwm-database)
at commit `8c2b60543534868b584ffe05113493f795c0a813`. The source's 30 recipes
with unresolved result names are retained separately in
[dwm-unresolved-recipes.json](src/app/data/dwm-unresolved-recipes.json) and
are not shown in the library. Some ingredient names remain unresolved and are
shown as text rather than links. Its [MIT license](public/DWM_DATABASE_LICENSE.txt)
is included.

The DQM4 [monsters](src/app/data/dqm4-monsters.json),
[talents](src/app/data/dqm4-talents.json), and
[traits](src/app/data/dqm4-traits.json) come from
[MetalKid/Databases](https://github.com/MetalKid/Databases) at commit
`6a57fc771d6ddb2d09732df347c1b1efce5e0bb4` and include 580 monsters,
850 recipes, 321 talents, and 302 traits. The
[MIT license](public/METALKID_DATABASES_LICENSE.txt) is included. Seven
monsters have placeholder stats displayed as unavailable. Five recipes carry
a minimum combined plus value. The source does not provide DQM3's
`areBothRankSpecific` flag, so DQM4 family-rank recipes are displayed as
recorded without assuming the DQM3 rules.
The [talent stat progression data](src/app/data/dqm4-talent-stat-bonuses.json)
uses the same source commit's `TalentTrait` unlocks and the maximum point
threshold across `TalentTrait` and `TalentSkill`. Trait IDs resolve through the
local DQM4 trait dataset; an empty stat-unlock list means the source records no
stat bonuses for that talent, not necessarily that the source is complete.

Feature components and their SCSS live in `src/app/components`; shared
resource-page helpers (sorting, filtering, resource links, details-panel history) live in
`src/app/shared`, and the theme tokens plus shared control-box and table styles live in
`src/styles.scss`.

## Getting started

Install dependencies and start the development server:

```bash
npm install
npm start
```

Open `http://localhost:4200/`. The application reloads when source files change.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics, run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This compiles the project and stores production build artifacts in `dist/`.

### GitHub Pages

Build and deploy with one command:

```bash
npm run deploy
```

The `predeploy` script runs `npm run build:pages` with the `/dqm-forge/`
base URL. If the build succeeds, deployment publishes
`dist/dqm-forge/browser/`, including `.nojekyll`, to the `gh-pages` branch
of the Git `origin` remote. You must have Git installed and push access
to the repository. A failed build or push makes the command fail.
Deployment publishes the current local files, including uncommitted changes;
it does not commit or push your source branch.

For the initial setup, in the repository's **Settings > Pages**, choose
**Deploy from a branch**, then **gh-pages** and **/ (root)**.
The site will update at <https://bzega.github.io/dqm-forge/> after GitHub
finishes deployment. `npm run build` remains build-only, and
`npm run build:pages` builds Pages assets without publishing them.

## Running unit tests

To execute unit tests with Vitest, run:

```bash
ng test
```

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
