import { supabaseAdmin } from './supabaseClient.js';
import { periodToDateRange } from '../utils/period.js';

function toExpenseTransaction(row) {
  return {
    id: row.id,
    date: row.date,
    type: row.type,
    category: row.category,
    partner: row.partner || '',
    amount: row.amount,
    vatRate: row.vat_rate,
    status: row.status,
    notes: row.notes || '',
  };
}

export async function getExpenseTransactionsForPeriod(period) {
  const { start, end } = periodToDateRange(period);

  const { data, error } = await supabaseAdmin
    .from('transactions')
    .select('id, date, type, category, partner, amount, vat_rate, status, notes')
    .eq('type', 'kiadás')
    .gte('date', start.toISOString().slice(0, 10))
    .lt('date', end.toISOString().slice(0, 10))
    .order('date', { ascending: true });

  if (error) {
    throw new Error(`Failed to load transactions: ${error.message}`);
  }

  return (data || []).map(toExpenseTransaction);
}
