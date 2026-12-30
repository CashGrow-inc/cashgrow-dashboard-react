import React, { createContext, useState, useContext } from 'react';
import axios from 'axios';
import { API_BASE_URL } from './config/api';

interface BudgetSummary {
    budget: number;  // Total income - total expenses
    total_income: number;
    total_expenses: number;
    transaction_count: number;
    period_start?: string;
    period_end?: string;
}

interface CategoryExpense {
    category: string;
    category_group: string;
    spent: number;
    transaction_count: number;
}

interface MonthliesData {
    categories: CategoryExpense[];
    total_spent: number;
    period_start: string;
    period_end: string;
}

interface TransactionDetail {
    description: string;
    amount: number;
    date: string;
    status?: 'pending' | 'posted';
}

interface CategoryTransactionsData {
    category: string;
    transactions: TransactionDetail[];
    total_count: number;
}

interface CategoryComparison {
    category: string;
    category_group: string;
    prior_month_spent?: number;
    current_month_spent?: number;
    prior_month_earned?: number;
    current_month_earned?: number;
    transaction_count: number;
    change_amount: number;
    change_percent: number;
}

interface PeriodInfo {
    start: string;
    end: string;
    label: string;
}

interface IncomeComparisonData {
    categories: CategoryComparison[];
    prior_month_total: number;
    current_month_total: number;
    prior_month_period: PeriodInfo;
    current_month_period: PeriodInfo;
}

interface UnplannedTransaction {
    id: string;
    description: string;
    amount: number;
    date: string;
    category: string;
}

interface UnplannedWeek {
    week_start: string;
    week_end: string;
    week_label: string;
    week_range: string;
    transactions: UnplannedTransaction[];
    total: number;
}

interface UnplannedData {
    weeks: UnplannedWeek[];
    total_unplanned: number;
    period: PeriodInfo;
}

interface GrowWeek {
    week_num: number;
    week_start: string;
    week_end: string;
    week_label: string;
    week_range: string;
    unplanned_spent: number;
    grow: number;
}

interface BudgetBreakdown {
    avg_income: number;
    avg_fixed: number;
    avg_monthlies: number;
    monthly_goal: number;
    available_budget: number;
    weekly_budget: number;
    num_weeks: number;
    expected_monthlies: number;
    unplanned_spent: number;
    current_state_of_funds: number;
    non_recurring_income: number;  // actual non-recurring income this month
    total_forecast: number;  // sum of every category's forecast month-end spend
    projected_month_end: number;  // avg_income + non_recurring_income - total_forecast - monthly_goal
}

interface GrowData {
    weeks: GrowWeek[];
    budget_breakdown: BudgetBreakdown;
    period: PeriodInfo;
}

interface MonthlyTotal {
    month: string;
    total: number;
}

interface ThreeMonthAverageData {
    category_group: string;
    months: MonthlyTotal[];
    average: number;
}

interface SpecificCategoryAverageData {
    category_name: string;
    category_group: string;
    average: number;
    months: MonthlyTotal[];
    transaction_count: number;
}

interface CategoryAveragesData {
    category_group: string;
    categories: SpecificCategoryAverageData[];
}

interface OffBudgetCategory {
    category: string;
    category_group: string;
    transaction_type: 'INCOME' | 'EXPENSE';
    total: number;
    transaction_count: number;
}

interface OffBudgetSummaryData {
    income_categories: OffBudgetCategory[];
    expense_categories: OffBudgetCategory[];
    total_in: number;
    total_out: number;
    net: number;
    period_start: string;
    period_end: string;
}

interface AvailableCategory {
    id: number;
    plaid_detailed: string;
    cashgrow_category: string;
    cashgrow_group: string;
}

interface AvailableCategoriesData {
    transaction_id: string;
    transaction_type: 'INCOME' | 'EXPENSE';
    current_category_id: number | null;
    categories: AvailableCategory[];
}

export type CategoryScope = 'this' | 'merchant_amount' | 'merchant';

interface TransactionDetailsData {
    id: string;
    description: string;
    amount: number;
    type: 'INCOME' | 'EXPENSE';
    effective_cashgrow_category: string | null;
    assigned_source: 'PLAID' | 'RULE' | 'MANUAL' | 'DEFAULT';
    assigned_rule_id: number | null;
    merchant_name: string | null;
    // What a rule can match: a merchant, or (for a merchant-less outgoing
    // transfer) the source account + amount. null = only this transaction.
    rule_kind: 'merchant' | 'transfer' | null;
    // The merchant or account name to show in the options
    rule_label: string | null;
}

interface CategoryUpdateResult {
    rule_id: number | null;
    past_updated: number;
}

interface RulePreviewData {
    matching_count: number;
}

export interface AvailableMonth {
    month: string;  // YYYY-MM
    label: string;  // e.g. "October 2026"
    is_current: boolean;
}

export interface AvailableMonthsResponse {
    months: AvailableMonth[];  // newest first
}

export type ForecastGroup = 'unplanned' | 'monthlies' | 'fixed_costs';

export interface CategoryForecast {
    category: string;
    category_group: ForecastGroup;
    spent: number;
    history_average: number;
    forecast: number;  // expected total by month end; equals `spent` for a past month
    remaining: number;
    difference_from_average: number;  // history_average - forecast; positive = spending less than usual
}

interface CategoryForecastData {
    categories: CategoryForecast[];
    total_spent: number;
    total_forecast: number;
    total_history_average: number;
    days_elapsed: number;
    days_in_month: number;
    period_start: string;
    period_end: string;
}

interface MonthlyGoalData {
    monthly_goal: number;
}

export interface Payslip {
    id: string;
    original_filename: string;
    content_type: string;
    size_bytes: number;
    uploaded_at: string;
}

export interface PayslipsData {
    payslips: Payslip[];
}

interface AuthContextType {
    isLoggedIn: boolean;
    isAuthLoading: boolean;
    token: string | null;
    user: any;
    login: (email: string, password: string) => Promise<void>;
    logout: () => void;
    fetchUserProfile: () => Promise<void>;
    completeLogin: (newToken: string) => Promise<void>;
    fetchBudgetSummary: (periodDays?: number, accountIds?: string[]) => Promise<BudgetSummary>;
    fetchMonthlies: (periodDays?: number, accountIds?: string[], month?: string) => Promise<MonthliesData>;
    fetchFixed: (periodDays?: number, accountIds?: string[], month?: string) => Promise<MonthliesData>;
    fetchFixedTransactions: (category: string, periodDays?: number, accountIds?: string[], month?: string) => Promise<CategoryTransactionsData>;
    fetchMonthliesTransactions: (category: string, periodDays?: number, accountIds?: string[], month?: string) => Promise<CategoryTransactionsData>;
    fetchIncome: (accountIds?: string[], month?: string) => Promise<IncomeComparisonData>;
    fetchIncomeTransactions: (category: string, accountIds?: string[], month?: string) => Promise<CategoryTransactionsData>;
    fetchOffBudget: (accountIds?: string[], month?: string) => Promise<OffBudgetSummaryData>;
    fetchOffBudgetTransactions: (category: string, transactionType: 'INCOME' | 'EXPENSE', accountIds?: string[], month?: string) => Promise<CategoryTransactionsData>;
    fetchUnplanned: (accountIds?: string[], month?: string) => Promise<UnplannedData>;
    fetchGrow: (accountIds?: string[], month?: string) => Promise<GrowData>;
    fetchMonthlyGoal: () => Promise<MonthlyGoalData>;
    fetchAvailableMonths: () => Promise<AvailableMonthsResponse>;
    updateMonthlyGoal: (monthlyGoal: number) => Promise<MonthlyGoalData>;
    fetchThreeMonthAverage: (categoryGroup: string, accountIds?: string[], month?: string) => Promise<ThreeMonthAverageData>;
    fetchCategoryAverage: (categoryName: string, accountIds?: string[], month?: string) => Promise<SpecificCategoryAverageData>;
    fetchCategoryAverages: (categoryGroup: string, accountIds?: string[], month?: string) => Promise<CategoryAveragesData>;
    fetchCategoryForecast: (categoryGroup?: ForecastGroup, accountIds?: string[], month?: string) => Promise<CategoryForecastData>;
    fetchAvailableCategories: (transactionId: string) => Promise<AvailableCategoriesData>;
    fetchTransactionDetails: (transactionId: string) => Promise<TransactionDetailsData>;
    fetchRulePreview: (transactionId: string, scope: CategoryScope) => Promise<RulePreviewData>;
    updateTransactionCategory: (transactionId: string, categoryId: number, scope?: CategoryScope, applyToPast?: boolean) => Promise<CategoryUpdateResult>;
    deleteCategoryRule: (ruleId: number) => Promise<void>;
    updateTransactionRecurring: (transactionId: string, isRecurring: boolean) => Promise<void>;
    resetTransactionCategory: (transactionId: string) => Promise<void>;
    fetchPayslips: () => Promise<PayslipsData>;
    uploadPayslip: (file: File, onProgress?: (percent: number) => void) => Promise<Payslip>;
    fetchPayslipFile: (payslipId: string) => Promise<Blob>;
    deletePayslip: (payslipId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [token, setToken] = useState<string | null>(localStorage.getItem('authToken'));
    // Initialize isLoggedIn based on whether token exists to prevent race condition
    const [isLoggedIn, setIsLoggedIn] = useState(!!localStorage.getItem('authToken'));
    // Initialize user from localStorage if available
    const [user, setUser] = useState<any>(() => {
        const savedUser = localStorage.getItem('user');
        return savedUser ? JSON.parse(savedUser) : null;
    });
    // Loading state for initial auth check
    const [isAuthLoading, setIsAuthLoading] = useState(!!localStorage.getItem('authToken'));

    const login = async (email: string, password: string) => {
        try {
            const response = await axios.post(`${API_BASE_URL}/api/auth/login`, {
                email,
                password,
            });

            const { token: newToken } = response.data;
            localStorage.setItem('authToken', newToken);
            setToken(newToken);
            setIsLoggedIn(true);
            await fetchUserProfile();
        } catch (error) {
            throw new Error('Login failed');
        }
    };

    const fetchUserProfileWithToken = async (t: string) => {
        try {
            const response = await axios.get(`${API_BASE_URL}/api/auth/me`, {
                headers: {
                    Authorization: `Bearer ${t}`,
                },
            });
            console.log('User profile response:', response.data);
            setUser(response.data);
            localStorage.setItem('user', JSON.stringify(response.data));
        } catch (error: any) {
            console.error('Failed to fetch user profile:', error);
            if (error?.response?.status === 401) {
                console.log('Token expired or invalid, logging out');
                logout();
            }
        } finally {
            setIsAuthLoading(false);
        }
    };

    const fetchUserProfile = async () => {
        if (!token) {
            setIsAuthLoading(false);
            return;
        }
        await fetchUserProfileWithToken(token);
    };

    const completeLogin = async (newToken: string) => {
        localStorage.setItem('authToken', newToken);
        setToken(newToken);
        setIsLoggedIn(true);
        await fetchUserProfileWithToken(newToken);
    };

    const fetchBudgetSummary = async (periodDays: number = 7, accountIds?: string[]): Promise<BudgetSummary> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const params: Record<string, any> = {
                period_days: periodDays
            };
            if (accountIds && accountIds.length > 0) {
                params.account_ids = accountIds.join(',');
            }
            const response = await axios.get(`${API_BASE_URL}/api/budget/summary`, {
                params: Object.keys(params).length > 0 ? params : undefined,
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            return response.data;
        } catch (error) {
            console.error('Failed to fetch budget summary:', error);
            throw error;
        }
    };

    const fetchMonthlies = async (periodDays?: number, accountIds?: string[], month?: string): Promise<MonthliesData> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const params: Record<string, any> = {};
            if (periodDays) {
                params.period_days = periodDays;
            }
            if (accountIds && accountIds.length > 0) {
                params.account_ids = accountIds.join(',');
            }
            if (month) {
                params.month = month;
            }
            const response = await axios.get(`${API_BASE_URL}/api/monthlies`, {
                params: Object.keys(params).length > 0 ? params : undefined,
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            return response.data;
        } catch (error) {
            console.error('Failed to fetch monthlies:', error);
            throw error;
        }
    };

    const fetchFixed = async (periodDays?: number, accountIds?: string[], month?: string): Promise<MonthliesData> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const params: Record<string, any> = {};
            if (periodDays) {
                params.period_days = periodDays;
            }
            if (accountIds && accountIds.length > 0) {
                params.account_ids = accountIds.join(',');
            }
            if (month) {
                params.month = month;
            }
            const response = await axios.get(`${API_BASE_URL}/api/fixed`, {
                params: Object.keys(params).length > 0 ? params : undefined,
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            return response.data;
        } catch (error) {
            console.error('Failed to fetch fixed costs:', error);
            throw error;
        }
    };

    const fetchFixedTransactions = async (category: string, periodDays?: number, accountIds?: string[], month?: string): Promise<CategoryTransactionsData> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const params: Record<string, any> = { category };
            if (periodDays) {
                params.period_days = periodDays;
            }
            if (accountIds && accountIds.length > 0) {
                params.account_ids = accountIds.join(',');
            }
            if (month) {
                params.month = month;
            }
            const response = await axios.get(`${API_BASE_URL}/api/fixed/transactions`, {
                params,
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            return response.data;
        } catch (error) {
            console.error(`Failed to fetch transactions for ${category}:`, error);
            throw error;
        }
    };

    const fetchMonthliesTransactions = async (category: string, periodDays?: number, accountIds?: string[], month?: string): Promise<CategoryTransactionsData> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const params: Record<string, any> = { category };
            if (periodDays) {
                params.period_days = periodDays;
            }
            if (accountIds && accountIds.length > 0) {
                params.account_ids = accountIds.join(',');
            }
            if (month) {
                params.month = month;
            }
            const response = await axios.get(`${API_BASE_URL}/api/monthlies/transactions`, {
                params,
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            return response.data;
        } catch (error) {
            console.error(`Failed to fetch monthlies transactions for ${category}:`, error);
            throw error;
        }
    };

    const fetchIncome = async (accountIds?: string[], month?: string): Promise<IncomeComparisonData> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const params: Record<string, any> = {};
            if (accountIds && accountIds.length > 0) {
                params.account_ids = accountIds.join(',');
            }
            if (month) {
                params.month = month;
            }
            const response = await axios.get(`${API_BASE_URL}/income`, {
                params: Object.keys(params).length > 0 ? params : undefined,
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            return response.data;
        } catch (error) {
            console.error('Failed to fetch income:', error);
            throw error;
        }
    };

    const fetchIncomeTransactions = async (category: string, accountIds?: string[], month?: string): Promise<CategoryTransactionsData> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const params: Record<string, any> = { category };
            if (accountIds && accountIds.length > 0) {
                params.account_ids = accountIds.join(',');
            }
            if (month) {
                params.month = month;
            }
            const response = await axios.get(`${API_BASE_URL}/income/transactions`, {
                params,
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            return response.data;
        } catch (error) {
            console.error(`Failed to fetch income transactions for ${category}:`, error);
            throw error;
        }
    };

    const fetchOffBudget = async (accountIds?: string[], month?: string): Promise<OffBudgetSummaryData> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const params: Record<string, any> = {};
            if (accountIds && accountIds.length > 0) {
                params.account_ids = accountIds.join(',');
            }
            if (month) {
                params.month = month;
            }
            const response = await axios.get(`${API_BASE_URL}/off-budget`, {
                params: Object.keys(params).length > 0 ? params : undefined,
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            return response.data;
        } catch (error) {
            console.error('Failed to fetch off-budget data:', error);
            throw error;
        }
    };

    const fetchOffBudgetTransactions = async (category: string, transactionType: 'INCOME' | 'EXPENSE', accountIds?: string[], month?: string): Promise<CategoryTransactionsData> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const params: Record<string, any> = { category, transaction_type: transactionType };
            if (accountIds && accountIds.length > 0) {
                params.account_ids = accountIds.join(',');
            }
            if (month) {
                params.month = month;
            }
            const response = await axios.get(`${API_BASE_URL}/off-budget/transactions`, {
                params,
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            return response.data;
        } catch (error) {
            console.error(`Failed to fetch off-budget transactions for ${category}:`, error);
            throw error;
        }
    };

    const fetchUnplanned = async (accountIds?: string[], month?: string): Promise<UnplannedData> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const params: Record<string, any> = {};
            if (accountIds && accountIds.length > 0) {
                params.account_ids = accountIds.join(',');
            }
            if (month) {
                params.month = month;
            }
            const response = await axios.get(`${API_BASE_URL}/unplanned`, {
                params: Object.keys(params).length > 0 ? params : undefined,
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            return response.data;
        } catch (error) {
            console.error('Failed to fetch unplanned expenses:', error);
            throw error;
        }
    };

    const fetchGrow = async (accountIds?: string[], month?: string): Promise<GrowData> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const params: Record<string, any> = {};
            if (accountIds && accountIds.length > 0) {
                params.account_ids = accountIds.join(',');
            }
            if (month) {
                params.month = month;
            }
            const response = await axios.get(`${API_BASE_URL}/api/budget/grow`, {
                params: Object.keys(params).length > 0 ? params : undefined,
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            return response.data;
        } catch (error) {
            console.error('Failed to fetch grow data:', error);
            throw error;
        }
    };

    const fetchMonthlyGoal = async (): Promise<MonthlyGoalData> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const response = await axios.get(`${API_BASE_URL}/api/budget/goal`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            return response.data;
        } catch (error) {
            console.error('Failed to fetch monthly goal:', error);
            throw error;
        }
    };

    // Months with complete bank coverage, newest first. Any other `month` value
    // is rejected by the backend with a 400.
    const fetchAvailableMonths = async (): Promise<AvailableMonthsResponse> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const response = await axios.get(`${API_BASE_URL}/api/budget/months`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            return response.data;
        } catch (error) {
            console.error('Failed to fetch available months:', error);
            throw error;
        }
    };

    const updateMonthlyGoal = async (monthlyGoal: number): Promise<MonthlyGoalData> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const response = await axios.put(`${API_BASE_URL}/api/budget/goal`,
                { monthly_goal: monthlyGoal },
                {
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                }
            );
            return response.data;
        } catch (error) {
            console.error('Failed to update monthly goal:', error);
            throw error;
        }
    };

    const fetchThreeMonthAverage = async (categoryGroup: string, accountIds?: string[], month?: string): Promise<ThreeMonthAverageData> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const params: Record<string, any> = {};
            if (accountIds && accountIds.length > 0) {
                params.account_ids = accountIds.join(',');
            }
            if (month) {
                params.month = month;
            }
            const response = await axios.get(`${API_BASE_URL}/api/average/${encodeURIComponent(categoryGroup)}`, {
                params: Object.keys(params).length > 0 ? params : undefined,
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            return response.data;
        } catch (error) {
            console.error(`Failed to fetch 3-month average for ${categoryGroup}:`, error);
            throw error;
        }
    };

    const fetchCategoryAverage = async (categoryName: string, accountIds?: string[], month?: string): Promise<SpecificCategoryAverageData> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const params: Record<string, any> = { category: categoryName };
            if (accountIds && accountIds.length > 0) {
                params.account_ids = accountIds.join(',');
            }
            if (month) {
                params.month = month;
            }
            const response = await axios.get(`${API_BASE_URL}/api/average/category`, {
                params,
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            return response.data;
        } catch (error) {
            console.error(`Failed to fetch 3-month average for category ${categoryName}:`, error);
            throw error;
        }
    };

    // Batch version: one request for every category in a group, replacing the
    // previous per-category fan-out (which fired N parallel calls and serialized
    // into a latency staircase on cold loads).
    const fetchCategoryAverages = async (categoryGroup: string, accountIds?: string[], month?: string): Promise<CategoryAveragesData> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const params: Record<string, any> = { category_group: categoryGroup };
            if (accountIds && accountIds.length > 0) {
                params.account_ids = accountIds.join(',');
            }
            if (month) {
                params.month = month;
            }
            const response = await axios.get(`${API_BASE_URL}/api/average/categories`, {
                params,
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            return response.data;
        } catch (error) {
            console.error(`Failed to fetch category averages for group ${categoryGroup}:`, error);
            throw error;
        }
    };

    // Month-end spend forecast per category. Omitting categoryGroup returns all
    // three groups in one response, which is how the screens use it.
    const fetchCategoryForecast = async (categoryGroup?: ForecastGroup, accountIds?: string[], month?: string): Promise<CategoryForecastData> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const params: Record<string, any> = {};
            if (categoryGroup) {
                params.category_group = categoryGroup;
            }
            if (accountIds && accountIds.length > 0) {
                params.account_ids = accountIds.join(',');
            }
            if (month) {
                params.month = month;
            }
            const response = await axios.get(`${API_BASE_URL}/api/forecast/categories`, {
                params,
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            return response.data;
        } catch (error) {
            console.error('Failed to fetch category forecast:', error);
            throw error;
        }
    };

    const fetchAvailableCategories = async (transactionId: string): Promise<AvailableCategoriesData> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const response = await axios.get(`${API_BASE_URL}/transactions/${transactionId}/available-categories`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            return response.data;
        } catch (error) {
            console.error(`Failed to fetch available categories for transaction ${transactionId}:`, error);
            throw error;
        }
    };

    const fetchTransactionDetails = async (transactionId: string): Promise<TransactionDetailsData> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const response = await axios.get(`${API_BASE_URL}/transactions/${transactionId}`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            return response.data;
        } catch (error) {
            console.error(`Failed to fetch details for transaction ${transactionId}:`, error);
            throw error;
        }
    };

    const fetchRulePreview = async (transactionId: string, scope: CategoryScope): Promise<RulePreviewData> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const response = await axios.get(`${API_BASE_URL}/transactions/${transactionId}/rule-preview`, {
                params: { scope },
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            return response.data;
        } catch (error) {
            console.error(`Failed to preview rule for transaction ${transactionId}:`, error);
            throw error;
        }
    };

    const updateTransactionCategory = async (
        transactionId: string,
        categoryId: number,
        scope: CategoryScope = 'this',
        applyToPast: boolean = false,
    ): Promise<CategoryUpdateResult> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            const response = await axios.patch(`${API_BASE_URL}/transactions/${transactionId}/category`,
                { category_id: categoryId, scope, apply_to_past: applyToPast },
                {
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                }
            );
            return response.data;
        } catch (error) {
            console.error(`Failed to update category for transaction ${transactionId}:`, error);
            throw error;
        }
    };

    const deleteCategoryRule = async (ruleId: number): Promise<void> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            await axios.delete(`${API_BASE_URL}/category-rules/${ruleId}`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
        } catch (error) {
            console.error(`Failed to delete category rule ${ruleId}:`, error);
            throw error;
        }
    };

    const updateTransactionRecurring = async (transactionId: string, isRecurring: boolean): Promise<void> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            await axios.patch(`${API_BASE_URL}/transactions/${transactionId}/recurring`,
                { is_recurring: isRecurring },
                {
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                }
            );
        } catch (error) {
            console.error(`Failed to update recurring status for transaction ${transactionId}:`, error);
            throw error;
        }
    };

    const resetTransactionCategory = async (transactionId: string): Promise<void> => {
        if (!token) {
            throw new Error('No authentication token available');
        }

        try {
            await axios.delete(`${API_BASE_URL}/transactions/${transactionId}/category`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
        } catch (error) {
            console.error(`Failed to reset category for transaction ${transactionId}:`, error);
            throw error;
        }
    };

    const logout = () => {
        setIsLoggedIn(false);
        setToken(null);
        setUser(null);
        setIsAuthLoading(false);
        localStorage.removeItem('authToken');
        localStorage.removeItem('user');
    };

    React.useEffect(() => {
        if (token) {
            setIsLoggedIn(true);
            fetchUserProfile();
        }
    }, [token]);

    const fetchPayslips = async (): Promise<PayslipsData> => {
        if (!token) {
            throw new Error('No authentication token available');
        }
        const response = await axios.get(`${API_BASE_URL}/payslips`, {
            headers: { Authorization: `Bearer ${token}` },
        });
        return response.data;
    };

    const uploadPayslip = async (file: File, onProgress?: (percent: number) => void): Promise<Payslip> => {
        if (!token) {
            throw new Error('No authentication token available');
        }
        const form = new FormData();
        form.append('file', file);
        // axios sets the multipart boundary itself when given FormData.
        const response = await axios.post(`${API_BASE_URL}/payslips`, form, {
            headers: { Authorization: `Bearer ${token}` },
            onUploadProgress: (e) => onProgress?.(Math.round((e.progress ?? 0) * 100)),
        });
        return response.data;
    };

    // The file needs the auth header, so it can't be a plain link: fetch it
    // as a Blob and let the caller open an object URL.
    const fetchPayslipFile = async (payslipId: string): Promise<Blob> => {
        if (!token) {
            throw new Error('No authentication token available');
        }
        const response = await axios.get(`${API_BASE_URL}/payslips/${payslipId}/file`, {
            headers: { Authorization: `Bearer ${token}` },
            responseType: 'blob',
        });
        return response.data;
    };

    const deletePayslip = async (payslipId: string): Promise<void> => {
        if (!token) {
            throw new Error('No authentication token available');
        }
        await axios.delete(`${API_BASE_URL}/payslips/${payslipId}`, {
            headers: { Authorization: `Bearer ${token}` },
        });
    };

    return (
        <AuthContext.Provider value={{ isLoggedIn, isAuthLoading, token, user, login, logout, fetchUserProfile, completeLogin, fetchBudgetSummary, fetchMonthlies, fetchFixed, fetchFixedTransactions, fetchMonthliesTransactions, fetchIncome, fetchIncomeTransactions, fetchOffBudget, fetchOffBudgetTransactions, fetchUnplanned, fetchGrow, fetchMonthlyGoal, fetchAvailableMonths, updateMonthlyGoal, fetchThreeMonthAverage, fetchCategoryAverage, fetchCategoryAverages, fetchCategoryForecast, fetchAvailableCategories, fetchTransactionDetails, fetchRulePreview, updateTransactionCategory, deleteCategoryRule, updateTransactionRecurring, resetTransactionCategory, fetchPayslips, uploadPayslip, fetchPayslipFile, deletePayslip }}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};