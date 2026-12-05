const paths = {
  products: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
  tasks: 'M8 5H5v16h14V5h-3 M9 3h6v4H9z M8 13l2 2 5-5 M13 17h3',
  warehouse: 'M3 20V8l9-5 9 5v12 M2 20h20 M7 20v-9h10v9 M7 14h10 M7 17h10',
  operations: 'M3 11a9 9 0 1 1 2.2 7 M3 5v6h6 M12 7v5l3 2',
  search: 'M16.5 16.5 21 21 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0',
  sort: 'M8 9l4-4 4 4 M8 15l4 4 4-4',
  sortUp: 'M12 19V5 M6 11l6-6 6 6',
  sortDown: 'M12 5v14 M6 13l6 6 6-6',
  arrow: 'M4 12h15 M14 7l5 5-5 5',
  close: 'm6 6 12 12 M18 6 6 18',
  plus: 'M12 5v14 M5 12h14',
  map: 'm3 5 6-2 6 3 6-2v15l-6 2-6-3-6 2z M9 3v15 M15 6v15',
  user: 'M15.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0 M5 20v-2a7 7 0 0 1 14 0v2',
  putaway: 'M12 3v11 m-4-4 4 4 4-4 M4 15v5h16v-5',
  transfer: 'M3 8h16l-4-4 M21 16H5l4 4',
  pick: 'M12 15V4 m-4 4 4-4 4 4 M4 15v5h16v-5',
  check: 'm4 12 5 5L20 6',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 7v5l3 2',
  pin: 'M19 9c0 5-7 12-7 12S5 14 5 9a7 7 0 1 1 14 0z M14 9a2 2 0 1 1-4 0 2 2 0 0 1 4 0'
}
export default function DeskIcon({ name }: { name: keyof typeof paths }) {
  return <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={paths[name]}/></svg>
}
