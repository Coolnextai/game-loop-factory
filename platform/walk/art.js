// Hand drawn at 64 units. The colours and silhouettes match the things on the
// trail. An item is always named as well, including when equipped.
const symbols = {
  dawn: '<circle cx="32" cy="32" r="31" fill="#ffcf75"/><circle cx="32" cy="32" r="29" fill="#16726d"/><circle cx="31" cy="27" r="15" fill="#fff0bb"/><path d="M5 40 21 23 31 38 42 26 59 40Q33 78 5 40" fill="#509779"/><path d="M7 43 24 34 33 41 48 30 58 43Q33 79 7 43" fill="#143f42"/><path d="M32 19 21 39H27L18 47H30V54H34V47H46L37 39H43Z" fill="#ffd88d"/>',
  heart: '<path fill="currentColor" d="M32 56 8 32C-5 15 14-3 32 14 49-3 69 15 56 32Z"/>',
  bolt: '<path fill="currentColor" d="M34 3H55L36 26H52L16 62 26 36H10Z"/>',
  bag: '<path d="M24 15V9Q32 5 40 9V15M14 30V22Q14 15 20 15H44Q50 15 50 22V30L54 40V54Q54 58 49 58H15Q10 58 10 54V40ZM14 30L26 35M38 35L50 30M20 49H44M28 31H36V40H28Z"/>',
  compare: '<rect x="6" y="12" width="52" height="40" rx="6"/><path d="M32 5V59M15 31H24L20 27M49 31H40L44 35"/>',
  close: '<path d="M16 16 48 48M16 48 48 16"/>',
  again: '<path d="M11 22A23 23 0 1 1 11 43M11 8V24H27"/>',
  arrow: '<path d="M10 32H54M36 14 54 32 36 50"/>',
  sort: '<path d="M16 8V55L6 44M29 15H57M29 31H48M29 47H40"/>',
  fruit: '<path fill="#c53c1e" d="M32 59C18 63 4 37 14 23Q20 15 32 21Q48 13 53 26C62 43 42 64 32 59"/>'
    + '<path fill="#fa672d" d="M18 24Q31 18 34 25Q46 19 51 28C54 48 31 64 18 49Q7 32 18 24"/>'
    + '<circle cx="24" cy="31" r="6" fill="#ffcf68"/><path fill="#525b23" d="M32 26 26 7 31 6 35 25Z"/>'
    + '<path fill="#89be53" d="M32 19Q31 2 57 5Q49 23 32 19"/><path fill="#e6db56" d="M31 17Q15 20 12 5Q25 4 31 17"/>',
  blade: '<path fill="#6e3a20" d="m13 53-3-3 17-18 7 7-16 18Z"/><path fill="#acc1b8" d="M25 32 46 9 59 6 54 20 32 40Z"/><path fill="#fff9e8" d="M25 32 46 9 59 6 28 36Z"/><path fill="#f4b548" d="m14 29 6-5 21 21-5 6ZM6 51l5-6 10 10-6 6Z"/>',
  deer: '<path d="M27 31 11 20 6 7M15 23 19 9M37 31 53 20 58 7M49 23 45 9" fill="none" stroke="#e6a04b" stroke-width="4" stroke-linecap="round"/>'
    + '<path d="M19 40 4 27 22 29 32 24 42 29 60 27 45 40 40 54 32 60 24 54Z" fill="#edb573"/><path d="M32 26 38 47 32 57 26 47Z" fill="#ffebbd"/><path d="M26 50H38L32 56ZM19 36 25 38V43ZM45 36 39 38V43Z" fill="#382927"/>',
};
for (const [id, dark, light] of [['sun', '#a64725', '#f28036'], ['wind', '#15606b', '#37b7b0']]) {
  symbols[id] = `<path d="M12 17 23 10H41L52 17 60 51 42 57 32 52 22 57 4 51Z" fill="${dark}"/>
    <path d="M11 18 27 14 21 53 5 48ZM53 18 37 14 43 53 59 48Z" fill="${light}"/>
    <path d="M20 9 26 6H38L44 9 42 18 32 24 22 18Z" fill="${light}"/>
    <path d="M5 46 21 51 32 46 43 51 59 46 59 50 43 55 32 50 21 55 5 50ZM32 20 37 26 32 33 27 26Z" fill="#ffcf68"/>`;
}
export function art(name) {
  const line = ['bag', 'compare', 'close', 'again', 'arrow', 'sort'].includes(name);
  return `<svg viewBox="0 0 64 64" aria-hidden="true" fill="none"${line ? ' stroke="currentColor" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"' : ''}>${symbols[name]}</svg>`;
}
