// Reads no store and writes nothing: the owner's page and the party view differ by `actions`.
import { useMemo, type ReactNode } from 'react';
import {
  getRuntimeClassById,
  getRuntimeCombatActions,
  getRuntimeEquipmentById,
  getRuntimeFeatById,
  getRuntimeMonsters,
  getRuntimeSpeciesById,
  getRuntimeSpeciesVariant,
  getRuntimeSpellById,
  getRuntimeSubclass,
  useContentLibrary
} from '@/data';
import { CharacterPortrait } from '@/components/character/CharacterPortrait';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  applyAbilityScoreBonuses,
  deriveAbilityScoreBonuses,
  deriveArmorClass,
  deriveCharacterHitPoints,
  deriveCharacterProficiencies,
  extractSelectedProficiencies,
  getActiveFeatures,
  getCharacterProficiencyBonus,
  getSpellcastingRulesSummary,
  resolveBackgroundGrantedFeat,
  resolveCharacterClasses,
  getRulesEdition,
  resolveCharacterEquipment,
  sortFeaturesByLevel
} from '@/lib/builderRules';
import type { FeatureContext } from '@/lib/featureFacets';
import { deriveAttacks, deriveSheetVitals } from '@/lib/sheetDerivations';
import { collectExpertiseSources, expertiseProficiencyKeys, resolveCharacterExpertise } from '@/lib/expertise';
import { resolveCharacterRollEffects } from '@/lib/rollEffects';
import { ABILITY_ORDER, abilityModifier } from '@/lib/sheetMath';
import { deriveDefences, deriveSenses, deriveUnarmedStrike } from '@/lib/sheetCombat';
import { deriveEncumbrance } from '@/lib/sheetInventory';
import { creditStartingCoins, withoutCoinLines } from '@/lib/startingCoins';
import { countedSpellPicks, isGrantedSpell, isSameSpell, resolveFeatOptionChoicePool, resolveFeatSpellEntries, resolveSubclassSpellEntries } from '@/lib/featGrants';
import { getPendingSubclassSpellLists } from '@/lib/subclassSpells';
import { applyShortRest, resolveClassResources } from '@/lib/sheetPlayState';
import { primaryCastingStat } from '@/lib/spellCasting';
import { SheetActionsPanel } from '@/components/character/SheetActionsPanel';
import { SheetDefencesCard } from '@/components/character/SheetCombatPanel';
import { AdvantageToggle } from '@/components/character/AdvantageToggle';
import { SheetEquipmentPanel } from '@/components/character/SheetEquipmentPanel';
import { SheetIdentityPanel } from '@/components/character/SheetIdentityPanel';
import { SheetPursePanel } from '@/components/character/SheetPursePanel';
import { SheetResourcesPanel, type HitDicePool } from '@/components/character/SheetResourcesPanel';
import { SheetSpellsPanel, type SheetSpellEntry } from '@/components/character/SheetSpellsPanel';
import { SubclassSpellOptions } from '@/components/spells/SubclassSpellOptions';
import { SheetFeatureList } from '@/components/character/SheetFeatureList';
import { SheetLevelControl } from '@/components/character/SheetLevelControl';
import { AdvancementTasks } from '@/components/character/AdvancementTasks';
import { deriveAdvancementTasks } from '@/lib/characterAdvancement';
import { getChosenFeatureOptions } from '@/lib/featureOptions';
import { SheetSpellcastingCard, SheetVitalsPanel } from '@/components/character/SheetVitalsPanel';
import { SheetWildShapePanel } from '@/components/character/SheetWildShapePanel';
import { formAttacks, formWalkingSpeed, resolveWildShape, shiftedAbilityScores, shiftedLongRestPatch } from '@/lib/wildShape';
import {
  ArmorClassCard,
  ProficiencyBonusCard,
  SheetQuickInfoRail
} from '@/components/character/SheetQuickInfoRail';
import { useFitsViewport, useSheetLayout } from '@/components/character/useSheetLayout';
import type { AbilityScores, Character, Feature } from '@/types/dnd';

const humanizeFallbackId = (value: string) => value.split('-').filter(Boolean).join(' ');
const isDefined = <T,>(value: T | null | undefined): value is T => Boolean(value);
const calculateModifier = (score: number): number => Math.floor((score - 10) / 2);
const normalizeEquipmentName = (value: string) => value.toLowerCase().replaceAll(/[^a-z0-9]+/g, ' ').trim();

interface CharacterSheetViewProps {
  character: Character;
  /** Buttons for the header row. The view itself never writes, so every action comes from here. */
  actions?: ReactNode;
  /** Rendered ahead of the title — a back link, usually. */
  leading?: ReactNode;
  /** Shown under the title. Used to say whose sheet this is when it is not the reader's. */
  note?: ReactNode;
  /** Omitting it is what makes the sheet read-only; every edit hands back a patch. */
  onChange?: (patch: Partial<Character>) => void;
  /** The owning page navigates; without this the choices still list, minus the links. */
  onOpenBuilder?: (path: string) => void;
}

export function CharacterSheetView({
  character: stored,
  actions,
  leading,
  note,
  onChange: onPatch,
  onOpenBuilder
}: Readonly<CharacterSheetViewProps>) {
  const { backgrounds, classes: classCatalogue, equipment, feats, spells: spellCatalogue } = useContentLibrary();
  const resolvedEquipment = useMemo(() => {
    return resolveCharacterEquipment({
      equipment: stored.equipment,
      getEquipmentById: getRuntimeEquipmentById,
      findEquipmentByName: (equipmentName) => equipment.find((entry) => normalizeEquipmentName(entry.name) === normalizeEquipmentName(equipmentName)),
      getClassById: getRuntimeClassById,
      getBackgroundById: (backgroundId) => backgrounds.find((entry) => entry.id === backgroundId)
    });
  }, [stored.equipment, backgrounds, equipment]);

  const character = useMemo(() => creditStartingCoins(stored, resolvedEquipment), [stored, resolvedEquipment]);
  // The first edit of an older character stores the credit it has been showing.
  const onChange = useMemo(() => {
    if (!onPatch || character === stored) return onPatch;
    const { currency, startingCoins } = character;
    return (patch: Partial<Character>) => onPatch({ currency, startingCoins, ...patch });
  }, [character, onPatch, stored]);
  const { railIsColumn, railIsSticky } = useSheetLayout();
  // 4rem of pinned header plus a rem of breathing room.
  const { ref: railRef, fits: railFits } = useFitsViewport(80);

  const species = getRuntimeSpeciesById(character.speciesId);
  const variant = character.variantId ? getRuntimeSpeciesVariant(character.speciesId, character.variantId) : undefined;
  const background = character.backgroundId ? backgrounds.find((entry) => entry.id === character.backgroundId) : undefined;

  const resolvedClasses = useMemo(() => {
    return resolveCharacterClasses({
      classes: character.classes,
      getClassById: getRuntimeClassById,
      getSubclassById: getRuntimeSubclass
    });
  }, [character.classes]);

  const classSpells = useMemo<SheetSpellEntry[]>(() => {
    return character.spells.map((entry) => {
      const spell = getRuntimeSpellById(entry.spellId);
      return {
        id: entry.spellId,
        name: spell?.name ?? humanizeFallbackId(entry.spellId),
        level: spell?.level ?? 0,
        spell,
        prepared: entry.prepared,
        alwaysPrepared: entry.alwaysPrepared
      };
    });
  }, [character.spells]);

  const featData = useMemo(() => {
    return character.feats.map((featId) => getRuntimeFeatById(featId)).filter(isDefined);
  }, [character.feats]);
  const grantedBackgroundFeat = useMemo(() => resolveBackgroundGrantedFeat(background, feats), [background, feats]);
  const backgroundSuggestedCharacteristics = useMemo(() => {
    if (!background) {
      return [];
    }

    return background.suggestedCharacteristics?.length
      ? background.suggestedCharacteristics
      : [
          ...background.personalityTraits,
          ...background.ideals,
          ...background.bonds,
          ...background.flaws
        ];
  }, [background]);
  let hasStructuredBackgroundCharacteristics = false;
  if (background) {
    hasStructuredBackgroundCharacteristics = background.personalityTraits.length > 0
      || background.ideals.length > 0
      || background.bonds.length > 0
      || background.flaws.length > 0;
  }
  let backgroundCharacteristicsContent = null;

  if (hasStructuredBackgroundCharacteristics) {
    backgroundCharacteristicsContent = (
      <>
        <div>
          <h4 className="mb-2 font-medium">Personality Traits</h4>
          <ul className="space-y-1">
            {background?.personalityTraits.slice(0, 3).map((trait) => (
              <li key={trait} className="text-sm text-muted-foreground">• {trait}</li>
            ))}
          </ul>
        </div>

        <div>
          <h4 className="mb-2 font-medium">Ideals</h4>
          <ul className="space-y-1">
            {background?.ideals.slice(0, 3).map((ideal) => (
              <li key={ideal} className="text-sm text-muted-foreground">• {ideal}</li>
            ))}
          </ul>
        </div>
      </>
    );
  } else if (backgroundSuggestedCharacteristics.length > 0) {
    backgroundCharacteristicsContent = (
      <div>
        <h4 className="mb-2 font-medium">Suggested Characteristics</h4>
        <ul className="space-y-1">
          {backgroundSuggestedCharacteristics.map((trait) => (
            <li key={trait} className="text-sm text-muted-foreground">• {trait}</li>
          ))}
        </ul>
      </div>
    );
  }
  const allFeatData = useMemo(() => {
    const byId = new Map(featData.map((entry) => [entry.id, entry]));
    if (grantedBackgroundFeat) {
      byId.set(grantedBackgroundFeat.id, grantedBackgroundFeat);
    }

    return Array.from(byId.values());
  }, [featData, grantedBackgroundFeat]);

  // Which printing this character plays, so a feat naming "misty step" resolves to the right one.
  const preferredEdition = useMemo(() => {
    const first = resolvedClasses[0]?.cls;
    return getRulesEdition(first?.sourceId, first?.source);
  }, [resolvedClasses]);

  // A feat's spells are the feat's, not a class's: they never counted against a known or prepared
  // limit, and before this they simply never reached the sheet at all.
  const featSpells = useMemo(() => {
    return resolveFeatSpellEntries(allFeatData, character.featSpellSelections, spellCatalogue, preferredEdition);
  }, [allFeatData, character.featSpellSelections, preferredEdition, spellCatalogue]);

  const { subclassSpellOptions, subclassSpellSelections } = character;
  const subclassSpells = useMemo(
    () => resolveSubclassSpellEntries(resolvedClasses, { subclassSpellOptions, subclassSpellSelections }, spellCatalogue),
    [resolvedClasses, spellCatalogue, subclassSpellOptions, subclassSpellSelections]
  );

  const selectedSpells = useMemo<SheetSpellEntry[]>(() => {
    // One the player also picked keeps its row, and its Remove button.
    const picked = classSpells.map((entry) => isGrantedSpell(subclassSpells, entry.name)
      ? { ...entry, prepared: true, alwaysPrepared: true }
      : entry);
    const pickedNames = new Set(picked.map((entry) => entry.name.toLowerCase()));
    const granted = [
      ...subclassSpells
        .filter((entry) => !entry.spellbook || !featSpells.some((feat) => isSameSpell(feat, entry.name)))
        .map((entry) => ({ ...entry, grantedBy: entry.subclassName })),
      ...featSpells
        .filter((entry) => !isGrantedSpell(subclassSpells, entry.name))
        .map((entry) => ({ ...entry, grantedBy: entry.featName, spellbook: false }))
    ];
    return [
      ...picked,
      ...granted
        .filter((entry) => !pickedNames.has(entry.name.toLowerCase()))
        .map(({ id, name, level, spell, grantedBy, spellbook }) => ({ id, name, level, spell, prepared: !spellbook, grantedBy, spellbook }))
    ];
  }, [classSpells, featSpells, subclassSpells]);

  const derivedProficiencies = useMemo(() => {
    return deriveCharacterProficiencies({
      character,
      resolvedClasses,
      background,
      species,
      variant
    });
  }, [character, background, resolvedClasses, species, variant]);

  const activeFeatures = useMemo(() => {
    return getActiveFeatures({
      species,
      variant,
      resolvedClasses,
      feats: allFeatData,
      selectedFeatures: character.features
    });
  }, [character.features, allFeatData, resolvedClasses, species, variant]);

  // An option the player chose is a feature in its own right — an Eldritch Invocation that says
  // "as a Bonus Action" belongs in the turn list as much as the class feature that offered it.
  const activeFeaturesWithChoices = useMemo<Feature[]>(() => {
    const chosen = activeFeatures.flatMap((feature) =>
      getChosenFeatureOptions(feature, character.features).map((option) => ({
        id: option.id,
        name: option.name,
        description: option.description,
        level: feature.level,
        source: feature.source
      })));
    return [...activeFeatures, ...chosen];
  }, [activeFeatures, character.features]);

  // Darkvision and its siblings, read the same way the defences are: out of the feature's own text.
  const senses = useMemo(() => deriveSenses(activeFeaturesWithChoices), [activeFeaturesWithChoices]);

  const derivedAbilityBonuses = useMemo(() => {
    return deriveAbilityScoreBonuses({
      abilityScores: character.abilityScores,
      background,
      species,
      variant,
      feats: allFeatData,
      abilityScoreChoiceModes: character.abilityScoreChoiceModes,
      abilityScoreChoiceSelections: character.abilityScoreChoiceSelections
    });
  }, [character.abilityScores, character.abilityScoreChoiceModes, character.abilityScoreChoiceSelections, allFeatData, background, species, variant]);

  const displayedAbilityScores = useMemo(() => {
    const storedBonuses = Object.keys(character.abilityScoreBonuses ?? {}).length > 0
      ? character.abilityScoreBonuses
      : derivedAbilityBonuses;
    return applyAbilityScoreBonuses(character.abilityScores, storedBonuses);
  }, [character.abilityScoreBonuses, character.abilityScores, derivedAbilityBonuses]);

  // A shape-shifting feature is found by what its own text says, so nothing here names the Druid.
  const monsters = getRuntimeMonsters();
  const shift = useMemo(
    () => resolveWildShape({
      character,
      classFeatures: resolvedClasses.map(({ cls, entry }) => ({ features: cls.features, level: entry.level })),
      monsters,
      edition: preferredEdition
    }),
    [character, monsters, preferredEdition, resolvedClasses]
  );
  const form = shift?.form;

  // "Your game statistics are replaced by the Beast's stat block": the figures a player reads mid
  // fight come from the form, while hit points, the purse and the class's own pools stay the
  // character's — which is what both printings' Game Statistics paragraph says.
  const sheetScores = useMemo(
    () => (form && shift ? shiftedAbilityScores(displayedAbilityScores, form, shift.rules) : displayedAbilityScores),
    [displayedAbilityScores, form, shift]
  );

  const displayedHp = character.hp.maximum > 0
    ? character.hp
    : deriveCharacterHitPoints({
      classes: character.classes,
      abilityScores: displayedAbilityScores,
      previousHp: character.hp,
      getClassById: getRuntimeClassById
    });
  const characterWithResolvedHp = useMemo(
    () => (character.hp === displayedHp ? character : { ...character, hp: displayedHp }),
    [character, displayedHp]
  );

  const derivedArmor = useMemo(() => {
    // The stat block states one number and no formula, so a shifted character wears the beast's.
    if (form) {
      return { value: form.ac, source: `${form.name} stat block`, proficient: true };
    }

    return deriveArmorClass({
      abilityScores: displayedAbilityScores,
      proficiencies: derivedProficiencies,
      equipment: resolvedEquipment,
      activeFeatures
    });
  }, [activeFeatures, derivedProficiencies, displayedAbilityScores, form, resolvedEquipment]);

  const totalLevel = character.classes.reduce((sum, entry) => sum + entry.level, 0) || 1;
  const proficiencyBonus = getCharacterProficiencyBonus(totalLevel);

  // Rages, Ki Points, Channel Divinity, Second Wind: whatever this character's classes state, at
  // the level they hold in each. A pool sized by an ability reads the scores the sheet displays.
  const classResources = useMemo(
    () => resolveClassResources(character, getRuntimeClassById, {
      abilityModifier: (ability) => abilityModifier(displayedAbilityScores[ability]),
      proficiencyBonus
    }),
    [character, displayedAbilityScores, proficiencyBonus],
  );

  // Expertise doubles the bonus on the proficiencies the feature's own text says it covers.
  const expertise = useMemo(
    () => resolveCharacterExpertise(
      collectExpertiseSources(resolvedClasses.map(({ cls, subclass, entry }) => ({ cls, subclass, level: entry.level }))),
      { skills: derivedProficiencies.skills, tools: derivedProficiencies.tools },
      character.expertiseSelections
    ),
    [character.expertiseSelections, derivedProficiencies.skills, derivedProficiencies.tools, resolvedClasses],
  );
  const expertiseKeys = useMemo(() => expertiseProficiencyKeys(expertise), [expertise]);

  // What a feature does to a d20 test, read the same way the senses and the defences are. A pool
  // the character has not entered states its advantage flatly, so Rage's is held back until it is.
  const rollEffects = useMemo(() => {
    const dormantFeatureNames = new Set(
      classResources
        .filter((resource) => resource.activatable && !resource.active)
        .map((resource) => (resource.featureName ?? resource.name).toLowerCase()),
    );
    const abilityModifiers = Object.fromEntries(
      Object.entries(displayedAbilityScores).map(([ability, score]) => [ability, calculateModifier(score)]),
    );
    return resolveCharacterRollEffects(activeFeaturesWithChoices, {
      dormantFeatureNames,
      bonusContext: { proficiencyBonus, abilityModifiers }
    });
  }, [activeFeaturesWithChoices, classResources, displayedAbilityScores, proficiencyBonus]);

  const vitals = useMemo(() => {
    return deriveSheetVitals({
      abilityScores: sheetScores,
      proficiencies: derivedProficiencies,
      resolvedClasses,
      // Species speed is the walking speed; 30 is the default when nothing is chosen yet, and a
      // shape-shifted character moves at the form's.
      speed: form ? formWalkingSpeed(form) : species?.speed ?? 30,
      totalLevel,
      senses,
      rollEffects,
      expertiseKeys
    });
  }, [derivedProficiencies, expertiseKeys, form, resolvedClasses, rollEffects, senses, sheetScores, species, totalLevel]);

  const castingStat = useMemo(() => primaryCastingStat(vitals.spellcasting), [vitals.spellcasting]);

  // A level clause counts the class's level, and columns come from its own table.
  const featureContext = useMemo<FeatureContext>(
    () => ({
      level: totalLevel,
      classLevels: Object.fromEntries(
        resolvedClasses.map(({ entry, cls }) => [(cls?.name ?? entry.classId).toLowerCase(), entry.level])
      ),
      abilityModifiers: Object.fromEntries(
        ABILITY_ORDER.map((ability) => [ability, abilityModifier(displayedAbilityScores[ability])])
      ),
      proficiencyBonus,
      spellSaveDc: castingStat?.saveDc,
      siblingFeatures: activeFeaturesWithChoices,
      tableDice: Object.fromEntries(
        resolvedClasses.flatMap(({ entry, cls }) =>
          (cls?.featureDice ?? []).map((column) => [
            column.featureName.toLowerCase(),
            { perLevel: column.perLevel, level: entry.level }
          ])
        )
      )
    }),
    [activeFeaturesWithChoices, castingStat, displayedAbilityScores, proficiencyBonus, resolvedClasses, totalLevel]
  );

  const attacks = useMemo(() => {
    // "You can't use any of your special senses… your ability to handle objects is determined by
    // the form's limbs": a shifted character attacks with the stat block's own actions, not the
    // longsword that is lying in their space.
    if (form) {
      return formAttacks(form);
    }

    return [
      ...deriveAttacks({
        equipment: resolvedEquipment,
        abilityScores: displayedAbilityScores,
        proficiencyBonus: vitals.proficiencyBonus,
        weaponProficiencies: derivedProficiencies.weapons
      }),
      // Nobody has to equip their fists, so the sheet has to know about them itself — including
      // what a trait or the Monk's Martial Arts says about the damage and the ability used.
      deriveUnarmedStrike(displayedAbilityScores, vitals.proficiencyBonus, {
        features: activeFeaturesWithChoices,
        featureContext
      })
    ];
  }, [activeFeaturesWithChoices, derivedProficiencies.weapons, displayedAbilityScores, featureContext, form, resolvedEquipment, vitals.proficiencyBonus]);

  // What this character shrugs off, read from the feature's own sentences.
  const defences = useMemo(() => deriveDefences(activeFeaturesWithChoices), [activeFeaturesWithChoices]);

  const spellcastingRules = useMemo(() => {
    return getSpellcastingRulesSummary({
      selectedClasses: resolvedClasses.map(({ entry, cls, subclass }) => ({
        cls,
        level: entry.level,
        subclassId: entry.subclassId,
        subclass
      })),
      abilityScores: displayedAbilityScores,
      selectedSpells: countedSpellPicks(character.spells, subclassSpells, getRuntimeSpellById),
      getSpellById: getRuntimeSpellById
    });
  }, [character.spells, displayedAbilityScores, resolvedClasses, subclassSpells]);

  const hitDicePools = useMemo<HitDicePool[]>(() => {
    return resolvedClasses
      .filter(({ cls }) => cls.hitDie > 0)
      .map(({ cls, entry }) => ({
        classId: entry.classId,
        className: cls.name,
        die: `d${cls.hitDie}`,
        total: entry.level,
        used: Math.min(entry.hitDiceUsed ?? 0, entry.level)
      }));
  }, [resolvedClasses]);

  const classSummary = resolvedClasses
    .map(({ entry, cls, subclass }) => {
      const label = `${cls.name} ${entry.level}`;
      return subclass ? `${label} (${subclass.name})` : label;
    })
    .join(' / ');
  // A feat reads as one entry with its benefits under it, which is what the books print. Its own
  // borrowed-option picks (Eldritch Adept's invocation) are features in their own right.
  const featCards = useMemo<Feature[]>(() => {
    return allFeatData.flatMap((feat) => [
      {
        id: feat.id,
        name: feat.name,
        level: 1,
        source: feat.source,
        description: [
          feat.description,
          ...feat.features.map((benefit) => (benefit.name ? `${benefit.name}. ${benefit.description}` : benefit.description))
        ].filter(Boolean).join('\n\n')
      },
      ...(feat.optionChoices ?? []).map((choice) => ({
        id: choice.id,
        name: `${feat.name}: ${choice.featureName}`,
        level: 1,
        source: feat.source,
        description: choice.label,
        chooseCount: choice.count,
        options: resolveFeatOptionChoicePool(choice, classCatalogue, preferredEdition)
      }))
    ]);
  }, [allFeatData, classCatalogue, preferredEdition]);

  // Everything this character has earned from its levels and not yet chosen. Derived from the same
  // classes, species and feats the rest of the sheet reads, so nothing here names a class feature.
  const advancementTasks = useMemo(() => {
    // A saved character stores the merged proficiency list; the skill picks are what is left once
    // the grants are subtracted, which is also what the builder shows on reopening.
    const selectedSkills = extractSelectedProficiencies({ character, resolvedClasses, background, species, variant }).skills;
    return deriveAdvancementTasks({
      character,
      selectedSkills,
      resolvedClasses,
      species,
      variant,
      background,
      featCatalogue: feats,
      feats: allFeatData,
      spellcastingRules,
      expertiseProficiencies: { skills: derivedProficiencies.skills, tools: derivedProficiencies.tools }
    });
  }, [allFeatData, background, character, derivedProficiencies.skills, derivedProficiencies.tools, feats, resolvedClasses, species, spellcastingRules, variant]);

  const encumbrance = useMemo(() => {
    return deriveEncumbrance({
      character,
      selections: resolvedEquipment,
      strength: displayedAbilityScores.strength
    });
  }, [character, displayedAbilityScores.strength, resolvedEquipment]);

  // Both printings state Dodge and Disengage, and their wordings differ — so the character gets the
  // list from the printing it plays, resolved the same way a feat's spells are.
  const combatActions = useMemo(() => {
    return getRuntimeCombatActions().filter(
      (action) => getRulesEdition(action.sourceId, action.source) === preferredEdition
    );
  }, [preferredEdition]);

  const hasSpellcasting = selectedSpells.length > 0
    || getPendingSubclassSpellLists(resolvedClasses).length > 0
    || vitals.spellcasting.length > 0
    || spellcastingRules.slotsByLevel.some((count) => count > 0)
    || spellcastingRules.pactSlotsByLevel.some((count) => count > 0);
  const abilityBonusFor = (ability: keyof AbilityScores) =>
    character.abilityScoreBonuses?.[ability] ?? derivedAbilityBonuses[ability] ?? 0;

  return (
    // `sheet-dense` tightens every Card inside the sheet (index.css). A play sheet is a document a
    // player reads at speed, and shadcn's default card chrome is most of a laptop screen.
    <div className="sheet-dense space-y-4 sm:space-y-6">
      {/* The header is not sticky. In landscape there are ~390px of height, and a pinned header on
          top of a pinned rail leaves no room for the thing being read. */}
      <div className="flex flex-wrap items-center gap-3 sm:gap-4">
        {leading}
        <CharacterPortrait character={character} className="size-20 short:size-14" />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold sm:text-3xl short:text-xl">{character.name}</h1>
          <p className="text-muted-foreground short:hidden">
            Level {totalLevel} {species?.name ?? 'Unknown Species'} {classSummary}
          </p>
          {/* The rail's numbers are the form's while this shows, so it says so where the name is. */}
          {form ? (
            <Badge className="mt-1">
              {shift?.feature.name}: {form.name}
            </Badge>
          ) : null}
          {note}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onChange ? (
            <>
              <SheetLevelControl
                character={character}
                resolvedClasses={resolvedClasses}
                classCatalogue={classCatalogue}
                abilityScores={displayedAbilityScores}
                onChange={onChange}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-11"
                onClick={() => onChange(applyShortRest(character, classResources))}
              >
                Short Rest
              </Button>
              <Button
                type="button"
                size="sm"
                className="min-h-11"
                onClick={() => onChange(shiftedLongRestPatch(characterWithResolvedHp, classResources, shift))}
              >
                Long Rest
              </Button>
            </>
          ) : null}
          {actions}
        </div>
      </div>

      <AdvantageToggle />

      <AdvancementTasks tasks={advancementTasks} onOpen={onOpenBuilder} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] lg:gap-6">
        {/* Pinned only while the whole rail fits under the header. A taller one scrolls with the
            page, because giving it a scrollbar of its own makes reaching its bottom two gestures on
            two surfaces. */}
        <div ref={railRef} className={railIsSticky && railFits ? 'lg:sticky lg:top-16' : undefined}>
          <SheetQuickInfoRail
            character={characterWithResolvedHp}
            abilityScores={sheetScores}
            baseAbilityScores={character.abilityScores}
            abilityBonusFor={abilityBonusFor}
            armor={derivedArmor}
            proficiencyBonus={proficiencyBonus}
            totalLevel={totalLevel}
            vitals={vitals}
            shift={shift}
            railIsColumn={railIsColumn}
            onChange={onChange}
          />
        </div>

        <Tabs defaultValue="actions" className="min-w-0">
          {/* Six labels never fit 390px, so the strip scrolls at each label's natural width rather
              than clipping every one of them at both ends. */}
          <TabsList className="w-full justify-start overscroll-x-contain [&>*]:flex-none coarse:h-auto coarse:[&>*]:min-h-11">
            {railIsColumn ? null : <TabsTrigger value="stats">Stats</TabsTrigger>}
            <TabsTrigger value="actions">Actions</TabsTrigger>
            {hasSpellcasting ? <TabsTrigger value="spells">Spells</TabsTrigger> : null}
            <TabsTrigger value="equipment">Equipment</TabsTrigger>
            <TabsTrigger value="features">Features</TabsTrigger>
            <TabsTrigger value="description">Description</TabsTrigger>
          </TabsList>

          {/* Saves, skills and the passives live in the rail wherever there is a column for them.
              Below that they are here instead, so nothing on the sheet renders twice. */}
          {railIsColumn ? null : (
            <TabsContent value="stats" className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <ArmorClassCard armor={derivedArmor} />
                <ProficiencyBonusCard proficiencyBonus={proficiencyBonus} totalLevel={totalLevel} />
              </div>
              <SheetVitalsPanel vitals={vitals} />
            </TabsContent>
          )}

          {/* One table, full width. The columns are what make it dense, and splitting the tab into
              two columns leaves each of them too narrow for six of them. */}
          <TabsContent value="actions" className="space-y-4">
            {/* Above the table: which body the rows below belong to is the first thing to read. */}
            {shift ? (
              <SheetWildShapePanel
                character={character}
                shift={shift}
                monsters={monsters}
                resource={classResources.find((entry) => entry.featureName === shift.feature.name)}
                onChange={onChange}
              />
            ) : null}

            <SheetActionsPanel
              character={character}
              attacks={attacks}
              spells={selectedSpells}
              features={activeFeaturesWithChoices}
              classResources={classResources}
              castingStat={castingStat}
              combatActions={combatActions}
              characterLevel={totalLevel}
              featureContext={featureContext}
              slotsByLevel={spellcastingRules.slotsByLevel}
              pactSlotsByLevel={spellcastingRules.pactSlotsByLevel}
              rollEffects={rollEffects}
              onChange={onChange}
            />

            <SheetResourcesPanel
              character={character}
              hitDice={hitDicePools}
              slotsByLevel={spellcastingRules.slotsByLevel}
              pactSlotsByLevel={spellcastingRules.pactSlotsByLevel}
              classResources={classResources}
              constitutionModifier={calculateModifier(displayedAbilityScores.constitution)}
              onChange={onChange}
            />
          </TabsContent>

          {hasSpellcasting ? (
            <TabsContent value="spells" className="space-y-4">
              <SheetSpellcastingCard vitals={vitals} />
              <SubclassSpellOptions
                resolvedClasses={resolvedClasses}
                character={character}
                spells={spellCatalogue}
                pendingOnly
                onChange={onChange}
              />
              <SheetSpellsPanel
                character={character}
                spells={selectedSpells}
                catalogue={spellCatalogue}
                castingStats={vitals.spellcasting}
                slotsByLevel={spellcastingRules.slotsByLevel}
                pactSlotsByLevel={spellcastingRules.pactSlotsByLevel}
                characterLevel={totalLevel}
                preparedLimit={spellcastingRules.preparedSpellLimit}
                rollEffects={rollEffects}
                onChange={onChange}
              />
            </TabsContent>
          ) : null}

          <TabsContent value="equipment" className="space-y-4">
            <SheetPursePanel character={character} encumbrance={encumbrance} onChange={onChange} />
            <SheetEquipmentPanel
              character={character}
              selections={withoutCoinLines(resolvedEquipment)}
              catalogue={equipment}
              onChange={onChange}
            />
          </TabsContent>

          <TabsContent value="features" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Species Features: {species?.name}</CardTitle>
              </CardHeader>
              <CardContent>
                <SheetFeatureList
                  features={[...(species?.features ?? []), ...(variant?.features ?? [])]}
                  selections={character.features}
                  idPrefix="species"
                  emptyMessage="No species features are recorded for this character."
                  character={character}
                  classResources={classResources}
                  featureContext={featureContext}
                  onChange={onChange}
                />
              </CardContent>
            </Card>

            {resolvedClasses.map(({ entry, cls, subclass }) => (
              <Card key={cls.id}>
                <CardHeader>
                  <CardTitle>{cls.name} Features</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <SheetFeatureList
                    features={sortFeaturesByLevel(cls.features.filter((feature) => feature.level <= entry.level))}
                    selections={character.features}
                    idPrefix={cls.id}
                    character={character}
                    classResources={classResources}
                    featureContext={{ ...featureContext, level: entry.level }}
                    onChange={onChange}
                  />
                  {subclass && subclass.features.some((feature) => feature.level <= entry.level) && (
                    <div className="space-y-3 rounded-lg border p-4">
                      <div className="flex items-center gap-2">
                        <h4 className="font-medium">{subclass.name}</h4>
                        <Badge variant="outline">Subclass</Badge>
                      </div>
                      <SheetFeatureList
                        features={sortFeaturesByLevel(subclass.features.filter((feature) => feature.level <= entry.level))}
                        selections={character.features}
                        idPrefix={subclass.id}
                        character={character}
                        classResources={classResources}
                        featureContext={{ ...featureContext, level: entry.level }}
                        onChange={onChange}
                      />
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}

            {featCards.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Feats</CardTitle>
                </CardHeader>
                <CardContent>
                  <SheetFeatureList
                    features={featCards}
                    selections={character.features}
                    idPrefix="feat"
                    character={character}
                    classResources={classResources}
                    featureContext={featureContext}
                    onChange={onChange}
                  />
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* More than the background now: what this character is proficient in and what they
              shrug off are read here too, which is where a reader looks for them. */}
          <TabsContent value="description" className="space-y-4">
            <SheetIdentityPanel character={character} onChange={onChange} />

            <Card>
              <CardHeader>
                <CardTitle>Background: {background?.name}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-muted-foreground">{background?.description}</p>

                <Separator />

                <div>
                  <h4 className="font-medium">Feature: {background?.feature.name}</h4>
                  <p className="text-sm text-muted-foreground">{background?.feature.description}</p>
                </div>

                <Separator />

                {backgroundCharacteristicsContent}
              </CardContent>
            </Card>

            <SheetDefencesCard defences={defences} />

            <Card>
              <CardHeader>
                <CardTitle>Proficiencies</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <span className="font-medium">Saving Throws: </span>
                  <span className="text-muted-foreground">
                    {derivedProficiencies.saves.map((entry) => entry.charAt(0).toUpperCase() + entry.slice(1)).join(', ') || 'None'}
                  </span>
                </div>
                <Separator />
                <div>
                  <span className="font-medium">Skills: </span>
                  <span className="text-muted-foreground">{derivedProficiencies.skills.join(', ') || 'None'}</span>
                </div>
                <Separator />
                <div>
                  <span className="font-medium">Tools: </span>
                  <span className="text-muted-foreground">{derivedProficiencies.tools.join(', ') || 'None'}</span>
                </div>
                <Separator />
                <div>
                  <span className="font-medium">Languages: </span>
                  <span className="text-muted-foreground">{derivedProficiencies.languages.join(', ') || 'None'}</span>
                </div>
                <Separator />
                <div>
                  <span className="font-medium">Armor: </span>
                  <span className="text-muted-foreground">{derivedProficiencies.armor.join(', ') || 'None'}</span>
                </div>
                <Separator />
                <div>
                  <span className="font-medium">Weapons: </span>
                  <span className="text-muted-foreground">{derivedProficiencies.weapons.join(', ') || 'None'}</span>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
