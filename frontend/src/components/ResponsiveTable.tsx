import { Children, cloneElement, isValidElement, useState, type ReactElement, type ReactNode, type TableHTMLAttributes } from 'react';

type ElementProps = { children?: ReactNode; className?: string; colSpan?: number; 'data-label'?: string };
type Column = { label: ReactNode; field?: string };
type HeadProps = ElementProps & { columns?: Column[]; sorting?: { sort: { sortBy: string; sortDirection: string } | null; toggleSort: (field: string) => void } };
function textContent(node: ReactNode): string {
  return Children.toArray(node).map(child => isValidElement<ElementProps>(child) ? textContent(child.props.children) : String(child)).join('');
}

function RecordRow({ row, labels, primary }: { row: ReactElement<ElementProps>; labels: string[]; primary: number }) {
  const [open, setOpen] = useState(false);
  const cells = Children.toArray(row.props.children).filter(isValidElement) as ReactElement<ElementProps>[];
  if (cells.some(cell => cell.props.colSpan)) return row;
  const compact = !cells.some(cell => cell.props.className?.includes('customer-row-title'));
  return cloneElement(row, { className: `${row.props.className ?? ''} responsive-record${compact ? ' responsive-record-compact' : ''}${open ? ' responsive-record-open' : ''}` },
    cells.map((cell, index) => {
      const label = cell.props['data-label'] ?? labels[index] ?? '';
      const visible = index === primary || /^(Durum|İşlem|İşlemler|Tutar|Dönem tutarı|Kur \(TL\))$/i.test(label);
      const command = compact && index !== primary && /^(İşlem|İşlemler)$/i.test(label);
      return cloneElement(cell, { key: index, 'data-label': label, className: `${cell.props.className ?? ''} ${command ? 'responsive-command ' : ''}${index === primary ? 'responsive-primary' : visible && !command ? 'responsive-summary' : 'responsive-detail'}` });
    }),
    <td key="details" className="responsive-toggle-cell"><button type="button" className="staff-row-toggle" aria-expanded={open} onClick={event => { event.stopPropagation(); setOpen(value => !value); }} onKeyDown={event => event.stopPropagation()}>Detaylar <span aria-hidden="true">{open ? '−' : '+'}</span></button></td>);
}

/** Keeps the desktop table and its actions, with expandable records on phones. */
export function ResponsiveTable({ children, className = '', mobilePrimary = 0, ...props }: TableHTMLAttributes<HTMLTableElement> & { mobilePrimary?: number }) {
  const parts = Children.toArray(children);
  const head = parts.find(isValidElement) as ReactElement<HeadProps> | undefined;
  const columns = head?.props.columns ?? [];
  const nativeRow = head?.type === 'thead' ? Children.toArray(head.props.children).find(isValidElement) as ReactElement<ElementProps> | undefined : undefined;
  const labels = columns.length ? columns.map(column => textContent(column.label)) : Children.toArray(nativeRow?.props.children).map(textContent);
  const sorting = head?.props.sorting;
  return <>
    {sorting && <details className="responsive-sorting"><summary>Sıralama</summary><div>{columns.filter(column => column.field).map(column => <button type="button" key={column.field} aria-pressed={sorting.sort?.sortBy === column.field} onClick={() => sorting.toggleSort(column.field!)}>{column.label} {sorting.sort?.sortBy === column.field ? sorting.sort?.sortDirection === 'asc' ? '↑' : '↓' : '↕'}</button>)}</div></details>}
    <table {...props} className={`${className} staff-responsive-table`}>{parts.map(part => {
      if (!isValidElement<ElementProps>(part) || part.type !== 'tbody') return part;
      return cloneElement(part, {}, Children.toArray(part.props.children).map((row, index) => isValidElement<ElementProps>(row) && row.type === 'tr' ? <RecordRow key={row.key ?? index} row={row} labels={labels} primary={mobilePrimary} /> : row));
    })}</table>
  </>;
}
