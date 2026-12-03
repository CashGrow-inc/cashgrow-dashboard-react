import React, { useEffect, useMemo, useState } from 'react';
import { CategoryForecast, ForecastGroup, useAuth } from '../AuthContext';
import { useCategoryForecastQuery } from '../hooks/financeQueries';
import { useViewMonth } from '../contexts/MonthContext';
import { ForecastDetail, formatRounded } from './Forecast';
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

interface CategoryPickerSheetProps {
  isOpen: boolean;
  onClose: () => void;
  categories: CategoryForecast[];
  selectedKey: string | null;
  onPick: (key: string) => void;
}

/** Bottom sheet (centered dialog from `sm` up), on the same shell as MonthPickerSheet. */
const CategoryPickerSheet: React.FC<CategoryPickerSheetProps> = ({
  isOpen,
  onClose,
  categories,
  selectedKey,
  onPick,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEscape);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleEscape);
      document.body.style.overflow = '';
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
      <style>{`
        @keyframes slideUp {
          from { opacity: 0; transform: translateY(100%); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes scaleIn {
          from { opacity: 0; transform: scale(0.95); }
          to { opacity: 1; transform: scale(1); }
        }
        @media (min-width: 640px) {
          .category-sheet { animation: scaleIn 0.2s ease-out; }
        }
        @media (max-width: 639px) {
          .category-sheet { animation: slideUp 0.3s ease-out; }
        }
      `}</style>

      <div className="absolute inset-0" onClick={onClose} />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="category-sheet-title"
        className="category-sheet relative bg-white rounded-t-2xl sm:rounded-2xl shadow-xl w-full sm:max-w-md max-h-[90vh] flex flex-col"
      >
        {/* Grab handle (mobile) */}
        <div className="sm:hidden flex justify-center pt-2">
          <div className="w-10 h-1 rounded-full bg-slate-200" />
        </div>

        <div className="px-4 pt-3 pb-3 sm:pt-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="category-sheet-title" className="text-lg font-bold text-slate-900">Choose a category</h2>
            <p className="text-sm text-slate-500">It will be shown on your Grow screen</p>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-slate-100 rounded-full transition-colors"
            aria-label="Close"
          >
            <svg className="w-5 h-5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {GROUP_LABELS.map(([group, label]) => {
            const options = categories
              .filter((c) => c.category_group === group)
              .sort((a, b) => a.category.localeCompare(b.category));
            if (options.length === 0) return null;
            return (
              <section key={group}>
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2 px-1">{label}</h3>
                <div className="space-y-2">
                  {options.map((c) => {
                    const key = keyOf(c);
                    const isSelected = key === selectedKey;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => onPick(key)}
                        aria-pressed={isSelected}
                        className={`w-full flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                          isSelected ? 'bg-blue-600 text-white shadow-sm' : 'bg-slate-50 text-slate-800 hover:bg-slate-100'
                        }`}
                      >
                        <span className="text-sm font-medium truncate">{c.category}</span>
                        <span className={`text-xs whitespace-nowrap ${isSelected ? 'text-blue-100' : 'text-slate-500'}`}>
                          {formatRounded(c.spent)} spent
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/**
 * One category the user pins to the Grow screen, shown with the same
 * spent-vs-forecast view as a Monthlies row. The choice is per user and per
 * device (localStorage); it reuses the forecast query the other screens share.
 */
const GrowCategoryCard: React.FC = () => {
  const { user } = useAuth();
  const { isCurrentMonth } = useViewMonth();
  const { data, isLoading } = useCategoryForecastQuery(true);
  const [isPickerOpen, setIsPickerOpen] = useState<boolean>(false);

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

  const handlePick = (key: string) => {
    setSavedKey(key);
    setIsPickerOpen(false);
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
        {categories.length > 0 && (
          <button
            onClick={() => setIsPickerOpen(true)}
            className="text-sm font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap"
          >
            Change
          </button>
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

      <CategoryPickerSheet
        isOpen={isPickerOpen}
        onClose={() => setIsPickerOpen(false)}
        categories={categories}
        selectedKey={selectedKey}
        onPick={handlePick}
      />
    </div>
  );
};

export default GrowCategoryCard;
