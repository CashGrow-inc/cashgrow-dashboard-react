import React, { useEffect, useMemo, useState } from 'react';
import { CategoryForecast, ForecastGroup, useAuth } from '../AuthContext';
import { useCategoryForecastQuery } from '../hooks/financeQueries';
import { useViewMonth } from '../contexts/MonthContext';
import { ForecastDetail } from './Forecast';
import { formatCurrency } from './shared';

const STORAGE_KEY_PREFIX = 'growCategory_';
const DEFAULT_CATEGORY = 'Groceries';

const GROUP_LABELS: [ForecastGroup, string][] = [
  ['monthlies', 'Monthlies'],
  ['fixed_costs', 'Fixed'],
  ['unplanned', 'Unplanned'],
];

// Group plus name: the same category name can appear in more than one group.
const keyOf = (c: CategoryForecast) => `${c.category_group}:${c.category}`;
const nameOf = (key: string) => key.slice(key.indexOf(':') + 1);

function readStored(storageKey: string | null): string | null {
  if (!storageKey) return null;
  try {
    return localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

/**
 * One category the user pins to the Grow screen, shown with the same
 * spent-vs-forecast view as a Monthlies row. The choice is per user and per
 * device (localStorage); it reuses the forecast query the other screens share.
 */
const GrowCategoryCard: React.FC = () => {
  const { user } = useAuth();
  const { isCurrentMonth } = useViewMonth();
  const { data, isLoading } = useCategoryForecastQuery(true);

  const storageKey = user?.id ? `${STORAGE_KEY_PREFIX}${user.id}` : null;
  const [savedKey, setSavedKey] = useState<string | null>(() => readStored(storageKey));
  useEffect(() => {
    setSavedKey(readStored(storageKey));
  }, [storageKey]);

  const categories = data?.categories ?? [];
  const byKey = useMemo(() => new Map(categories.map((c) => [keyOf(c), c])), [categories]);

  // Nothing saved yet: Groceries if there is one, otherwise the biggest spender.
  const selectedKey = useMemo(() => {
    if (savedKey) return savedKey;
    if (categories.length === 0) return null;
    const groceries = categories.find((c) => c.category.toLowerCase() === DEFAULT_CATEGORY.toLowerCase());
    if (groceries) return keyOf(groceries);
    return keyOf(categories.reduce((top, c) => (c.spent > top.spent ? c : top)));
  }, [savedKey, categories]);

  const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const key = e.target.value;
    setSavedKey(key);
    if (!storageKey) return;
    try {
      localStorage.setItem(storageKey, key);
    } catch {
      // Storage unavailable (private mode etc.): the choice lasts this session only.
    }
  };

  if (!isLoading && categories.length === 0) return null;

  const selected = selectedKey ? byKey.get(selectedKey) : undefined;

  return (
    <div className="bg-white rounded-2xl shadow-sm p-5">
      <div className="flex justify-between items-center gap-2">
        <h2 className="text-slate-600 font-medium text-lg truncate">
          {selectedKey ? nameOf(selectedKey) : 'Category'}
        </h2>
        {selectedKey && (
          <select
            value={selectedKey}
            onChange={handleChange}
            aria-label="Category to show"
            className="text-sm font-semibold text-blue-600 bg-transparent max-w-[45%] focus:outline-none cursor-pointer"
          >
            {!selected && <option value={selectedKey}>{nameOf(selectedKey)}</option>}
            {GROUP_LABELS.map(([group, label]) => {
              const options = categories
                .filter((c) => c.category_group === group)
                .sort((a, b) => a.category.localeCompare(b.category));
              if (options.length === 0) return null;
              return (
                <optgroup key={group} label={label}>
                  {options.map((c) => (
                    <option key={keyOf(c)} value={keyOf(c)}>{c.category}</option>
                  ))}
                </optgroup>
              );
            })}
          </select>
        )}
      </div>
      {isLoading ? (
        <div className="text-2xl font-bold text-slate-800 mt-2">...</div>
      ) : selected ? (
        <>
          <div className="text-2xl min-[390px]:text-3xl font-bold text-slate-800 mt-2">
            ${formatCurrency(selected.spent)}
          </div>
          <ForecastDetail forecast={selected} isCurrentMonth={isCurrentMonth} />
        </>
      ) : (
        <p className="text-sm text-slate-500 mt-2">
          No spending in {selectedKey ? nameOf(selectedKey) : 'this category'} this month.
        </p>
      )}
    </div>
  );
};

export default GrowCategoryCard;
