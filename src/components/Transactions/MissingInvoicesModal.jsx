import { formatHUF, formatDate } from '../../utils/formatters';

export default function MissingInvoicesModal({ period, missingTransactions = [], onClose }) {
  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-box" style={{ maxWidth: '900px' }}>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-bold text-gray-800">Hianyzo szamlak</h2>
            <p className="text-sm text-gray-500 mt-1">Idoszak: {period}</p>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 text-xl font-bold bg-transparent border-none p-0 cursor-pointer"
          >
            x
          </button>
        </div>

        <div className="overflow-x-auto border border-gray-100 rounded-xl">
          <table className="w-full min-w-[680px]">
            <thead className="bg-gray-50">
              <tr>
                <th className="py-2 px-3 text-left text-xs font-semibold text-gray-500 uppercase">Datum</th>
                <th className="py-2 px-3 text-left text-xs font-semibold text-gray-500 uppercase">Partner</th>
                <th className="py-2 px-3 text-left text-xs font-semibold text-gray-500 uppercase">Kategoria</th>
                <th className="py-2 px-3 text-right text-xs font-semibold text-gray-500 uppercase">Osszeg</th>
                <th className="py-2 px-3 text-left text-xs font-semibold text-gray-500 uppercase">Ok</th>
              </tr>
            </thead>
            <tbody>
              {missingTransactions.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-sm text-gray-400">
                    Nincs hianyzo kiadasi szamla ebben az idoszakban.
                  </td>
                </tr>
              ) : (
                missingTransactions.map((item) => (
                  <tr key={item.transactionId} className="border-t border-gray-100">
                    <td className="py-2 px-3 text-sm text-gray-600">{formatDate(item.date)}</td>
                    <td className="py-2 px-3 text-sm text-gray-700">{item.partner || '-'}</td>
                    <td className="py-2 px-3 text-sm text-gray-700">{item.category || '-'}</td>
                    <td className="py-2 px-3 text-sm text-right font-semibold text-red-600">{formatHUF(item.amount)}</td>
                    <td className="py-2 px-3 text-sm text-gray-500">{item.reason || 'Nincs talalat.'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex justify-end mt-4">
          <button onClick={onClose} className="btn-primary">Rendben</button>
        </div>
      </div>
    </div>
  );
}
