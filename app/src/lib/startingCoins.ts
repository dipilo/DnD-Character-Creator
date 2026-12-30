import type { Character, CoinUnit } from '@/types/dnd';
import { COIN_UNITS, getCoins, setCoins } from '@/lib/sheetPlayState';

export type Coins = Partial<Record<CoinUnit, number>>;

// "5 gp", "Option B (110 GP)", "A belt pouch containing 15 gp", "Robe, 8 gp".
const TRAILING_COINS = /^(.*?)[\s,(]*(\d[\d,]*)\s*(cp|sp|ep|gp|pp)\)?$/i;

/** The item and the coins of one starting-equipment line; an empty label is coins alone. */
export function splitStartingCoins(line: string): { label: string; coins?: Coins } {
  const match = TRAILING_COINS.exec(line.trim());
  // "worth 50 gp" prices the item; it is not money.
  if (!match || /\b(?:worth|valued? at|costing)$/i.test(match[1])) return { label: line };

  const label = match[1].replace(/[\s,]*\b(?:and|containing)$/i, '').trim();
  return {
    label: /^option [a-z]$/i.test(label) ? '' : label,
    coins: { [match[3].toLowerCase()]: Number(match[2].replaceAll(',', '')) }
  };
}

interface CoinGrant {
  quantity: number;
  coins?: Coins;
  item?: unknown;
  coinsOnly?: boolean;
}

/** Money belongs to the purse, so a line that is only money is never a carried item. */
export const withoutCoinLines = <T extends CoinGrant>(selections: readonly T[]): T[] =>
  selections.filter((entry) => !entry.coinsOnly);

const sumCoins = (selections: readonly CoinGrant[]): Coins => {
  const total: Coins = {};
  for (const entry of selections) {
    for (const unit of COIN_UNITS) {
      const amount = (entry.coins?.[unit] ?? 0) * Math.max(0, entry.quantity);
      if (amount > 0) total[unit] = (total[unit] ?? 0) + amount;
    }
  }
  return total;
};

type Purse = Pick<Character, 'currency' | 'startingCoins'>;

/** Pays in only what the loadout grants beyond what was already paid, so saving twice is free. */
export function settleStartingCoins(purse: Purse, selections: readonly CoinGrant[]): Purse {
  const granted = sumCoins(selections);
  let currency = purse.currency;
  for (const unit of COIN_UNITS) {
    const amount = granted[unit] ?? 0;
    const held = getCoins({ currency }, unit);
    // Before the credit existed the player typed it in by hand, so a purse that covers it has it.
    const alreadyTyped = !purse.startingCoins && held >= amount;
    const change = alreadyTyped ? 0 : amount - (purse.startingCoins?.[unit] ?? 0);
    if (change !== 0) currency = setCoins({ currency }, unit, held + change).currency;
  }
  return { currency, startingCoins: granted };
}

/** A character saved before the credit existed; once credited, only the builder settles again. */
export function creditStartingCoins(character: Character, selections: readonly CoinGrant[]): Character {
  if (character.startingCoins || !selections.some((entry) => entry.coins)) return character;
  return { ...character, ...settleStartingCoins(character, selections) };
}
