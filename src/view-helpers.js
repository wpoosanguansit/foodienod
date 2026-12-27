// Small pure display helpers shared by the server renderer and the browser client.

export function ariaBool(value) {
  return value ? 'true' : 'false';
}

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function truncateLabel(text, maxLength = 16) {
  const value = String(text ?? '');
  return value.length > maxLength ? `${value.slice(0, maxLength - 1).trimEnd()}…` : value;
}

export function dishLabelLines(text) {
  const words = String(text ?? '')
    .split(/\s+/)
    .filter(Boolean);
  let first = '';
  let rest = '';
  for (const word of words) {
    if (!first) first = word;
    else if (!rest && `${first} ${word}`.length <= 15) first += ` ${word}`;
    else rest = rest ? `${rest} ${word}` : word;
  }
  return [first, rest].filter(Boolean).map((line) => truncateLabel(line, 16));
}

export function dishSearchSubtitle(dish) {
  return [dish.cuisine, dish.time, dish.country]
    .filter((value) => value && value !== 'Not stated')
    .join(' · ');
}

export function recipeMetaText(dish) {
  const parts = [];
  if (dish.time && dish.time !== 'Not stated') parts.push(dish.time);
  if (dish.difficulty && dish.difficulty !== 'Not stated') parts.push(dish.difficulty);
  if (Number(dish.servings) > 0) parts.push(`Serves ${dish.servings}`);
  return parts.join(' · ') || 'Recipe details not stated by source';
}

export function edgeGeometry(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;
  const x1 = a.x + ux * (a.radius + 2);
  const y1 = a.y + uy * (a.radius + 2);
  const x2 = b.x - ux * (b.radius + 2);
  const y2 = b.y - uy * (b.radius + 2);
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}
