import { useState, useMemo, useEffect } from 'react';
import TransactionRow from './TransactionRow';
import TransactionFilters from './TransactionFilters';
import AddTransactionModal from '../AddTransaction/AddTransactionModal';
import BankImportModal from '../Import/BankImportModal';
import MissingInvoicesModal from './MissingInvoicesModal';
import {
  getInvoiceManifest,
  runInvoiceSync,
  downloadInvoiceZip,
  getGmailAuthStartUrl,
  fetchGmailAccounts,
} from '../../services/invoiceService';

function resolveYear(transactions) {
  const dates = transactions
    .map((tx) => new Date(tx.date))
    .filter((d) => !Number.isNaN(d.getTime()));

  if (!dates.length) return new Date().getFullYear();
  return dates.sort((a, b) => b - a)[0].getFullYear();
}

function getPeriod(filters, transactions) {
  const year = resolveYear(transactions);
  const monthIndex = filters.month !== '' ? Number(filters.month) : new Date().getMonth();
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
}

export default function TransactionList({
  transactions,
  incomeCategories,
  expenseCategories,
  onToggleStatus,
  onDelete,
  onDeleteBulk,
  onAdd,
  onAddBulk,
  onAddCategory,
  onAddExpenseCategory,
  onUpdateTransaction,
  knownPartners,
}) {
  const [filters, setFilters] = useState({ month: '', type: '', category: '', status: '' });
  const [selected, setSelected] = useState(new Set());
  const [showModal, setShowModal] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [editingTx, setEditingTx] = useState(null);

  const [manifest, setManifest] = useState(null);
  const [manifestLoading, setManifestLoading] = useState(false);
  const [syncLoading, setSyncLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [showMissingInvoices, setShowMissingInvoices] = useState(false);
  const [gmailAccounts, setGmailAccounts] = useState([]);
  const [invoiceError, setInvoiceError] = useState('');

  const period = useMemo(() => getPeriod(filters, transactions), [filters, transactions]);

  const filtered = useMemo(() => {
    return transactions.filter((tx) => {
      if (filters.month !== '' && new Date(tx.date).getMonth() !== Number(filters.month)) return false;
      if (filters.type && tx.type !== filters.type) return false;
      if (filters.category && tx.category !== filters.category) return false;
      if (filters.status && tx.status !== filters.status) return false;
      return true;
    });
  }, [transactions, filters]);

  const invoiceStatusMap = useMemo(() => {
    if (!manifest) return new Map();

    const map = new Map();
    for (const row of manifest.matched || []) {
      map.set(row.transactionId, 'found');
    }
    for (const row of manifest.lowConfidenceMatches || []) {
      if (!map.has(row.transactionId)) {
        map.set(row.transactionId, 'uncertain');
      }
    }
    for (const row of manifest.missingTransactions || []) {
      if (!map.has(row.transactionId)) {
        map.set(row.transactionId, 'missing');
      }
    }
    return map;
  }, [manifest]);

  async function refreshManifest(activePeriod) {
    setManifestLoading(true);
    setInvoiceError('');

    try {
      const data = await getInvoiceManifest(activePeriod);
      setManifest(data);
    } catch (error) {
      setManifest(null);
      if (!String(error.message || '').includes('Manifest not found')) {
        setInvoiceError(error.message || 'Szamla manifest lekerese sikertelen.');
      }
    } finally {
      setManifestLoading(false);
    }
  }

  async function refreshAccounts() {
    try {
      const data = await fetchGmailAccounts();
      setGmailAccounts(data.accounts || []);
    } catch {
      setGmailAccounts([]);
    }
  }

  useEffect(() => {
    refreshManifest(period);
  }, [period]);

  useEffect(() => {
    refreshAccounts();
  }, []);

  function handleSelect(id, checked) {
    setSelected((prev) => {
      const next = new Set(prev);
      checked ? next.add(id) : next.delete(id);
      return next;
    });
  }

  function handleSelectAll(checked) {
    setSelected(checked ? new Set(filtered.map((tx) => tx.id)) : new Set());
  }

  function handleBulkDelete() {
    if (!selected.size) return;
    if (window.confirm(`Biztosan torlod a(z) ${selected.size} kijelolt tetelt?`)) {
      onDeleteBulk([...selected]);
      setSelected(new Set());
    }
  }

  function handleEdit(txId) {
    const tx = transactions.find((t) => t.id === txId);
    if (tx) setEditingTx(tx);
  }

  async function handleRunSync() {
    setSyncLoading(true);
    setInvoiceError('');

    try {
      await runInvoiceSync(period);
      await refreshManifest(period);
      await refreshAccounts();
    } catch (error) {
      setInvoiceError(error.message || 'Szinkron futtatasa sikertelen.');
    } finally {
      setSyncLoading(false);
    }
  }

  async function handleExportZip() {
    setExportLoading(true);
    setInvoiceError('');

    try {
      await downloadInvoiceZip(period);
    } catch (error) {
      setInvoiceError(error.message || 'ZIP export sikertelen.');
    } finally {
      setExportLoading(false);
    }
  }

  async function openGmailConnect() {
    try {
      const url = await getGmailAuthStartUrl(window.location.origin + '/');
      window.location.href = url;
    } catch (error) {
      setInvoiceError(error.message || 'Gmail kapcsolodas sikertelen.');
    }
  }

  function resolveInvoiceStatus(tx) {
    const normalizedType = String(tx.type || '').toLowerCase();
    if (!normalizedType.includes('kiad')) return 'na';
    const txDate = new Date(tx.date);
    if (Number.isNaN(txDate.getTime())) return 'na';

    const txPeriod = `${txDate.getFullYear()}-${String(txDate.getMonth() + 1).padStart(2, '0')}`;
    if (txPeriod !== period) return 'na';

    return invoiceStatusMap.get(tx.id) || 'missing';
  }

  const allSelected = filtered.length > 0 && filtered.every((tx) => selected.has(tx.id));

  const summary = manifest?.runSummary || null;
  const missingCount = summary?.missingCount ?? 0;

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-gray-800">Tranzakciok</h2>
        <div className="flex gap-2">
          <button
            onClick={() => setShowImport(true)}
            className="text-sm px-3 py-2 rounded-lg border border-purple-300 text-purple-600 hover:bg-purple-50 transition-colors"
          >
            <span className="hidden sm:inline">Bank Import</span>
            <span className="sm:hidden">Import</span>
          </button>
          <button
            onClick={() => setShowModal(true)}
            className="btn-primary text-sm"
          >
            <span className="hidden sm:inline">+ Tranzakcio hozzaadasa</span>
            <span className="sm:hidden">+ Hozzaadas</span>
          </button>
        </div>
      </div>

      <div className="card">
        <div className="flex flex-col gap-3">
          <TransactionFilters filters={filters} setFilters={setFilters} incomeCategories={incomeCategories} />

          <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
            <button
              onClick={openGmailConnect}
              className="text-sm px-3 py-2 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50"
            >
              Gmail osszekotes
            </button>
            <button
              onClick={handleRunSync}
              disabled={syncLoading}
              className="text-sm px-3 py-2 rounded-lg border border-purple-300 text-purple-700 hover:bg-purple-50 disabled:opacity-60"
            >
              {syncLoading ? 'Szinkron folyamatban...' : `Szamlak szinkronizalasa (${period})`}
            </button>
            <button
              onClick={handleExportZip}
              disabled={exportLoading || manifestLoading}
              className="btn-primary text-sm"
            >
              {exportLoading ? 'Export...' : 'Havi szamlak export (ZIP)'}
            </button>
            <button
              onClick={() => setShowMissingInvoices(true)}
              className="text-sm px-3 py-2 rounded-lg border border-amber-300 text-amber-700 hover:bg-amber-50"
            >
              Hianyzo szamlak ({missingCount})
            </button>
            <span className="text-xs text-gray-400 ml-auto">
              Gmail fiokok: {gmailAccounts.length > 0 ? gmailAccounts.map((acc) => acc.email).join(', ') : 'nincs kapcsolt fiok'}
            </span>
          </div>

          {manifestLoading && <p className="text-xs text-gray-400">Szamla statuszok frissitese...</p>}
          {invoiceError && <p className="text-xs text-red-600">{invoiceError}</p>}
        </div>
      </div>

      {selected.size > 0 && (
        <div className="flex items-center gap-4 bg-purple-50 border border-purple-200 rounded-xl px-4 py-3">
          <span className="text-sm font-semibold text-purple-700">{selected.size} kijelolve</span>
          <button
            onClick={handleBulkDelete}
            className="text-sm bg-red-500 text-white px-3 py-1.5 rounded-lg hover:bg-red-600"
          >
            Torles
          </button>
          <button
            onClick={() => setSelected(new Set())}
            className="text-sm text-gray-500 hover:text-gray-700 bg-transparent border-none cursor-pointer"
          >
            Visszavonas
          </button>
        </div>
      )}

      <div className="card overflow-x-auto p-0">
        <table className="w-full">
          <thead className="bg-gray-50">
            <tr>
              <th className="py-3 px-3 text-left">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={(e) => handleSelectAll(e.target.checked)}
                  className="w-4 h-4 accent-purple-600 cursor-pointer"
                />
              </th>
              {['Datum', 'Tipus', 'Kategoria', 'Partner', 'Osszeg', 'AFA', 'Szamla', 'Statusz', ''].map((h) => (
                <th
                  key={h}
                  className={`py-3 px-3 text-left text-xs font-semibold text-gray-400 uppercase ${
                    h === 'Partner' ? 'hidden md:table-cell' : h === 'AFA' ? 'hidden sm:table-cell' : h === 'Szamla' ? 'hidden lg:table-cell' : ''
                  }`}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-12 text-center text-gray-400 text-sm">
                  Nincs talalat a szuresi feltetelekre.
                </td>
              </tr>
            ) : (
              filtered.map((tx) => (
                <TransactionRow
                  key={tx.id}
                  tx={tx}
                  selected={selected.has(tx.id)}
                  onSelect={handleSelect}
                  onToggleStatus={onToggleStatus}
                  onDelete={onDelete}
                  onEdit={handleEdit}
                  invoiceStatus={resolveInvoiceStatus(tx)}
                />
              ))
            )}
          </tbody>
        </table>
        {filtered.length > 0 && (
          <div className="px-4 py-2 text-xs text-gray-400 border-t border-gray-50">
            {filtered.length} tetel megjelenitve
          </div>
        )}
      </div>

      {showModal && (
        <AddTransactionModal
          onClose={() => setShowModal(false)}
          onAdd={onAdd}
          incomeCategories={incomeCategories}
          expenseCategories={expenseCategories}
          onAddCategory={onAddCategory}
          onAddExpenseCategory={onAddExpenseCategory}
          knownPartners={knownPartners}
        />
      )}

      {editingTx && (
        <AddTransactionModal
          onClose={() => setEditingTx(null)}
          onUpdate={(updates) => {
            onUpdateTransaction(editingTx.id, updates);
            setEditingTx(null);
          }}
          incomeCategories={incomeCategories}
          expenseCategories={expenseCategories}
          onAddCategory={onAddCategory}
          onAddExpenseCategory={onAddExpenseCategory}
          editMode
          initialData={editingTx}
          knownPartners={knownPartners}
        />
      )}

      {showImport && (
        <BankImportModal
          onClose={() => setShowImport(false)}
          onImport={onAddBulk}
          incomeCategories={incomeCategories}
          expenseCategories={expenseCategories}
          onAddCategory={onAddCategory}
          onAddExpenseCategory={onAddExpenseCategory}
        />
      )}

      {showMissingInvoices && (
        <MissingInvoicesModal
          period={period}
          missingTransactions={manifest?.missingTransactions || []}
          onClose={() => setShowMissingInvoices(false)}
        />
      )}
    </div>
  );
}

