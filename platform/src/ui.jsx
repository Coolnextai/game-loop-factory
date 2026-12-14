// The small pieces every page uses (from Playfold's components/ui.tsx): buttons, icon buttons, the logo, marks.
export function Btn({ kind = '', icon, children, className = '', ...rest }) {
  return (
    <button type="button" className={`btn ${kind} ${className}`.trim()} {...rest}>
      {icon}
      {children != null && <span>{children}</span>}
    </button>
  );
}

export function IconBtn({ label, children, className = '', ...rest }) {
  return (
    <button type="button" className={`iconbtn ${className}`.trim()} aria-label={label} title={label} {...rest}>
      {children}
    </button>
  );
}

export function Logo() {
  return (
    <svg className="logo-mark" viewBox="0 0 28 28" aria-hidden>
      <path d="M6 4.5 22.5 14 6 23.5Z" fill="#7a5cf0" />
      <path d="M6 4.5 14.5 14 6 23.5Z" fill="#5a3fd1" />
    </svg>
  );
}

/** A check's mark: 好 green, 缺 red, 待定 amber. */
export function Mark({ m }) {
  const cls = m === '好' ? 'ok' : m === '缺' ? 'bad' : 'wait';
  return <span className={`mark ${cls}`}>{m}</span>;
}

/** A count with a word, the number set off: "28 个部件". */
export const Num = ({ n, unit }) => (
  <span className="num">
    <b>{n}</b>
    {unit}
  </span>
);
