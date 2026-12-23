// Mode sombre : chaque règle CSS qui fixe une couleur reçoit son équivalent sombre à la compilation.
// Les zones déjà sombres et la note imprimable gardent leurs couleurs.
const keep = /sidebar|brand|nav-|workspace|profile|side-bottom|support|avatar|note-|backdrop|toast|badge|banner|:root/;
const color = /#[0-9a-f]{3}(?:[0-9a-f]{3})?\b(?![0-9a-f])|\bwhite\b/gi;

export function invert(value) {
  let hex = value.toLowerCase() === 'white' ? 'ffffff' : value.slice(1);
  if (hex.length === 3) hex = [...hex].map(char => char + char).join('');
  const [r, g, b] = [0, 2, 4].map(at => parseInt(hex.slice(at, at + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), light = (max + min) / 2, delta = max - min;
  const saturation = delta ? delta / (1 - Math.abs(2 * light - 1)) : 0;
  const hue = !delta ? 218 : 60 * (max === r ? ((g - b) / delta + 6) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4);
  // Les surfaces très claires deviennent des bleus nuit, le texte foncé devient clair.
  const next = 13 + (1 - light) * 83;
  return `hsl(${Math.round(hue)} ${Math.round(delta ? Math.min(saturation * 100, light > 0.9 ? 24 : 58) : 22)}% ${Math.round(next)}%)`;
}

export function darkTheme() {
  return {
    postcssPlugin: 'avocium-dark',
    OnceExit(root, { AtRule }) {
      const rules = [];
      root.walkRules(rule => {
        if (keep.test(rule.selector) || rule.selector.includes('data-theme')) return;
        for (let parent = rule.parent; parent; parent = parent.parent) if (parent.type === 'atrule' && (parent.name !== 'media' || /print/.test(parent.params))) return;
        rules.push(rule);
      });
      for (const rule of rules) {
        const copy = rule.clone({ selectors: rule.selectors.map(selector => '[data-theme=dark] ' + selector.trim()) });
        copy.walkDecls(item => {
          const next = item.prop.includes('shadow') ? item.value : item.value.replace(color, invert);
          if (next === item.value) item.remove(); else item.value = next;
        });
        if (!copy.nodes.length) continue;
        const screen = new AtRule({ name: 'media', params: 'screen' });
        screen.append(copy);
        rule.after(screen);
      }
    },
  };
}
