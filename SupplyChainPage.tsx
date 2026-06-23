import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { InventoryItem, PurchaseOrder, Vendor } from '../types';

type Tab = 'inventory' | 'purchase-orders' | 'vendors';

export default function SupplyChainPage() {
  const [tab, setTab] = useState<Tab>('inventory');

  return (
    <div>
      <h1 className="text-2xl font-bold text-amdox-navy">Supply Chain</h1>
      <p className="text-slate-500 text-sm mt-1">Inventory, vendors, and automated reordering.</p>

      <div className="flex gap-2 mt-6 border-b border-slate-200">
        {(['inventory', 'purchase-orders', 'vendors'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              tab === t ? 'border-amdox-blue text-amdox-blue' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {t === 'inventory' ? 'Inventory' : t === 'purchase-orders' ? 'Purchase Orders' : 'Vendors'}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {tab === 'inventory' && <InventoryPanel />}
        {tab === 'purchase-orders' && <PurchaseOrdersPanel />}
        {tab === 'vendors' && <VendorsPanel />}
      </div>
    </div>
  );
}

function InventoryPanel() {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [autoMessage, setAutoMessage] = useState<string | null>(null);

  function load() {
    api.get<InventoryItem[]>('/supply-chain/inventory').then((r) => setItems(r.data));
  }
  useEffect(load, []);

  async function sellUnits(itemId: string, units: number) {
    setAutoMessage(null);
    const { data } = await api.post('/supply-chain/inventory/movement', { itemId, unitsChange: -units });
    if (data.purchaseOrderAutoCreated) {
      setAutoMessage(
        `Stock fell to or below reorder point — auto-generated PO ${data.purchaseOrderAutoCreated.poNumber} for ${data.purchaseOrderAutoCreated.lines[0].quantity} units, vendor notified.`
      );
    }
    load();
  }

  return (
    <div>
      <p className="text-sm text-slate-500 mb-4">
        Click <strong>Record sale (-5)</strong> on an item to simulate consumption. If stock drops to or below
        the reorder point, a purchase order is generated automatically and the vendor is notified.
      </p>
      {autoMessage && (
        <div className="bg-blue-50 border border-blue-200 text-blue-800 text-sm rounded-md px-4 py-3 mb-4">
          {autoMessage}
        </div>
      )}
      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
            <tr>
              <th className="text-left px-4 py-3">SKU</th>
              <th className="text-left px-4 py-3">Name</th>
              <th className="text-right px-4 py-3">Stock</th>
              <th className="text-right px-4 py-3">Reorder Point</th>
              <th className="text-right px-4 py-3">Unit Cost</th>
              <th className="text-left px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="border-t border-slate-100">
                <td className="px-4 py-3 font-mono text-xs">{item.sku}</td>
                <td className="px-4 py-3 font-medium">{item.name}</td>
                <td className="px-4 py-3 text-right">
                  <span className={item.quantity <= item.reorderPoint ? 'text-amdox-red font-semibold' : ''}>
                    {item.quantity}
                  </span>
                </td>
                <td className="px-4 py-3 text-right text-slate-500">{item.reorderPoint}</td>
                <td className="px-4 py-3 text-right">${Number(item.unitCost).toFixed(2)}</td>
                <td className="px-4 py-3">
                  <button className="text-xs text-amdox-blue font-medium" onClick={() => sellUnits(item.id, 5)}>
                    Record sale (-5)
                  </button>
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  No inventory items yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PurchaseOrdersPanel() {
  const [pos, setPos] = useState<PurchaseOrder[]>([]);

  function load() {
    api.get<PurchaseOrder[]>('/supply-chain/purchase-orders').then((r) => setPos(r.data));
  }
  useEffect(load, []);

  async function receive(id: string) {
    await api.post(`/supply-chain/purchase-orders/${id}/receive`);
    load();
  }

  return (
    <div className="card overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
          <tr>
            <th className="text-left px-4 py-3">PO #</th>
            <th className="text-left px-4 py-3">Vendor</th>
            <th className="text-left px-4 py-3">Lines</th>
            <th className="text-left px-4 py-3">Source</th>
            <th className="text-left px-4 py-3">Status</th>
            <th className="text-left px-4 py-3">Actions</th>
          </tr>
        </thead>
        <tbody>
          {pos.map((po) => (
            <tr key={po.id} className="border-t border-slate-100">
              <td className="px-4 py-3 font-mono text-xs">{po.poNumber}</td>
              <td className="px-4 py-3">{po.vendor?.name}</td>
              <td className="px-4 py-3 text-slate-500">
                {po.lines.map((l) => `${l.item?.name ?? l.item} ×${l.quantity}`).join(', ')}
              </td>
              <td className="px-4 py-3">
                {po.autoGenerated ? (
                  <span className="badge bg-blue-100 text-blue-700">Auto-reorder</span>
                ) : (
                  <span className="badge bg-slate-100 text-slate-600">Manual</span>
                )}
              </td>
              <td className="px-4 py-3">
                <span className="badge bg-amber-100 text-amber-700">{po.status}</span>
              </td>
              <td className="px-4 py-3">
                {po.status !== 'RECEIVED' && (
                  <button className="text-xs text-amdox-blue font-medium" onClick={() => receive(po.id)}>
                    Mark received
                  </button>
                )}
              </td>
            </tr>
          ))}
          {pos.length === 0 && (
            <tr>
              <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                No purchase orders yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function VendorsPanel() {
  const [vendors, setVendors] = useState<Vendor[]>([]);

  useEffect(() => {
    api.get<Vendor[]>('/supply-chain/vendors').then((r) => setVendors(r.data));
  }, []);

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {vendors.map((v) => (
        <div key={v.id} className="card p-5">
          <h3 className="font-semibold text-amdox-navy">{v.name}</h3>
          <p className="text-sm text-slate-500 mt-1">{v.email}</p>
          {v.rating !== undefined && <p className="text-xs text-slate-400 mt-2">Rating: {v.rating} / 5</p>}
        </div>
      ))}
      {vendors.length === 0 && <p className="text-slate-400 text-sm col-span-3">No vendors yet.</p>}
    </div>
  );
}
