import { DOCUMENT } from '@angular/common';
import { ChangeDetectorRef, Component, HostListener, OnInit, QueryList, ViewChildren, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BreedingComponent } from './components/breeding/breeding.component';
import { ClassicSkillLibraryComponent } from './components/classic-skill-library/classic-skill-library.component';
import { Dqm4MaxStatsComponent } from './components/dqm4-max-stats/dqm4-max-stats.component';
import { TalentStatProgression } from './components/dqm4-max-stats/dqm4-max-stats';
import { MaxStatsComponent } from './components/max-stats/max-stats.component';
import { monsters } from './components/max-stats/max-stats';
import { ModernLookupComponent } from './components/modern-lookup/modern-lookup.component';
import { MonsterLookupComponent } from './components/monster-lookup/monster-lookup.component';
import { PersonalityChartComponent } from './components/personality-chart/personality-chart.component';
import { SkillLibraryComponent } from './components/skill-library/skill-library.component';
import { SynthesisPathComponent } from './components/synthesis-path/synthesis-path.component';
import { SynthesisPlannerComponent } from './components/synthesis-planner/synthesis-planner.component';
import { TalentLibraryComponent } from './components/talent-library/talent-library.component';
import { TeamPlannerComponent } from './components/team-planner/team-planner.component';
import { TraitLibraryComponent } from './components/trait-library/trait-library.component';
import { ModernMonster, Skill, Talent, Trait } from './data/dark-prince';
import { Dwm2Monster, dwm2Monsters } from './dwm2';
import { DrawerHistory } from './shared/drawer-history';
import { ResourceKind, ResourceLink } from './shared/resource';

type GameId = 'dqm3' | 'dwm2' | 'dwm1' | 'dqm4';
type ViewGroup = 'Resources' | 'Tools';
type ViewId = 'dark-prince-library' | 'dqm3-skills' | 'dqm3-traits' | 'dqm3-talents' | 'monster-finder' | 'dark-prince-path' | 'dqm3-team' |
  'dwm2-lookup' | 'dwm2-skills' | 'breeding-plan' | 'team-plan' | 'dwm-lookup' | 'dwm-skills' |
  'dqm4-lookup' | 'dqm4-skills' | 'dqm4-traits' | 'dqm4-talents' | 'dqm4-personalities' | 'dqm4-max-stats' | 'dqm4-paths' | 'dqm4-team';

interface View {
  id: ViewId;
  game: GameId;
  group: ViewGroup;
  label: string;
  description: string;
}

interface Openable {
  open(id: number | string): boolean;
  close(): void;
  openedId(): number | string | undefined;
}

const kickers: Record<GameId, string> = {
  dqm3: 'THE DARK PRINCE', dwm2: 'DRAGON WARRIOR MONSTERS 2', dwm1: 'DRAGON WARRIOR MONSTERS', dqm4: 'THE WITHERED WORLD',
};

@Component({
  selector: 'app-root',
  imports: [FormsModule, MaxStatsComponent, BreedingComponent, TeamPlannerComponent, MonsterLookupComponent,
    ModernLookupComponent, SynthesisPathComponent, SynthesisPlannerComponent, Dqm4MaxStatsComponent, SkillLibraryComponent, TraitLibraryComponent,
    TalentLibraryComponent, PersonalityChartComponent, ClassicSkillLibraryComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent implements OnInit {
  @ViewChildren(ModernLookupComponent) private modernMonsterPages!: QueryList<ModernLookupComponent>;
  @ViewChildren(SkillLibraryComponent) private skillPages!: QueryList<SkillLibraryComponent>;
  @ViewChildren(TraitLibraryComponent) private traitPages!: QueryList<TraitLibraryComponent>;
  @ViewChildren(TalentLibraryComponent) private talentPages!: QueryList<TalentLibraryComponent>;
  @ViewChildren(MonsterLookupComponent) private classicMonsterPages!: QueryList<MonsterLookupComponent>;
  @ViewChildren(ClassicSkillLibraryComponent) private classicSkillPages!: QueryList<ClassicSkillLibraryComponent>;
  private readonly document = inject(DOCUMENT);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly drawerHistory = inject(DrawerHistory);
  readonly monsters = monsters;
  readonly dwm2Monsters = dwm2Monsters;
  readonly groups: ViewGroup[] = ['Resources', 'Tools'];
  talents: Talent[] = [];
  traits: Trait[] = [];
  skills: Skill[] = [];
  readonly games: { id: GameId; label: string }[] = [
    { id: 'dqm3', label: 'The Dark Prince (DQM3)' },
    { id: 'dwm2', label: 'Dragon Warrior Monsters 2' },
    { id: 'dwm1', label: 'Dragon Warrior Monsters' },
    { id: 'dqm4', label: 'The Withered World (DQM4)' },
  ];
  readonly views: View[] = [
    { id: 'dark-prince-library', game: 'dqm3', group: 'Resources', label: 'Monsters', description: 'Filter by family, rank, and acquisition, then sort by number, name, or stats.' },
    { id: 'dqm3-skills', game: 'dqm3', group: 'Resources', label: 'Skills', description: 'Find skills by type, attribute, and attack type.' },
    { id: 'dqm3-traits', game: 'dqm3', group: 'Resources', label: 'Traits', description: 'Read trait effects and see which monsters and talents provide them.' },
    { id: 'dqm3-talents', game: 'dqm3', group: 'Resources', label: 'Talents', description: 'See the skills and traits each talent unlocks, in talent-point order.' },
    { id: 'monster-finder', game: 'dqm3', group: 'Tools', label: 'Max stats', description: 'Explore base stats and see how your breeding choices shape their potential.' },
    { id: 'dark-prince-path', game: 'dqm3', group: 'Tools', label: 'Synthesis paths', description: 'Find a route between two monsters, every recipe for a target, or everything a monster can lead to.' },
    { id: 'dqm3-team', game: 'dqm3', group: 'Tools', label: 'Team planner', description: 'Turn the monsters you have into a step-by-step synthesis plan for up to eight targets.' },
    { id: 'dwm2-lookup', game: 'dwm2', group: 'Resources', label: 'Monsters', description: 'Filter by family and breeding availability, and search by monster or skill.' },
    { id: 'dwm2-skills', game: 'dwm2', group: 'Resources', label: 'Skills', description: 'See which monsters learn each skill.' },
    { id: 'breeding-plan', game: 'dwm2', group: 'Tools', label: 'Breeding paths', description: 'Trace a path, find a recipe, or discover where one monster can lead.' },
    { id: 'team-plan', game: 'dwm2', group: 'Tools', label: 'Team planner', description: 'Turn the monsters you have into a practical plan for the monsters you want.' },
    { id: 'dwm-lookup', game: 'dwm1', group: 'Resources', label: 'Monsters', description: 'Browse the recorded skills and breeding recipes.' },
    { id: 'dwm-skills', game: 'dwm1', group: 'Resources', label: 'Skills', description: 'See which monsters learn each skill.' },
    { id: 'dqm4-lookup', game: 'dqm4', group: 'Resources', label: 'Monsters', description: 'Filter by family, rank, and acquisition, then sort by number, name, or stats.' },
    { id: 'dqm4-skills', game: 'dqm4', group: 'Resources', label: 'Skills', description: 'Find skills by type, attribute, and attack type.' },
    { id: 'dqm4-traits', game: 'dqm4', group: 'Resources', label: 'Traits', description: 'Read trait effects and see which monsters and talents provide them.' },
    { id: 'dqm4-talents', game: 'dqm4', group: 'Resources', label: 'Talents', description: 'See the skills and traits each talent unlocks, in talent-point order.' },
    { id: 'dqm4-personalities', game: 'dqm4', group: 'Resources', label: 'Personalities', description: 'Compare how each personality raises or lowers stat caps.' },
    { id: 'dqm4-max-stats', game: 'dqm4', group: 'Tools', label: 'Max stats', description: 'Estimate stat caps using ancestry, plus value, size, and personality.' },
    { id: 'dqm4-paths', game: 'dqm4', group: 'Tools', label: 'Synthesis paths', description: 'Find a route between two monsters, every recipe for a target, or everything a monster can lead to.' },
    { id: 'dqm4-team', game: 'dqm4', group: 'Tools', label: 'Team planner', description: 'Turn the monsters you have into a step-by-step synthesis plan for up to eight targets.' },
  ];
  private readonly dqm3DataViews: ViewId[] = ['dark-prince-library', 'dqm3-skills', 'dqm3-traits', 'dqm3-talents', 'dqm3-team'];
  activeView: ViewId = this.viewFromHash();
  game: GameId = this.views.find(view => view.id === this.activeView)!.game;
  dwmMonsters: Dwm2Monster[] | undefined;
  dqm4Data: { monsters: ModernMonster[]; talents: Talent[]; traits: Trait[]; skills: Skill[]; talentProgressions: TalentStatProgression[] } | undefined;
  dqm3Loaded = false;
  dqm3Loading = false;
  dwmLoading = false;
  dqm4Loading = false;
  dqm3Error = '';
  dwmError = '';
  dqm4Error = '';

  ngOnInit(): void {
    this.loadGame(this.game);
  }

  get currentView(): View {
    return this.views.find(view => view.id === this.activeView)!;
  }

  get kicker(): string {
    return kickers[this.game];
  }

  get showsDqm3Data(): boolean {
    return this.dqm3DataViews.includes(this.activeView);
  }

  viewsIn(group: ViewGroup): View[] {
    return this.views.filter(view => view.game === this.game && view.group === group);
  }

  @HostListener('window:hashchange')
  onHashChange(): void {
    if (this.document.defaultView?.location.hash === '#workspace') return;
    this.activate(this.viewFromHash());
  }

  selectGame(game: GameId): void {
    const view = this.views.find(item => item.game === game);
    if (view) this.navigate(view.id);
  }

  activate(view: ViewId): void {
    const next = this.views.find(item => item.id === view);
    if (!next) return;
    if (next.id !== this.activeView) {
      this.drawerHistory.clear();
      for (const page of this.resourcePages()) page.close();
    }
    this.activeView = next.id;
    this.game = next.game;
    this.loadGame(next.game);
  }

  /**
   * Shows a monster, skill, trait, or talent in a details panel over the current page. A panel it
   * replaces is remembered so the new panel can go back to it.
   */
  openResource(game: GameId, link: ResourceLink): void {
    const target = this.resourcePage(game, link.kind);
    if (!target) return;
    const previous = this.openPanel();
    if (previous?.page === target && previous.id === link.id) return;
    if (!target.open(link.id)) return;
    for (const page of this.resourcePages()) if (page !== target) page.close();
    if (previous) {
      this.drawerHistory.push(() => {
        for (const page of this.resourcePages()) page.close();
        previous.page.open(previous.id);
      });
    }
  }

  loadGame(game: GameId): void {
    if (game === 'dqm3' && !this.dqm3Loaded && !this.dqm3Loading) {
      this.dqm3Loading = true;
      this.dqm3Error = '';
      Promise.all([import('./data/talents.json'), import('./data/traits.json'), import('./data/skills.json')])
        .then(([talentData, traitData, skillData]) => {
          this.talents = talentData.default;
          this.traits = traitData.default;
          this.skills = skillData.default;
          this.dqm3Loaded = true;
        }).catch((error: unknown) => {
          this.dqm3Error = `Unable to load DQM3 library data: ${error instanceof Error ? error.message : String(error)}`;
        }).finally(() => {
          this.dqm3Loading = false;
          this.changeDetector.markForCheck();
        });
    }
    if (game === 'dwm1' && !this.dwmMonsters && !this.dwmLoading) {
      this.dwmLoading = true;
      this.dwmError = '';
      import('./data/dwm-monsters.json').then(data => {
        this.dwmMonsters = data.default;
      }).catch((error: unknown) => {
        this.dwmError = `Unable to load DWM data: ${error instanceof Error ? error.message : String(error)}`;
      }).finally(() => {
        this.dwmLoading = false;
        this.changeDetector.markForCheck();
      });
    }
    if (game === 'dqm4' && !this.dqm4Data && !this.dqm4Loading) {
      this.dqm4Loading = true;
      this.dqm4Error = '';
      Promise.all([import('./data/dqm4-monsters.json'), import('./data/dqm4-talents.json'), import('./data/dqm4-traits.json'),
        import('./data/dqm4-skills.json'), import('./data/dqm4-talent-stat-bonuses.json')])
        .then(([monsterData, talentData, traitData, skillData, progressionData]) => {
          this.dqm4Data = { monsters: monsterData.default as ModernMonster[], talents: talentData.default, traits: traitData.default,
            skills: skillData.default, talentProgressions: progressionData.default };
        }).catch((error: unknown) => {
          this.dqm4Error = `Unable to load DQM4 data: ${error instanceof Error ? error.message : String(error)}`;
        }).finally(() => {
          this.dqm4Loading = false;
          this.changeDetector.markForCheck();
        });
    }
  }

  private resourcePage(game: GameId, kind: ResourceKind): Openable | undefined {
    const modern = game === 'dqm3' || game === 'dqm4';
    switch (kind) {
      case 'monster': return modern ? this.modernMonsterPages.find(page => page.game() === game)
        : this.classicMonsterPages.find(page => page.idPrefix() === game);
      case 'skill': return modern ? this.skillPages.find(page => page.game() === game)
        : this.classicSkillPages.find(page => page.idPrefix() === game);
      case 'trait': return this.traitPages.find(page => page.game() === game);
      case 'talent': return this.talentPages.find(page => page.game() === game);
    }
  }

  private resourcePages(): Openable[] {
    const lists: (QueryList<Openable> | undefined)[] = [this.modernMonsterPages, this.skillPages, this.traitPages, this.talentPages,
      this.classicMonsterPages, this.classicSkillPages];
    return lists.flatMap(pages => pages?.toArray() ?? []);
  }

  private openPanel(): { page: Openable; id: number | string } | undefined {
    for (const page of this.resourcePages()) {
      const id = page.openedId();
      if (id !== undefined) return { page, id };
    }
    return undefined;
  }

  private navigate(view: ViewId): void {
    this.activate(view);
    const window = this.document.defaultView;
    if (window) window.location.hash = view;
  }

  private viewFromHash(): ViewId {
    const hash = this.document.defaultView?.location.hash.slice(1);
    return this.views.find(view => view.id === hash)?.id ?? 'dark-prince-library';
  }
}
