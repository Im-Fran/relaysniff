/** The logo mark, inline so it follows the theme toggle (the SVG files only come in fixed colors). */
export function Mark() {
  return (
    <svg viewBox="6.77 9.02 92.1 92.1" aria-hidden="true">
      <path fill="var(--accent)" d="M22 34C28 18 52 14 62 32L86 52C94 58 91 70 80 70L60 70C56 82 40 86 28 78C18 70 16 50 22 34Z" />
      <path fill="var(--ink)" d="M30 24C16 22 8 40 10 58C11 68 22 70 27 61C33 50 40 36 42 30C39 26 35 24 30 24Z" />
      <circle cx="50" cy="42" r="4" fill="var(--bg)" />
      <circle cx="85" cy="58" r="7" fill="var(--ink)" />
      <g fill="var(--accent)">
        <circle cx="62" cy="87" r="3" />
        <circle cx="76" cy="85" r="4" />
        <circle cx="91" cy="80" r="5" />
      </g>
    </svg>
  )
}
