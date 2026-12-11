import { useState } from 'react'
import { ArrowDownToLine, ArrowUpFromLine, Package, Pencil, Plus } from 'lucide-react'
import { PageHead } from '../../components/Layout'
import { Actions, Button, Card, DataTable, Drawer, Field, FormError, IconButton, Modal, SearchBox, Segmented, Select, Toolbar, Stat } from '../../components/ui'
import { useStore } from '../../store/store'
import { lowStock } from '../../lib/domain'
import { fmtDateTime, matches, money } from '../../lib/utils'
import type { MovementType, Product, ProductCategory } from '../../types'

const CATEGORIES: ProductCategory[] = ['Medicine', 'Consumable', 'Surgical', 'Other']

function ProductForm({ product, onClose }: { product?: Product; onClose: () => void }) {
  const { act, toast } = useStore()
  const [f, setF] = useState({
    name: product?.name ?? '', category: product?.category ?? ('Medicine' as ProductCategory), unit: product?.unit ?? 'Piece',
    price: product?.price ?? 0, cost: product?.cost ?? 0, stockQty: product?.stockQty ?? 0, reorderLevel: product?.reorderLevel ?? 0,
    active: product?.active ?? true,
  })
  const [error, setError] = useState('')
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }))

  const submit = async () => {
    if (!f.name.trim()) return setError('Enter the product name.')
    if (f.price < 0 || f.cost < 0 || f.stockQty < 0 || f.reorderLevel < 0) return setError('Values cannot be negative.')
    if (!(await act((api) => api.saveProduct({ ...f, name: f.name.trim() }, product?.id)))) return
    toast(product ? 'Product updated' : 'Product added')
    onClose()
  }

  return (
    <Drawer
      title={product ? `Edit ${product.name}` : 'Add product'}
      onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={submit}>{product ? 'Save changes' : 'Add product'}</Button></>}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Product name" required className="col-span-2"><input className="input" autoFocus value={f.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Category"><select className="input" value={f.category} onChange={(e) => set({ category: e.target.value as ProductCategory })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Unit"><input className="input" value={f.unit} onChange={(e) => set({ unit: e.target.value })} placeholder="Strip / Vial / Piece" /></Field>
        <Field label="Selling price (₹)"><input type="number" min={0} className="input" value={f.price} onChange={(e) => set({ price: Math.max(0, Number(e.target.value)) })} /></Field>
        <Field label="Cost price (₹)"><input type="number" min={0} className="input" value={f.cost} onChange={(e) => set({ cost: Math.max(0, Number(e.target.value)) })} /></Field>
        <Field label="Stock quantity" hint={product ? 'Use Stock In/Out to adjust after adding' : 'Opening stock'}><input type="number" min={0} className="input" value={f.stockQty} onChange={(e) => set({ stockQty: Math.max(0, Number(e.target.value)) })} /></Field>
        <Field label="Reorder level" hint="Low-stock alert below this"><input type="number" min={0} className="input" value={f.reorderLevel} onChange={(e) => set({ reorderLevel: Math.max(0, Number(e.target.value)) })} /></Field>
        <label className="col-span-2 flex items-center gap-2"><input type="checkbox" className="accent-primary" checked={f.active} onChange={(e) => set({ active: e.target.checked })} /> Active</label>
        <div className="col-span-2"><FormError>{error}</FormError></div>
      </div>
    </Drawer>
  )
}

function StockModal({ product, onClose }: { product: Product; onClose: () => void }) {
  const { act, toast } = useStore()
  const [type, setType] = useState<MovementType>('In')
  const [qty, setQty] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')

  const submit = async () => {
    const value = Number(qty)
    if (!(value > 0)) return setError('Enter a quantity greater than zero.')
    if (type === 'Out' && value > product.stockQty) return setError(`Only ${product.stockQty} ${product.unit} in stock.`)
    if (!reason.trim()) return setError('Give a reason for this movement.')
    if (!(await act((api) => api.adjustStock({ productId: product.id, type, qty: value, reason: reason.trim() })))) return
    toast(`Stock ${type === 'In' ? 'added' : 'issued'}`)
    onClose()
  }

  return (
    <Modal
      title={`Stock ${type === 'In' ? 'in' : 'out'} · ${product.name}`}
      subtitle={`Current stock: ${product.stockQty} ${product.unit}`}
      onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={submit}>Save movement</Button></>}
    >
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <Segmented options={[['In', 'Stock In'], ['Out', 'Stock Out']]} value={type} onChange={setType} />
        <Field label={`Quantity (${product.unit})`} required><input type="number" min={1} className="input" autoFocus value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
        <Field label="Reason" required><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Purchase / Issued to ward / Sold" /></Field>
        <FormError>{error}</FormError>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

export default function Products() {
  const { db } = useStore()
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('All')
  const [view, setView] = useState<'all' | 'low'>('all')
  const [editing, setEditing] = useState<Product | 'new' | null>(null)
  const [stock, setStock] = useState<Product | null>(null)

  const rows = db.products
    .filter((p) => view === 'all' || p.stockQty <= p.reorderLevel)
    .filter((p) => category === 'All' || p.category === category)
    .filter((p) => matches(q, p.id, p.name, p.category, p.unit))
    .sort((a, b) => a.name.localeCompare(b.name))

  const low = lowStock(db)
  const stockValue = db.products.reduce((a, p) => a + p.cost * p.stockQty, 0)

  return (
    <>
      <PageHead description="Products, stock and pharmacy items">
        <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>Add product</Button>
      </PageHead>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat icon={Package} label="Products" value={db.products.length} />
        <Stat icon={Package} accent="amber" label="Low stock" value={low.length} tone={low.length ? 'danger' : 'success'} />
        <Stat icon={Package} accent="green" label="Stock value (at cost)" value={money(stockValue)} />
      </div>

      <Card flush>
        <Toolbar>
          <SearchBox value={q} onChange={setQ} placeholder="Name, category or ID" />
          <Select label="Category" value={category} onChange={setCategory} options={[['All', 'All categories'], ...CATEGORIES.map((c) => [c, c] as [string, string])]} />
          <Segmented options={[['all', 'All'], ['low', `Low stock (${low.length})`]]} value={view} onChange={setView} />
        </Toolbar>
        <DataTable
          rows={rows}
          rowKey={(p) => p.id}
          empty="No products found."
          columns={[
            { header: 'Product', cell: (p) => <div><p className="font-medium">{p.name}</p><p className="text-xs text-muted">{p.id} · {p.category}</p></div> },
            { header: 'Unit', cell: (p) => p.unit },
            { header: 'Price', cell: (p) => money(p.price) },
            { header: 'Cost', cell: (p) => <span className="text-muted">{money(p.cost)}</span> },
            { header: 'Stock', cell: (p) => <span className={p.stockQty <= p.reorderLevel ? 'font-semibold text-danger' : ''}>{p.stockQty}</span> },
            { header: 'Reorder', cell: (p) => <span className="text-muted">{p.reorderLevel}</span> },
            { header: 'Status', cell: (p) => <span className={p.active ? 'text-success' : 'text-muted'}>{p.active ? 'Active' : 'Inactive'}</span> },
            {
              header: 'Actions', className: 'text-right', cell: (p) => (
                <Actions>
                  <IconButton icon={ArrowDownToLine} label="Stock in" onClick={() => setStock(p)} />
                  <IconButton icon={ArrowUpFromLine} label="Stock out" onClick={() => setStock(p)} />
                  <IconButton icon={Pencil} label="Edit product" onClick={() => setEditing(p)} />
                </Actions>
              ),
            },
          ]}
        />
      </Card>

      <Card title="Recent stock movements" flush>
        <DataTable rows={db.movements.slice().sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20)} rowKey={(m) => m.id} empty="No stock movements yet." columns={[
          { header: 'When', cell: (m) => <span className="whitespace-nowrap">{fmtDateTime(m.at)}</span> },
          { header: 'Product', cell: (m) => db.products.find((p) => p.id === m.productId)?.name ?? m.productId },
          { header: 'Type', cell: (m) => <span className={m.type === 'In' ? 'text-success' : 'text-danger'}>{m.type}</span> },
          { header: 'Qty', cell: (m) => m.qty },
          { header: 'Reason', cell: (m) => <span className="text-muted">{m.reason}</span> },
        ]} />
      </Card>

      {editing && <ProductForm product={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      {stock && <StockModal product={stock} onClose={() => setStock(null)} />}
    </>
  )
}
